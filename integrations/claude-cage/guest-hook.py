#!/usr/bin/env python3
"""Claude Cage 虚拟机侧钩子脚本：只把脱敏后的事件元数据写入宿主机共享队列。

Claude Cage 把 Claude Code / Claude Desktop 运行在隔离的 Lima Debian 虚拟机里，
钩子无法直接访问宿主机的 CrossPet 状态目录。本脚本仅提取 CrossPet 所需的最小
事件元数据与必要环境变量，经 Cage 自带的共享下载目录（.claude-cage-downloads）
原子写入队列文件，不开放任何网络端口，也不传出对话正文、凭据、工作目录或工具输出。
"""
from __future__ import annotations

import argparse
import json
import os
import secrets
import select
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit

MAX_BYTES = 4 << 20
IDLE_SECONDS = 1.0
MAX_SECONDS = 3.0
STALE_AGE_SECONDS = 60.0
PRUNE_THRESHOLD = 40

SCALAR_KEYS = (
    "hook_event_name",
    "session_id",
    "sessionId",
    "conversationId",
    "turn_id",
    "agent_id",
    "parent_turn_id",
    "root_turn_id",
    "tool_name",
    "source",
    "trigger",
    "model",
    "reason",
    "notification_type",
)

QUEUE_SUBPATH = Path(".crosspet-bridge") / "events"


def detect_queue_dir(cli_queue_dir: str | None = None) -> Path:
    """确定事件队列目录：命令行参数 > 环境变量 > /proc/mounts 里的 .claude-cage-downloads > ~/.claude-cage-downloads。"""
    explicit = cli_queue_dir or os.environ.get("CROSSPET_CAGE_QUEUE_DIR", "").strip()
    if explicit:
        return Path(explicit)

    try:
        mounts_text = Path("/proc/mounts").read_text(encoding="utf-8", errors="replace")
        for line in mounts_text.splitlines():
            parts = line.split()
            if len(parts) < 2:
                continue
            mount_point = parts[1].replace("\\040", " ")
            if Path(mount_point).name == ".claude-cage-downloads":
                return Path(mount_point) / QUEUE_SUBPATH
    except OSError:
        pass

    return Path.home() / ".claude-cage-downloads" / QUEUE_SUBPATH


def sanitize_base_url(url: str) -> str:
    """只保留 scheme://hostname，剥离路径、查询参数与可能内嵌的凭据。"""
    raw = (url or "").strip()
    if not raw:
        return ""
    try:
        parsed = urlsplit(raw)
    except ValueError:
        return ""
    scheme = (parsed.scheme or "").lower()
    host = (parsed.hostname or "").lower()
    if scheme not in ("http", "https") or not host:
        return ""
    return f"{scheme}://{host}"


def read_event():
    """从 stdin 读取单个事件 JSON；限定大小与超时，避免阻塞 Claude Code。"""
    if sys.stdin is None or sys.stdin.isatty():
        return None

    if os.name == "nt":
        try:
            buf = sys.stdin.buffer.read(MAX_BYTES)
        except OSError:
            return None
        if not buf:
            return None
        try:
            return json.loads(buf.decode("utf-8", errors="replace"))
        except ValueError:
            return None

    fd = sys.stdin.fileno()
    buf = b""
    start = time.monotonic()
    decoder = json.JSONDecoder()
    while len(buf) < MAX_BYTES and (time.monotonic() - start) < MAX_SECONDS:
        remaining = MAX_SECONDS - (time.monotonic() - start)
        if remaining <= 0:
            break
        ready, _, _ = select.select([fd], [], [], min(IDLE_SECONDS, remaining))
        if not ready:
            break
        chunk = os.read(fd, min(65536, MAX_BYTES - len(buf)))
        if not chunk:
            break
        buf += chunk
        if buf.rstrip()[-1:] == b"}":
            try:
                obj, _ = decoder.raw_decode(buf.decode("utf-8").lstrip())
                return obj
            except (ValueError, UnicodeDecodeError):
                continue

    if not buf:
        return None
    try:
        return json.loads(buf.decode("utf-8", errors="replace"))
    except ValueError:
        return None


def sanitize_event(raw: dict) -> dict:
    """只保留 crosspet-hook.py 判断动作所需的最小元数据字段。"""
    out: dict = {}
    for key in SCALAR_KEYS:
        val = raw.get(key)
        if val is not None and val != "":
            if isinstance(val, (str, int, float, bool)):
                out[key] = val
            else:
                out[key] = str(val)[:256]

    if raw.get("error"):
        out["error"] = True

    msg = raw.get("message")
    if isinstance(msg, str) and msg:
        out["message"] = msg[:200]

    ti = raw.get("tool_input")
    if ti is not None:
        try:
            if "image_gen" in json.dumps(ti, ensure_ascii=False).lower():
                out["tool_input"] = {"_hint": "image_gen"}
        except Exception:
            pass

    tr = raw.get("tool_response")
    if isinstance(tr, dict):
        out["tool_response"] = {
            "is_error": bool(tr.get("is_error") is True),
            "success": False if tr.get("success") is False else True,
            "error": bool(tr.get("error")),
        }

    return out


def sanitize_env() -> dict[str, str]:
    env_map: dict[str, str] = {}
    for key in ("CLAUDE_CODE_ENTRYPOINT", "ANTHROPIC_MODEL"):
        val = os.environ.get(key, "").strip()
        if val:
            env_map[key] = val[:256]
    base_url = sanitize_base_url(os.environ.get("ANTHROPIC_BASE_URL", ""))
    if base_url:
        env_map["ANTHROPIC_BASE_URL"] = base_url
    return env_map


def prune_stale(queue_dir: Path, now: float) -> None:
    """宿主机桥接未启动时，超过阈值后清理过期的临时/队列文件，防止目录无限增长。"""
    try:
        entries = list(queue_dir.iterdir())
        if len(entries) <= PRUNE_THRESHOLD:
            return
        for entry in entries:
            if not (entry.name.endswith(".json") or entry.name.endswith(".tmp")):
                continue
            try:
                if now - entry.stat().st_mtime > STALE_AGE_SECONDS:
                    entry.unlink()
            except OSError:
                pass
    except OSError:
        pass


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument("--queue-dir", default=None)
    args, _ = parser.parse_known_args(argv)

    raw = read_event()
    if not isinstance(raw, dict):
        return 0

    now = time.time()
    envelope = {
        "ts": now,
        "event": sanitize_event(raw),
        "env": sanitize_env(),
    }

    queue_dir = detect_queue_dir(args.queue_dir)
    queue_dir.mkdir(parents=True, exist_ok=True)
    prune_stale(queue_dir, now)

    stem = f"{time.time_ns()}-{os.getpid()}-{secrets.token_hex(3)}"
    tmp_path = queue_dir / f".{stem}.tmp"
    final_path = queue_dir / f"{stem}.json"
    tmp_path.write_text(json.dumps(envelope, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp_path, final_path)
    return 0


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
    sys.exit(0)

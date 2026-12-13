#!/usr/bin/env python3
"""Claude Cage 宿主机桥接守护进程：消费共享队列里的脱敏事件，转交 CrossPet 公共钩子。

设计说明：
- 只读取 .claude-cage-downloads/.crosspet-bridge/events/ 下的 JSON 事件并立即删除，
  不开放任何本地端口，不修改 Cage 网络隔离策略。
- 在 Windows 上，开机自启刻意使用系统 Python（pythonw.exe）运行本守护进程，而不常驻
  CrossPet 安装目录里的 python/pythonw.exe：因为 CrossPet 一键更新脚本
  （app/windows/install.ps1）会在替换安装目录前强行结束从 Programs\\CrossPet\\python\\
  拉起的所有 python/pythonw 进程。每次收到事件时再短时调用随包 python.exe 跑
  crosspet-hook.py（更新瞬间找不到随包 Python 时自动退回系统 python.exe）。
"""
from __future__ import annotations

import argparse
import ctypes
from ctypes import wintypes
import json
import os
import subprocess
import sys
import time
from pathlib import Path

DEFAULT_MUTEX_NAME = "Local\\CrossPet-Cage-Bridge"
ERROR_ALREADY_EXISTS = 183
CREATE_NO_WINDOW = 0x08000000

DEFAULT_POLL_INTERVAL = 0.12
DEFAULT_STALE_SECONDS = 30.0
ALLOWED_ENV_KEYS = ("CLAUDE_CODE_ENTRYPOINT", "ANTHROPIC_MODEL", "ANTHROPIC_BASE_URL")
LOG_MAX_LINES = 500
LOG_KEEP_LINES = 200

_LOCK_HANDLE = None


def default_data_dir() -> Path:
    """与 integrations/crosspet-hook.py 保持一致的 CrossPet 数据目录解析逻辑。"""
    env_dir = os.environ.get("CROSSPET_DATA_DIR", "").strip()
    if env_dir:
        return Path(env_dir)
    if os.name == "nt":
        local = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData/Local")
        return Path(local) / "CrossPet"
    if sys.platform.startswith("linux"):
        xdg = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local/share")
        return Path(xdg) / "crosspet"
    return Path.home() / "Library/Application Support/CrossPet"


def default_queue_dir() -> Path:
    env_queue = os.environ.get("CROSSPET_CAGE_QUEUE_DIR", "").strip()
    if env_queue:
        return Path(env_queue)
    return Path.home() / ".claude-cage-downloads" / ".crosspet-bridge" / "events"


def resolve_hook_script(explicit: str | None, data_dir: Path) -> Path:
    if explicit:
        return Path(explicit)
    installed = data_dir / "crosspet-hook.py"
    if installed.is_file():
        return installed
    repo_hook = Path(__file__).resolve().parent.parent / "crosspet-hook.py"
    return repo_hook


def pick_python() -> str:
    """优先用 CrossPet 随包 Python；更新间隙或开发环境下退回当前解释器。"""
    if os.name == "nt":
        local = Path(os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData/Local"))
        candidates = []
        try:
            loc = (local / "CrossPet" / "windows-install-path.txt").read_text(encoding="utf-8-sig").strip()
            if loc:
                chosen = Path(loc)
                if chosen.is_absolute():
                    candidates.append(chosen.parent / "python" / "python.exe")
        except OSError:
            pass
        candidates.append(local / "Programs" / "CrossPet" / "python" / "python.exe")
        for cand in candidates:
            if cand.is_file():
                return str(cand)
        exe = Path(sys.executable)
        if exe.name.lower() == "pythonw.exe":
            console_py = exe.with_name("python.exe")
            if console_py.is_file():
                return str(console_py)
    return sys.executable


def acquire_single_instance_lock(mutex_name: str, lock_dir: Path) -> bool:
    """跨平台单实例锁：Windows 用命名互斥量，POSIX 用 flock。"""
    global _LOCK_HANDLE
    if os.name == "nt":
        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        k32.CreateMutexW.argtypes = [wintypes.LPVOID, wintypes.BOOL, wintypes.LPCWSTR]
        k32.CreateMutexW.restype = wintypes.HANDLE
        handle = k32.CreateMutexW(None, False, mutex_name)
        err = ctypes.get_last_error()
        if not handle:
            return False
        if err == ERROR_ALREADY_EXISTS:
            k32.CloseHandle(handle)
            return False
        _LOCK_HANDLE = handle
        return True

    import fcntl

    lock_dir.mkdir(parents=True, exist_ok=True)
    lock_file = open(lock_dir / ".bridge.lock", "a+", encoding="utf-8")
    try:
        fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        lock_file.close()
        return False
    _LOCK_HANDLE = lock_file
    return True


def release_single_instance_lock() -> None:
    global _LOCK_HANDLE
    handle = _LOCK_HANDLE
    _LOCK_HANDLE = None
    if not handle:
        return
    if os.name == "nt":
        try:
            ctypes.windll.kernel32.CloseHandle(handle)
        except Exception:
            pass
    else:
        try:
            handle.close()
        except Exception:
            pass


def log_msg(log_path: Path, message: str) -> None:
    try:
        log_path.parent.mkdir(parents=True, exist_ok=True)
        stamp = time.strftime("%Y-%m-%d %H:%M:%S")
        with open(log_path, "a", encoding="utf-8") as f:
            f.write(f"{stamp} {message}\n")
        lines = log_path.read_text(encoding="utf-8", errors="replace").splitlines()
        if len(lines) > LOG_MAX_LINES:
            tmp = log_path.with_name(f".{log_path.name}.{os.getpid()}.tmp")
            tmp.write_text("\n".join(lines[-LOG_KEEP_LINES:]) + "\n", encoding="utf-8")
            tmp.replace(log_path)
    except Exception:
        pass


def unlink_with_retry(path: Path) -> bool:
    for attempt in range(6):
        try:
            path.unlink()
            return True
        except FileNotFoundError:
            return True
        except PermissionError:
            if attempt < 5:
                time.sleep(0.03)
        except OSError:
            return False
    return False


def dispatch_event(
    envelope: dict,
    hook_script: Path,
    data_dir: Path,
    state_dir: Path | None,
    log_path: Path,
    stale_seconds: float,
) -> bool:
    try:
        ts = float(envelope.get("ts") or 0)
    except (TypeError, ValueError):
        ts = 0.0
    if ts and (time.time() - ts) > stale_seconds:
        return False

    event = envelope.get("event")
    if not isinstance(event, dict) or not event:
        return False

    if not hook_script.is_file():
        log_msg(log_path, f"skip: hook script missing ({hook_script.name})")
        return False

    env_overrides = envelope.get("env")
    if not isinstance(env_overrides, dict):
        env_overrides = {}

    child_env = os.environ.copy()
    child_env["CROSSPET_DATA_DIR"] = str(data_dir)
    if state_dir is not None:
        child_env["CROSSPET_STATE_DIR"] = str(state_dir)

    # 显式清空宿主机可能自带的同名环境变量，防止非 Claude Cage 的本地配置污染 VM 会话归属
    for key in ALLOWED_ENV_KEYS:
        val = env_overrides.get(key)
        if isinstance(val, str) and val:
            child_env[key] = val
        else:
            child_env.pop(key, None)

    py_exe = pick_python()
    payload = json.dumps(event, ensure_ascii=False).encode("utf-8")
    kwargs: dict = {
        "input": payload,
        "env": child_env,
        "stdout": subprocess.DEVNULL,
        "stderr": subprocess.PIPE,
        "timeout": 8,
    }
    if os.name == "nt":
        kwargs["creationflags"] = CREATE_NO_WINDOW

    proc = subprocess.run([py_exe, "-I", str(hook_script), "claude"], **kwargs)
    if proc.returncode != 0:
        err_snippet = (proc.stderr or b"").decode("utf-8", errors="replace").strip()[:160]
        log_msg(log_path, f"hook nonzero exit={proc.returncode} {err_snippet}")
        return False
    return True


def process_once(
    queue_dir: Path,
    hook_script: Path,
    data_dir: Path,
    state_dir: Path | None,
    log_path: Path,
    stale_seconds: float,
) -> int:
    try:
        entries = sorted(
            (
                p
                for p in queue_dir.iterdir()
                if p.is_file() and p.name.endswith(".json") and not p.name.startswith(".")
            ),
            key=lambda p: p.name,
        )
    except OSError:
        return 0

    dispatched = 0
    for path in entries:
        raw = None
        for attempt in range(4):
            try:
                raw = path.read_text(encoding="utf-8")
                break
            except FileNotFoundError:
                raw = None
                break
            except PermissionError:
                if attempt < 3:
                    time.sleep(0.03)
            except OSError as e:
                log_msg(log_path, f"read error: {type(e).__name__}")
                break

        unlink_with_retry(path)
        if not raw:
            continue

        try:
            envelope = json.loads(raw)
        except ValueError:
            log_msg(log_path, "dropped malformed envelope")
            continue

        if not isinstance(envelope, dict):
            continue

        try:
            if dispatch_event(envelope, hook_script, data_dir, state_dir, log_path, stale_seconds):
                dispatched += 1
        except subprocess.TimeoutExpired:
            log_msg(log_path, "hook timeout")
        except Exception as e:
            log_msg(log_path, f"dispatch error: {type(e).__name__}")
    return dispatched


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="CrossPet Claude Cage 宿主机桥接守护进程")
    parser.add_argument("--queue-dir", default=None, help="共享事件队列目录（默认 ~/.claude-cage-downloads/.crosspet-bridge/events）")
    parser.add_argument("--data-dir", default=None, help="CrossPet 数据目录（默认读 CROSSPET_DATA_DIR 或平台默认路径）")
    parser.add_argument("--state-dir", default=None, help="CrossPet 状态目录（默认读 CROSSPET_STATE_DIR）")
    parser.add_argument("--hook", default=None, help="crosspet-hook.py 路径")
    parser.add_argument("--log", default=None, help="桥接日志路径")
    parser.add_argument("--mutex", default=None, help="Windows 命名互斥量名称")
    parser.add_argument("--poll-interval", type=float, default=DEFAULT_POLL_INTERVAL, help="轮询间隔（秒）")
    parser.add_argument("--stale-seconds", type=float, default=DEFAULT_STALE_SECONDS, help="过期事件丢弃阈值（秒）")
    parser.add_argument("--once", action="store_true", help="消费完当前队列后立即退出")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    data_dir = Path(args.data_dir) if args.data_dir else default_data_dir()
    env_state = os.environ.get("CROSSPET_STATE_DIR", "").strip()
    state_dir = Path(args.state_dir) if args.state_dir else (Path(env_state) if env_state else None)
    queue_dir = Path(args.queue_dir) if args.queue_dir else default_queue_dir()
    hook_script = resolve_hook_script(args.hook, data_dir)
    log_path = Path(args.log) if args.log else (data_dir / "cage-bridge" / "bridge.log")
    mutex_name = args.mutex or os.environ.get("CROSSPET_CAGE_MUTEX", "").strip() or DEFAULT_MUTEX_NAME

    need_lock = (not args.once) or bool(args.mutex)
    if need_lock and not acquire_single_instance_lock(mutex_name, log_path.parent):
        return 0

    try:
        queue_dir.mkdir(parents=True, exist_ok=True)
        if args.once:
            process_once(queue_dir, hook_script, data_dir, state_dir, log_path, args.stale_seconds)
            return 0

        log_msg(log_path, f"bridge started pid={os.getpid()}")
        interval = max(0.02, float(args.poll_interval))
        while True:
            process_once(queue_dir, hook_script, data_dir, state_dir, log_path, args.stale_seconds)
            time.sleep(interval)
    finally:
        release_single_instance_lock()


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(0)
    except Exception as e:
        try:
            fallback_log = default_data_dir() / "cage-bridge" / "bridge.log"
            log_msg(fallback_log, f"fatal: {type(e).__name__}")
        except Exception:
            pass
        sys.exit(1)

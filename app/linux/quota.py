"""Codex (GPT) and Antigravity (Gemini) quota sources for CrossPet Linux."""

from __future__ import annotations

import http.client
import json
import os
import re
import shutil
import ssl
import subprocess
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, NamedTuple, Sequence


def _round_half_away_from_zero(val: float) -> int:
    return int(val + 0.5) if val >= 0 else int(val - 0.5)


def _parse_iso(raw: Any) -> datetime | None:
    if not isinstance(raw, str) or not raw.strip():
        return None
    s = raw.strip()
    try:
        dt = datetime.fromisoformat(s)
        dt = dt.astimezone()
        if dt.timestamp() <= 0:
            return None
        return dt
    except ValueError:
        return None


def _format_reset(dt: datetime) -> str:
    now = datetime.now(dt.tzinfo)
    if (dt - now).total_seconds() < 86400:
        return f"{dt.hour:02d}:{dt.minute:02d}"
    return f"{dt.month}/{dt.day}"


class CodexQuotaSource:
    """Query live Codex usage via `codex app-server` JSON-RPC."""

    cached_binary: str | None = None

    @classmethod
    def find_binary(cls) -> str | None:
        override = os.environ.get("CROSSPET_CODEX_BIN")
        if override:
            return override if (os.path.isfile(override) and os.access(override, os.X_OK)) else None
        if cls.cached_binary and os.path.isfile(cls.cached_binary) and os.access(cls.cached_binary, os.X_OK):
            return cls.cached_binary
        cls.cached_binary = None
        found = shutil.which("codex")
        if found:
            cls.cached_binary = found
            return found
        shell_found = cls.login_shell_which("codex")
        if shell_found and os.path.isfile(shell_found) and os.access(shell_found, os.X_OK):
            cls.cached_binary = shell_found
            return shell_found
        for cand in (
            Path.home() / ".local" / "bin" / "codex",
            Path.home() / ".npm-global" / "bin" / "codex",
            Path("/usr/local/bin/codex"),
            Path("/usr/bin/codex"),
        ):
            if cand.is_file() and os.access(cand, os.X_OK):
                cls.cached_binary = str(cand)
                return cls.cached_binary
        return None

    @staticmethod
    def login_shell_which(name: str) -> str | None:
        shell = os.environ.get("SHELL") or "/bin/bash"
        if not os.path.isfile(shell):
            shell = "/bin/sh"
        try:
            res = subprocess.run(
                [shell, "-lc", f"command -v {name}"],
                capture_output=True,
                text=True,
                timeout=5,
            )
            if res.returncode != 0:
                return None
            lines = [line.strip() for line in res.stdout.splitlines() if line.strip()]
            last = lines[-1] if lines else ""
            return last if last.startswith("/") else None
        except Exception:
            return None

    @staticmethod
    def codex_tick_due(since: float, busy_ago: float | None) -> bool:
        busy = busy_ago is not None and busy_ago < 600.0
        return since >= (55.0 if busy else 115.0)

    @staticmethod
    def query_live(binary: str, timeout: float = 15.0) -> tuple[dict[str, Any] | None, str | None, int]:
        started = time.monotonic()
        try:
            proc = subprocess.Popen(
                [binary, "app-server"],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                text=False,
            )
        except Exception as exc:
            return None, f"起不来 Codex：{exc}", int((time.monotonic() - started) * 1000)

        lock = threading.Lock()
        done_ev = threading.Event()
        result: dict[str, Any] = {"rl": None, "err": None}

        def finish(rl: dict[str, Any] | None, err: str | None) -> None:
            with lock:
                if done_ev.is_set():
                    return
                result["rl"] = rl
                result["err"] = err
                done_ev.set()
            try:
                if proc.poll() is None:
                    proc.terminate()
            except Exception:
                pass

        def reader() -> None:
            assert proc.stdout is not None
            try:
                while not done_ev.is_set():
                    line = proc.stdout.readline()
                    if not line:
                        finish(None, "Codex 服务提前退出")
                        return
                    try:
                        msg = json.loads(line.decode("utf-8", errors="replace"))
                    except ValueError:
                        continue
                    if not isinstance(msg, dict) or msg.get("id") != 2:
                        continue
                    err_obj = msg.get("error")
                    if isinstance(err_obj, dict):
                        finish(None, str(err_obj.get("message") or "Codex 服务返回错误"))
                        return
                    res = msg.get("result")
                    if not isinstance(res, dict):
                        finish(None, "Codex 服务没给额度")
                        return
                    by_id = res.get("rateLimitsByLimitId")
                    rl = None
                    if isinstance(by_id, dict) and isinstance(by_id.get("codex"), dict):
                        rl = by_id["codex"]
                    elif isinstance(res.get("rateLimits"), dict):
                        rl = res["rateLimits"]
                    finish(rl, None if rl is not None else "Codex 服务没给额度")
                    return
            except Exception as exc:
                finish(None, f"读取 Codex 出错：{exc}")

        threading.Thread(target=reader, name="crosspet-codex-read", daemon=True).start()

        def send(obj: dict[str, Any]) -> None:
            if proc.stdin is None:
                return
            try:
                proc.stdin.write((json.dumps(obj) + "\n").encode("utf-8"))
                proc.stdin.flush()
            except OSError:
                pass

        send({"id": 1, "method": "initialize", "params": {"clientInfo": {"name": "crosspet", "version": "1"}}})
        send({"method": "initialized"})
        send({"id": 2, "method": "account/rateLimits/read"})

        if not done_ev.wait(timeout=timeout):
            finish(None, f"超时（{int(timeout)} 秒没回）")
        try:
            if proc.stdin is not None:
                proc.stdin.close()
        except Exception:
            pass
        try:
            proc.wait(timeout=0.5)
        except Exception:
            try:
                proc.kill()
                proc.wait(timeout=0.5)
            except Exception:
                pass
        try:
            if proc.stdout is not None:
                proc.stdout.close()
        except Exception:
            pass
        ms = int((time.monotonic() - started) * 1000)
        return result["rl"], result["err"], ms

    @staticmethod
    def brief(rl: dict[str, Any]) -> str:
        parts: list[str] = []
        for k in ("primary", "secondary"):
            w = rl.get(k)
            if not isinstance(w, dict):
                continue
            u = w.get("usedPercent")
            if not isinstance(u, (int, float)) or isinstance(u, bool):
                continue
            mins = int(w.get("windowDurationMins") or 0)
            win = "本周" if mins >= 10080 else "今日" if mins >= 1440 else f"{max(1, mins // 60)}小时"
            parts.append(f"{win}已用 {_round_half_away_from_zero(float(u))}%")
        return "，".join(parts)

    @staticmethod
    def payload(source: str, rate_limits: dict[str, Any] | None, error: str | None, ms: int) -> dict[str, Any]:
        p: dict[str, Any] = {"source": source, "ms": ms, "at": time.time()}
        if rate_limits is not None:
            p["rateLimits"] = rate_limits
        if error is not None:
            p["error"] = error
        return p


class AgyService(NamedTuple):
    """Antigravity 的本机服务。端口 None = 文件里没写、或者写的 0（没开）；token 空 = 进程在，但找不到令牌。"""

    pid: int
    token: str
    https: int | None = None
    http: int | None = None
    version: str = ""
    source: str = "daemon 文件"

    @property
    def note(self) -> str:
        ver = f"，Antigravity {self.version}" if self.version else ""
        return f"找到服务进程（令牌来自{self.source}{ver}）" if self.token else "找到服务进程，但 daemon/hub_*.json 和启动参数里都没有令牌"


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_args: Any, **_kwargs: Any) -> None:
        return None


class AntigravityQuota:
    """Query local Antigravity daemon quota without touching Google credentials."""

    METHODS = ("RetrieveUserQuotaSummary", "GetUserStatus")
    _ssl_ctx: ssl.SSLContext | None = None
    cached_cli_binary: str | None = None

    @classmethod
    def _tls_context(cls) -> ssl.SSLContext:
        if cls._ssl_ctx is None:
            ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
            ctx.check_hostname = False
            ctx.verify_mode = ssl.CERT_NONE
            cls._ssl_ctx = ctx
        return cls._ssl_ctx

    @classmethod
    def antigravity_tick_due(cls, since: float, busy_ago: float | None, has_live: bool) -> bool:
        if not has_live:
            return since >= 10.0
        busy = busy_ago is not None and busy_ago < 600.0
        return since >= (14.0 if busy else 28.0)

    @staticmethod
    def agy_cli_tick_due(since: float, busy_ago: float | None) -> bool:
        busy = busy_ago is not None and busy_ago < 600.0
        return since >= (115.0 if busy else 295.0)

    @classmethod
    def agy_cli_due(cls, why: str, since: float, busy_ago: float | None) -> bool:
        if why == "now":
            return True
        if why in ("turnEnd", "wake"):
            return since >= 20.0
        if why == "tick":
            return cls.agy_cli_tick_due(since, busy_ago)
        return False

    @classmethod
    def find_cli_binary(cls) -> str | None:
        override = os.environ.get("CROSSPET_AGY_BIN")
        if override:
            return override if (os.path.isfile(override) and os.access(override, os.X_OK)) else None
        if cls.cached_cli_binary and os.path.isfile(cls.cached_cli_binary) and os.access(cls.cached_cli_binary, os.X_OK):
            return cls.cached_cli_binary
        cls.cached_cli_binary = None
        found = shutil.which("agy")
        if found:
            cls.cached_cli_binary = found
            return found
        shell_found = CodexQuotaSource.login_shell_which("agy")
        if shell_found and os.path.isfile(shell_found) and os.access(shell_found, os.X_OK):
            cls.cached_cli_binary = shell_found
            return shell_found
        for cand in (
            Path.home() / ".local" / "bin" / "agy",
            Path.home() / ".gemini" / "antigravity-cli" / "bin" / "agy",
            Path("/usr/local/bin/agy"),
            Path("/usr/bin/agy"),
        ):
            if cand.is_file() and os.access(cand, os.X_OK):
                cls.cached_cli_binary = str(cand)
                return cls.cached_cli_binary
        return None

    @staticmethod
    def daemon_dir() -> Path:
        return Path.home() / ".gemini" / "antigravity" / "daemon"

    @classmethod
    def daemon_dirs(cls) -> tuple[Path, Path]:
        return (cls.daemon_dir(), Path.home() / ".gemini" / "antigravity-cli" / "daemon")

    @staticmethod
    def pid_alive(pid: int) -> bool:
        if pid <= 0:
            return False
        try:
            os.kill(pid, 0)
            return True
        except PermissionError:
            return True
        except OSError:
            return False

    @classmethod
    def antigravity_hub(
        cls,
        dir_path: Path | Sequence[Path],
        alive: Callable[[int], bool] | None = None,
    ) -> AgyService | None:
        is_alive = alive or cls.pid_alive
        dirs = [dir_path] if isinstance(dir_path, Path) else list(dir_path)
        found: list[tuple[float, AgyService]] = []

        def port_of(v: Any) -> int | None:   # 2.42 起 httpsPort 写 0，意思是没开
            return int(v) if isinstance(v, (int, float)) and not isinstance(v, bool) and 0 < v < 65536 else None

        for dp in dirs:
            if not dp.is_dir():
                continue
            for entry in dp.iterdir():
                name = entry.name
                if not (name.startswith("hub_") and name.endswith(".json")):
                    continue
                try:
                    obj = json.loads(entry.read_text(encoding="utf-8"))
                    if not isinstance(obj, dict):
                        continue
                    pid_raw = obj.get("pid")
                    if not isinstance(pid_raw, (int, float)) or isinstance(pid_raw, bool):
                        continue
                    pid = int(pid_raw)
                    if not is_alive(pid):
                        continue
                    token = obj.get("csrfToken")
                    if not isinstance(token, str) or not token:
                        continue
                    version = obj.get("lsVersion")
                    found.append((entry.stat().st_mtime, AgyService(
                        pid, token, port_of(obj.get("httpsPort")), port_of(obj.get("httpPort")),
                        version if isinstance(version, str) else "")))
                except (OSError, ValueError):
                    continue
        if not found:
            return None
        return max(found, key=lambda x: x[0])[1]

    @staticmethod
    def antigravity_server() -> AgyService | None:
        """Fallback for older Antigravity versions passing --csrf_token in cmdline.

        进程在、但哪儿都没有令牌（以后又换了地方）：也返回，token 是空的，好告诉用户「读不到」。"""
        bare: AgyService | None = None
        try:
            for entry in os.scandir("/proc"):
                if not entry.name.isdigit():
                    continue
                pid = int(entry.name)
                try:
                    raw = (Path(entry.path) / "cmdline").read_bytes()
                except OSError:
                    continue
                args = [a.decode("utf-8", errors="ignore") for a in raw.split(b"\x00") if a]
                if not args:
                    continue
                joined = " ".join(args)
                if "language_server" not in joined or "antigravity" not in joined.lower():
                    continue
                for i, arg in enumerate(args):
                    if arg.startswith("--csrf_token="):
                        return AgyService(pid, arg[len("--csrf_token="):], source="启动参数")
                    if arg == "--csrf_token" and i + 1 < len(args):
                        return AgyService(pid, args[i + 1], source="启动参数")
                if bare is None and os.path.basename(args[0]).startswith("language_server"):
                    bare = AgyService(pid, "")
        except OSError:
            pass
        return bare

    @staticmethod
    def listening_ports(pid: int) -> list[int]:
        ports: list[int] = []
        if shutil.which("ss"):
            try:
                res = subprocess.run(["ss", "-tlnp"], capture_output=True, text=True, timeout=2)
                marker = f"pid={pid},"
                marker_end = f"pid={pid})"
                for line in res.stdout.splitlines():
                    if marker not in line and marker_end not in line:
                        continue
                    m = re.search(r"127\.0\.0\.1:(\d+)", line)
                    if m:
                        p = int(m.group(1))
                        if p not in ports:
                            ports.append(p)
            except Exception:
                pass
        return ports

    # ---- 怎么连（三端同一套规则：macOS 在 App+Quota.swift，Windows 在 AntigravityQuota.Connect.cs）----
    # 这是 Antigravity 内部用的接口，端口和协议说换就换（2.42 起从 HTTPS 换成了 HTTP）。所以不认死一种：
    # 上次通的 → 文件里写的 → 它实际在听的端口，两种协议都试；哪个通就记住哪个，失效了重新找。

    @staticmethod
    def routes(cached: tuple[str, int] | None, https: int | None, http: int | None, listening: Sequence[int]) -> list[tuple[str, int]]:
        out: list[tuple[str, int]] = [cached] if cached else []
        if https:
            out.append(("https", https))
        if http:
            out.append(("http", http))
        for p in listening:
            out += [("https", p), ("http", p)]
        return list(dict.fromkeys(out))

    @classmethod
    def ask_service(
        cls, svc: AgyService, cached: tuple[str, int] | None = None
    ) -> tuple[dict[str, Any] | None, tuple[str, int] | None, list[str]]:
        """返回（额度，通的那种连法，没通的各是什么结果）。结果里不带令牌，反馈「额度不对」时给人看。"""
        tried: list[str] = []
        if not svc.token:
            return None, None, tried
        done = cls.routes(cached, svc.https, svc.http, [])
        for route in done:
            q = cls._ask_route(svc.token, route, tried)
            if q:
                return q, route, tried
        for route in cls.routes(None, None, None, cls.listening_ports(svc.pid)):
            if route in done:
                continue
            q = cls._ask_route(svc.token, route, tried)
            if q:
                return q, route, tried
        return None, None, tried

    @classmethod
    def _ask_route(cls, token: str, route: tuple[str, int], tried: list[str]) -> dict[str, Any] | None:
        """一种连法：先问 RetrieveUserQuotaSummary，接口不在再问 GetUserStatus。只连本机：不走系统代理，也不跟着跳转，令牌不会被带到别处。"""
        scheme, port = route
        opener = urllib.request.build_opener(
            urllib.request.ProxyHandler({}), _NoRedirect(), urllib.request.HTTPSHandler(context=cls._tls_context()))
        why = ""
        for method in cls.METHODS:
            req = urllib.request.Request(
                f"{scheme}://127.0.0.1:{port}/exa.language_server_pb.LanguageServerService/{method}",
                data=b'{"metadata":{"ideName":"antigravity","extensionName":"antigravity","locale":"en"}}',
                method="POST",
                headers={"Content-Type": "application/json", "X-Codeium-Csrf-Token": token},
            )
            try:
                with opener.open(req, timeout=2.5) as resp:
                    parsed = cls.antigravity_parse(json.loads(resp.read().decode("utf-8")))
                if parsed:
                    return parsed
                why = why or "回复里没有额度"
            except urllib.error.HTTPError as exc:
                exc.close()
                why = why or f"HTTP {exc.code}"
            except ValueError:
                why = why or "回复里没有额度"
            except (OSError, http.client.HTTPException):   # 连都连不上，换接口也没用
                why = why or "连不上"
                break
        tried.append(f"{scheme} {port} {why}")
        return None

    @staticmethod
    def saved(raw: Any, now: float) -> tuple[dict[str, Any], float] | None:
        """存下来的上次额度还能不能用：最多 7 天前的。和 macOS 的 agySaved 一样。"""
        if not isinstance(raw, dict):
            return None
        q, at = raw.get("quota"), raw.get("at")
        if not isinstance(q, dict) or not isinstance(q.get("text"), str) or isinstance(at, bool) or not isinstance(at, (int, float)):
            return None
        return (q, float(at)) if -60 <= now - at < 7 * 86400 else None

    @staticmethod
    def unread_due(since: float | None, now: float) -> bool:
        """服务开着却一直读不到：满一分钟才说（它刚启动时本来就要等几秒）。"""
        return since is not None and now - since >= 60.0

    @classmethod
    def parse_cli_output(cls, stdout: str) -> tuple[dict[str, Any] | None, str | None]:
        raw = (stdout or "").strip()
        if not raw:
            return None, "agy usage 没有输出"
        obj: Any = None
        if raw.startswith("{") and raw.endswith("}"):
            try:
                obj = json.loads(raw)
            except ValueError:
                obj = None
        if not isinstance(obj, dict):
            for line in reversed(raw.splitlines()):
                s = line.strip()
                if s.startswith("{") and s.endswith("}"):
                    try:
                        cand = json.loads(s)
                        if isinstance(cand, dict):
                            obj = cand
                            break
                    except ValueError:
                        continue
        if not isinstance(obj, dict):
            return None, "agy usage 输出不是 JSON"
        status = obj.get("status")
        if isinstance(status, str) and status and status != "SUCCESS":
            return None, str(obj.get("error") or f"agy usage 状态 {status}")
        parsed = cls.antigravity_parse(obj)
        return (parsed, None) if parsed else (None, "agy usage 没给额度")

    @classmethod
    def query_cli(cls, binary: str, timeout: float = 20.0) -> tuple[dict[str, Any] | None, str | None, int]:
        started = time.monotonic()
        env = dict(os.environ)
        env["AGY_CLI_DISABLE_AUTO_UPDATE"] = "true"
        try:
            proc = subprocess.Popen(
                [binary, "usage", "--json"],
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                encoding="utf-8",
                errors="replace",
                env=env,
            )
        except Exception as exc:
            cls.cached_cli_binary = None
            return None, f"起不来 agy：{exc}", int((time.monotonic() - started) * 1000)

        try:
            try:
                out, err = proc.communicate(timeout=timeout)
            except subprocess.TimeoutExpired:
                try:
                    proc.terminate()
                    proc.wait(timeout=0.5)
                except Exception:
                    try:
                        proc.kill()
                        proc.wait(timeout=0.5)
                    except Exception:
                        pass
                return None, f"超时（{int(timeout)} 秒没回）", int((time.monotonic() - started) * 1000)
            except Exception as exc:
                return None, f"读取 agy 出错：{exc}", int((time.monotonic() - started) * 1000)

            ms = int((time.monotonic() - started) * 1000)
            parsed, parse_err = cls.parse_cli_output(out)
            if parsed is not None:
                return parsed, None, ms
            if proc.returncode not in (0, None):
                detail = parse_err if parse_err and parse_err != "agy usage 没有输出" else (err.strip().splitlines()[-1] if err and err.strip() else f"agy 退出码 {proc.returncode}")
                return None, detail, ms
            return None, parse_err, ms
        finally:
            for stream in (proc.stdout, proc.stderr):
                if stream is not None:
                    try:
                        stream.close()
                    except Exception:
                        pass

    @classmethod
    def antigravity_parse(cls, obj: Any) -> dict[str, Any] | None:
        return cls.antigravity_summary(obj) or cls.antigravity_quota(obj)

    @staticmethod
    def antigravity_summary(obj: Any) -> dict[str, Any] | None:
        if not isinstance(obj, dict):
            return None
        groups = None
        resp = obj.get("response")
        if isinstance(resp, dict) and isinstance(resp.get("groups"), list):
            groups = resp.get("groups")
        else:
            status = obj.get("status")
            if status in (None, "SUCCESS"):
                cmd = obj.get("command")
                data = cmd.get("data") if isinstance(cmd, dict) else None
                if isinstance(data, dict) and isinstance(data.get("groups"), list):
                    groups = data.get("groups")
        if not isinstance(groups, list):
            return None

        def piece(label: str, left: float, reset: datetime | None) -> str:
            s = f"{label} 剩余 {_round_half_away_from_zero(left * 100)}%"
            if reset is not None:
                s += f" · {_format_reset(reset)} 重置"
            return s

        rows: list[tuple[str, float, datetime | None]] = []
        bars: list[dict[str, Any]] = []
        indexed = list(enumerate(groups))
        indexed.sort(key=lambda item: (0 if "Gemini" in str(((item[1] or {}).get("displayName") or (item[1] or {}).get("name")) or "") else 1, item[0]))

        win_names = {"weekly": "本周", "daily": "今日", "5h": "5小时"}
        win_order = {"5h": 0, "daily": 1, "weekly": 2}

        for _, g in indexed:
            if not isinstance(g, dict):
                continue
            title = str(g.get("displayName") or g.get("name") or "")
            is_gemini = title.lower() == "gemini models"
            is_gpt = (not is_gemini) and ("Claude" in title or "GPT" in title)
            name = "Gemini" if is_gemini else "Claude/GPT" if is_gpt else title
            buckets = g.get("buckets")
            if not isinstance(buckets, list):
                buckets = []
            cands: list[tuple[str, str, float, datetime | None]] = []
            for b in buckets:
                if not isinstance(b, dict):
                    continue
                rf = b.get("remainingFraction")
                if rf is None:
                    rf = b.get("remaining_fraction")
                left = float(rf) if isinstance(rf, (int, float)) and not isinstance(rf, bool) else 0.0
                win = str(b.get("window") or "")
                disp = b.get("displayName") or b.get("name")
                window = win_names.get(win) or (disp if isinstance(disp, str) and disp else win)
                reset = _parse_iso(b.get("resetTime") or b.get("reset_time"))
                cands.append((win, window, left, reset))

            if not cands:
                continue

            tightest = cands[0]
            for c in cands[1:]:
                if c[2] < tightest[2]:
                    tightest = c
                elif c[2] == tightest[2]:
                    c_ts = c[3].timestamp() if c[3] else float("-inf")
                    t_ts = tightest[3].timestamp() if tightest[3] else float("-inf")
                    if c_ts > t_ts:
                        tightest = c

            five = next((c for c in cands if c[0] == "5h"), None)
            pick = five if (tightest[2] > 0.1 and five is not None and five[2] < 1.0) else tightest
            row_label = f"{name} {pick[1]}" if len(cands) > 1 else name
            rows.append((row_label, pick[2], pick[3]))

            pool = "Gemini" if is_gemini else "Claude/GPT" if is_gpt else re.sub(r"^Gemini\s+(\d+\s+)?", "", title)
            for c in sorted(cands, key=lambda x: win_order.get(x[0], 3)):
                bar: dict[str, Any] = {"label": f"{pool} {c[1]}", "left": c[2], "group": pool}
                if c[3] is not None:
                    bar["reset"] = int(c[3].timestamp())
                bars.append(bar)

        if not rows:
            return None
        return {
            "text": " ｜ ".join(piece(l, lf, r) for l, lf, r in rows),
            "low": min(r[1] for r in rows) <= 0.1,
            "bars": bars,
        }

    @staticmethod
    def antigravity_quota(obj: Any) -> dict[str, Any] | None:
        if not isinstance(obj, dict):
            return None
        st = obj.get("userStatus")
        if not isinstance(st, dict):
            return None
        cfg = st.get("cascadeModelConfigData")
        if not isinstance(cfg, dict):
            return None
        models = cfg.get("clientModelConfigs")
        if not isinstance(models, list):
            return None

        groups: list[dict[str, Any]] = []
        for m in models:
            if not isinstance(m, dict):
                continue
            qi = m.get("quotaInfo")
            if not isinstance(qi, dict):
                continue
            if m.get("disabled") is True or (qi.get("remainingFraction") is None and qi.get("resetTime") is None):
                continue
            rf = qi.get("remainingFraction")
            left = float(rf) if isinstance(rf, (int, float)) and not isinstance(rf, bool) else 0.0
            reset = _parse_iso(qi.get("resetTime"))
            label = str(m.get("label") or "")
            name = "Gemini" if label.startswith("Gemini") else "Claude/GPT"
            existing = next((g for g in groups if g["name"] == name), None)
            if existing is not None:
                if left < existing["left"]:
                    existing["left"] = left
                    existing["reset"] = reset or existing["reset"]
            else:
                groups.append({"name": name, "left": left, "reset": reset})

        if not groups:
            return None
        groups.sort(key=lambda g: 0 if g["name"] == "Gemini" else 1)
        min_left = min(g["left"] for g in groups)
        parts: list[str] = []
        for i, g in enumerate(groups):
            piece = f"{g['name']} 剩余 {_round_half_away_from_zero(g['left'] * 100)}%"
            if (i == 0 or g["left"] <= 0.1) and g["reset"] is not None:
                piece += f" · {_format_reset(g['reset'])} 重置"
            parts.append(piece)
        return {"text": " ｜ ".join(parts), "low": min_left <= 0.1}

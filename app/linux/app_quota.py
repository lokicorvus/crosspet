"""Codex and Antigravity quota polling (mirrors App+Quota.swift / Pet.Quota.cs)."""

from __future__ import annotations

import json
import threading
import time
from typing import Any

import gi

from gi.repository import GLib

from .app_helpers import _app_dep, _clock, _hm
from .paths import _atomic_write_text, app_log
from .quota import AntigravityQuota, CodexQuotaSource


class AppQuotaMixin:
    """Codex and Antigravity quota polling (mirrors App+Quota.swift / Pet.Quota.cs)."""

    def _cancel_agy_turn_end_timers(self) -> None:
        timers = getattr(self, "_agy_turn_end_timers", None)
        if not timers:
            return
        for sid in list(timers):
            try:
                GLib.source_remove(sid)
            except Exception:
                pass
        timers.clear()

    def _schedule_agy_turn_end(self) -> None:
        timers = getattr(self, "_agy_turn_end_timers", None)
        if timers is None:
            timers = []
            self._agy_turn_end_timers = timers
        self._cancel_agy_turn_end_timers()
        for delay in (800, 3000):
            box: list[int] = []

            def fire(_box: list[int] = box) -> bool:
                if _box and _box[0] in timers:
                    timers.remove(_box[0])
                self.refresh_antigravity_quota("turnEnd")
                return False

            sid = GLib.timeout_add(delay, fire)
            if isinstance(sid, int) and sid > 0:
                box.append(sid)
                timers.append(sid)

    # 只有 Antigravity 开着才问得到，所以存一份，桌宠重启后也能先显示
    def _load_agy_last(self) -> None:
        try:
            raw = json.loads((self.root / "agy-quota-last.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return
        self.agy_last = AntigravityQuota.saved(raw, time.time())

    def _save_agy_last(self) -> None:
        path = self.root / "agy-quota-last.json"
        try:
            if self.agy_last is None:
                path.unlink(missing_ok=True)
            else:
                _atomic_write_text(path, json.dumps({"quota": self.agy_last[0], "at": self.agy_last[1]}, ensure_ascii=False))
        except OSError as exc:
            _app_dep("app_log", app_log)(f"保存 Gemini 额度失败：{exc!r}")

    def _check_antigravity_daemon(self) -> None:
        if not self.ready or not self.config.get_bool("agyQuota", False):
            return
        hub = AntigravityQuota.antigravity_hub(AntigravityQuota.daemon_dirs())
        sig = (hub.pid, hub.https, hub.http) if hub is not None else None
        if sig == self._agy_hub_sig:
            # 刚打开时 hub 文件可能先写出来、服务还在启动：30 秒内没问到就每 3 秒只再问一次 hub
            if sig is not None and not self.agy_live and time.monotonic() < getattr(self, "agy_launch_until", 0.0):
                self.refresh_antigravity_quota("launch")
            return
        self._agy_hub_sig = sig
        if sig is not None:
            self.agy_launch_until = time.monotonic() + 30.0
            self.refresh_antigravity_quota("daemon")
        else:
            self.agy_launch_until = 0.0
            self.agy_live = False
            self.agy_unread_since = None
            self._push_agy_stale()

    def _timer_quota(self) -> bool:
        try:
            self.refresh_codex_quota("tick")
            self.refresh_antigravity_quota("tick")
        except Exception as exc:
            _app_dep("app_log", app_log)(f"定时任务出错（quota）：{exc!r}")
        return True

    def refresh_codex_quota(self, why: str) -> None:
        if not self.ready or not self.config.get_bool("gptQuota", False) or self.codex_in_flight:
            return
        if why == "tick" and (self.screens_asleep or self.user_hidden or getattr(self, "agent_standby", False)):
            return
        since = time.monotonic() - self.codex_live_at
        if why == "now":
            due = True
        elif why == "turnEnd":
            due = since >= 20.0
        else:
            busy_ago = (time.time() - self.codex_busy_at) if self.codex_busy_at is not None else None
            due = CodexQuotaSource.codex_tick_due(since, busy_ago)
        if not due:
            return

        self.codex_live_at = time.monotonic()
        self.codex_in_flight = True

        def worker() -> None:
            binary = CodexQuotaSource.find_binary()
            if not binary:
                rl, err, ms = None, "没找到 codex 程序", 0
            else:
                rl, err, ms = CodexQuotaSource.query_live(binary)

            def finish() -> bool:
                self.codex_in_flight = False
                self._apply_codex(rl, err, ms)
                return False

            GLib.idle_add(finish)

        threading.Thread(target=worker, name="crosspet-codex-quota", daemon=True).start()

    def _apply_codex(self, rl: dict[str, Any] | None, err: str | None, ms: int) -> None:
        if not self.config.get_bool("gptQuota", False):
            return
        now = time.time()
        if rl is not None:
            self.codex_last = (rl, now)
            self.codex_note = ""
        elif self.codex_last is None:
            self.codex_note = f"问不到 Codex：{err or '原因不明'}"
        if rl is None:
            _app_dep("app_log", app_log)(f"GPT 额度查询失败：{err or '原因不明'}")
        tag = f"Codex 服务，{ms / 1000:.1f} 秒" if rl is not None else f"没问到：{err or '原因不明'}"
        extra = ""
        if self.codex_last is not None:
            prefix = f"沿用 {_hm(self.codex_last[1])} 的数：" if rl is None else ""
            extra = prefix + CodexQuotaSource.brief(self.codex_last[0])
        self.last_gpt_quota = f"{_clock()} （{tag}）{extra}"
        self.push_settings()
        if self.codex_last is None:
            self.quota_js("gpt", "setCodexQuota(null)")
            return
        payload = CodexQuotaSource.payload("live" if rl is not None else "stale", self.codex_last[0], err, ms)
        payload["at"] = self.codex_last[1]
        self.quota_js("gpt", f"setCodexQuota({json.dumps(payload, ensure_ascii=False)})")

    @staticmethod
    def _is_antigravity_state(state: Any) -> bool:
        if not isinstance(state, dict):
            return False
        client = state.get("client")
        if isinstance(client, str) and client:
            return client == "antigravity"
        host = state.get("host")
        if isinstance(host, str) and host and host != "gemini":
            return False
        return state.get("event") in ("Stop", "PreInvocation", "PostToolUse")

    def refresh_antigravity_quota(self, why: str = "now") -> None:
        if not self.ready or not self.config.get_bool("agyQuota", False):
            return
        if why in ("tick", "launch") and (self.screens_asleep or self.user_hidden or getattr(self, "agent_standby", False)):
            return
        since = time.monotonic() - self.agy_live_at
        if why in ("now", "daemon", "launch"):
            due = True
        elif why == "turnEnd":
            due = since >= 1.5
        elif why in ("front", "wake"):
            due = (not self.agy_live) or since >= 5.0
        elif why == "event":
            due = (not self.agy_live) or since >= 8.0
        else:
            busy_ago = (time.time() - self.agy_busy_at) if self.agy_busy_at is not None else None
            due = AntigravityQuota.antigravity_tick_due(since, busy_ago, self.agy_live)
        if not due:
            return
        if self.agy_in_flight:
            if why in ("now", "daemon", "turnEnd"):
                self.agy_pending_force = True
            return

        self.agy_in_flight = True
        self.agy_live_at = time.monotonic()

        def worker() -> None:
            # 刚打开 30 秒内反复试时只看 hub 文件，不去扫一遍全部进程或起 agy 命令行
            svc = AntigravityQuota.antigravity_hub(AntigravityQuota.daemon_dirs()) or (
                None if why == "launch" else AntigravityQuota.antigravity_server()
            )
            parsed: dict[str, Any] | None = None
            route: tuple[str, int] | None = None
            note = ""
            daemon_attempted = svc is not None
            cli_due = False
            via_cli = False

            if svc is not None:
                cached = self.agy_route[1] if (self.agy_route and self.agy_route[0] == svc.pid) else None
                parsed, route, tried = AntigravityQuota.ask_service(svc, cached)
                note = f"{_clock()} {svc.note}"
                if route is not None:
                    note += f"，走 {route[0]} {route[1]}"
                if tried:
                    note += "，没通的：" + "、".join(tried)

            if parsed is None:
                cli_since = time.monotonic() - getattr(self, "agy_cli_at", -1e9)
                busy_ago = (time.time() - self.agy_busy_at) if self.agy_busy_at is not None else None
                cli_due = False if why == "launch" else AntigravityQuota.agy_cli_due(why, cli_since, busy_ago)
                if cli_due:
                    # 没找到 agy 也算问过一次：找它要起登录 shell，不能每次都来一遍
                    self.agy_cli_at = time.monotonic()
                    bin_path = AntigravityQuota.find_cli_binary()
                    if bin_path:
                        via_cli = True
                        parsed, cli_err, cli_ms = AntigravityQuota.query_cli(bin_path, timeout=20.0)
                        if parsed is not None:
                            note = f"{_clock()} （agy 命令行，{cli_ms / 1000:.1f} 秒）"
                        else:
                            note = (note + "；" if note else f"{_clock()} ") + f"agy 命令行失败：{cli_err or '原因不明'}"
                    elif not daemon_attempted:
                        note = f"{_clock()} 没找到 Antigravity 的服务进程（daemon/hub_*.json 和启动参数里都没有令牌，也没找到 agy 命令）"
                elif not daemon_attempted:
                    note = f"{_clock()} 没找到 Antigravity 的服务进程（daemon/hub_*.json 和启动参数里都没有令牌）"

            def finish() -> bool:
                self.agy_in_flight = False
                if not self.config.get_bool("agyQuota", False):
                    self.agy_pending_force = False
                    return False
                if parsed is not None:
                    if note:
                        self.last_agy_note = note
                    now_ts = time.time()
                    self.agy_route = (svc.pid, route) if (svc is not None and route is not None) else None
                    self.agy_unread_since = None
                    self.agy_launch_until = 0.0
                    self.agy_last = (parsed, now_ts)
                    self._save_agy_last()
                    self.agy_source = "cli" if via_cli else "daemon"
                    self.agy_live = True
                    self.quota_js("gemini", f"setQuota('gemini', {json.dumps(parsed, ensure_ascii=False)})")
                else:
                    keep_cli_live = (
                        not daemon_attempted
                        and not cli_due
                        and getattr(self, "agy_source", None) == "cli"
                        and self.agy_last is not None
                    )
                    if not keep_cli_live:
                        if note:
                            self.last_agy_note = note
                        self.agy_route = None
                        self.agy_live = False
                        self.agy_source = None
                        if not daemon_attempted:
                            self.agy_unread_since = None
                        elif self.agy_unread_since is None:
                            self.agy_unread_since = time.monotonic()
                        self._push_agy_stale()
                        if daemon_attempted and not via_cli and why in ("daemon", "now", "front"):
                            GLib.timeout_add(2500, lambda: (self.refresh_antigravity_quota("turnEnd"), False)[1])
                if self.agy_pending_force:
                    self.agy_pending_force = False
                    GLib.timeout_add(300, lambda: (self.refresh_antigravity_quota("now"), False)[1])
                return False

            GLib.idle_add(finish)

        threading.Thread(target=worker, name="crosspet-agy-quota", daemon=True).start()

    def _push_agy_stale(self) -> None:
        if not self.config.get_bool("agyQuota", False):
            return
        if self.agy_last is None:
            unread = AntigravityQuota.unread_due(self.agy_unread_since, time.monotonic())
            self.quota_js("gemini", "setQuota('gemini', " + ('{"unread": true}' if unread else "null") + ")")
            return
        q = dict(self.agy_last[0])
        q["source"] = "stale"
        q["at"] = self.agy_last[1]
        self.quota_js("gemini", f"setQuota('gemini', {json.dumps(q, ensure_ascii=False)})")

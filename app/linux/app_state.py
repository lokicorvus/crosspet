"""Main WebView lifecycle, state polling, and active window tracking (mirrors App+State.swift / Pet.Foreground.cs)."""

from __future__ import annotations

import json
import time
from typing import Any

import gi

from gi.repository import GLib

from . import lang, user_plugins
from .app_helpers import _app_dep, _js_quote
from .paths import app_log
from .wm import ActiveWindow


class AppStateMixin:
    """Main WebView lifecycle, state polling, and active window tracking (mirrors App+State.swift / Pet.Foreground.cs)."""

    def _on_main_load_started(self) -> None:
        if getattr(self, "plugin_panels", None):
            self.plugin_panels.reset()
        self.follow_event_gen += 1
        self.ready = False
        self.page_gathering = False

    def _on_main_crash(self) -> None:
        now = time.monotonic()
        self._page_crashes = [t for t in self._page_crashes if now - t < 60.0] + [now]
        if len(self._page_crashes) > 3:
            _app_dep("app_log", app_log)(f"桌宠页面的网页进程一分钟里退出了 {len(self._page_crashes)} 次，不再重新载入")
            return
        if self.multi_pets_on or self.companions or self.leaving_companions:
            _app_dep("app_log", app_log)("桌宠页面的网页进程退出了，关掉额外的桌宠、重新载入")
            for c in list(self.companions.values()) + list(self.leaving_companions):
                c.close()
            self.page_gathering = False
            self.egg_allowed = True
        else:
            _app_dep("app_log", app_log)("桌宠页面的网页进程退出了，重新载入")
        self.surface.reload()

    def _restore_character(self) -> None:
        saved = self.config.get_str("character")
        if saved and saved in self.character_ids:
            self.current_id = saved
            self.js(f"setCharacter({_js_quote(saved)}, true)")
        else:
            # 首次启动或原角色已移除时，网页 init() 已选中按 id 排序的第一个非彩蛋角色。
            # 不要等打开设置后才同步，否则状态命令、托盘和跟随判断都把当前角色当成空。
            self.current_id = next(iter(self.character_ids), None)

    def _on_main_load_finished(self) -> None:
        self.ready = True
        self.importing_save = False
        self.js(self.adopt_save_code() + f"restoreFriendship({self._saved_friendship_json()})")
        self.js(f"restoreNotebook({self._saved_notebook_json()})")
        self.js(user_plugins.restore_code(self.root))   # 插件启用名单和数据，同上，要在 init 之前
        self.load_characters()

        self._restore_character()

        self._companions_main_reloaded()
        self.push_multi_pets()
        self.apply_main_pet()

        saved_dock = self.config.get_str("dock")
        if saved_dock and self.edge_dock_enabled:
            GLib.timeout_add(1500, lambda: (self.set_dock(saved_dock), False)[1])

        self.js(
            f"setLanguage({_js_quote(lang.current())}); "
            f"setAuraMode({_js_quote(self.aura_mode)}); "
            f"setShowName({str(self.show_name).lower()}); "
            f"setShowMinis({str(self.show_minis).lower()}); "
            f"setMinisFrom({_js_quote(self.minis_from)}); "
            f"setMiniSlots({json.dumps(self.mini_slots, ensure_ascii=False)}); "
            f"setMiniSkip({json.dumps(self.mini_skip, ensure_ascii=False)}); "
            f"setAgyQuotaMode({_js_quote(self.agy_quota_mode)}); "
            f"setEggsEnabled({str(self.eggs_enabled).lower()}); "
            f"setPowerSave({str(self.power_save).lower()}); "
            f"setClickEffects({str(self.click_effects).lower()}); "
            f"setNeverSleep({str(self.no_sleep).lower()}); "
            f"setEdgeDockInteract({str(self.edge_dock_interact).lower()}); "
            f"setQuotaAggregate({str(self.quota_aggregate).lower()}); "
            f"setCodexResets({str(self.codex_resets).lower()}); "
            f"setGeminiResets({str(self.gemini_resets).lower()}); "
            f"setRandomOutfit({str(self.random_outfit).lower()}); "
            f"setPeakStyle({_js_quote(self.peak_style)}); "
            f"setQuotaStyle({_js_quote(self.quota_style)}); "
            f"setPeakSkins({self.peak_skins_json}); "
            f"{self.break_reminders_js}"
        )
        self.apply_sizes(anchor="corner")
        self.update_page_hidden()
        self.push_agent_presence()
        self.stamps = {}
        try:
            self.poll_states()
        except Exception as exc:
            _app_dep("app_log", app_log)(f"首次读取状态出错：{exc!r}")
        self.refresh_codex_quota("now")
        self.refresh_antigravity_quota("now")
        self.refresh_plugins(tell_pet=True)
        if self.companions_forwarding:
            self.start_forwarding()

        win = self.wm.active_window()
        mapped, ident = self._map_window_to_target(win)
        if self.follow_apps and not self.solo_pet and mapped:
            target = self.host_character(mapped)
            if target in self.character_ids:
                self.follow_foreground(target, why="startup", via=ident)

    def _on_wm_event(self, ev_name: str) -> None:
        if ev_name in ("fullscreen", "workspace", "focusedmon"):
            self.fullscreen_override = False
            self.check_fullscreen()
        elif ev_name in ("activewindow", "activewindowv2"):
            self._handle_active_window_change()
        elif ev_name in ("openwindow", "closewindow"):
            self.push_running()
            self.watch_client_quit()
        elif ev_name in ("monitoradded", "monitorremoved"):
            self.apply_dock()

    def _timer_wm_poll(self) -> bool:
        try:
            win = self.wm.active_window()
            sig = tuple(win.identifiers) if win else ()
            full = bool(win and win.fullscreen)
            if sig != self._last_active_sig:
                self._last_active_sig = sig
                self._handle_active_window_change(win)
            elif full != self._last_fullscreen_flag:
                self._last_fullscreen_flag = full
                self.check_fullscreen()
        except Exception as exc:
            _app_dep("app_log", app_log)(f"定时任务出错（wm_poll）：{exc!r}")
        return True

    def _handle_active_window_change(self, win: ActiveWindow | None = None) -> None:
        self.follow_event_gen += 1
        self.fullscreen_override = False
        self.check_fullscreen()
        if not self.ready:
            return
        if self._pending_switch_source is not None:
            GLib.source_remove(self._pending_switch_source)
            self._pending_switch_source = None
        if win is None:
            win = self.wm.active_window()
        self.push_foreground(win)
        mapped, ident = self._map_window_to_target(win)
        if mapped == "gemini" or (win is not None and any(i in self.AGY_CLASSES for i in win.identifiers)):
            self.refresh_antigravity_quota("front")
        if not self.follow_apps or self.solo_pet:
            return
        if not mapped:
            return
        cid = self.host_character(mapped)
        if cid == self.current_id or cid not in self.character_ids:
            return

        def do_switch() -> bool:
            self._pending_switch_source = None
            cur_win = self.wm.active_window()
            cur_mapped, cur_ident = self._map_window_to_target(cur_win)
            if cur_ident != ident or not cur_mapped:
                return False
            self.follow_foreground(
                cid,
                why="front",
                via=ident,
                still=lambda: self._map_window_to_target(self.wm.active_window())[1] == ident,
            )
            return False

        self._pending_switch_source = GLib.timeout_add(500, do_switch)

    def _timer_poll_states(self) -> bool:
        try:
            self.poll_states()
        except Exception as exc:
            _app_dep("app_log", app_log)(f"定时任务出错（poll_states）：{exc!r}")
        return True

    def poll_states(self) -> None:
        if not self.ready:
            return
        latest_active: tuple[str | None, float] = (None, 0.0)
        now = time.time()
        for cid in self.character_ids + ["current"]:
            for kind in ("state", "quota", "sessions"):
                if cid == "current" and kind == "quota":
                    continue
                if cid == "deepseek" and kind == "quota" and not self.ds_quota_enabled:
                    continue
                url = self.state_dir / f"{cid}-{kind}.json"
                key = f"{cid}-{kind}"
                try:
                    stamp = url.stat().st_mtime
                except OSError:
                    continue
                if stamp == self.stamps.get(key):
                    continue
                self.stamps[key] = stamp
                if kind == "state" and now - stamp > 600:
                    self._note_pet(cid, None, "skipped", "stale")
                    continue
                try:
                    text = url.read_text(encoding="utf-8")
                except OSError:
                    continue

                parsed: dict[str, Any] | None = None
                if kind == "state":
                    try:
                        obj = json.loads(text)
                        if isinstance(obj, dict):
                            parsed = obj
                    except ValueError:
                        parsed = None
                    if parsed and isinstance(parsed.get("pose"), str):
                        pose = parsed["pose"]
                        self.last_pose[cid] = (pose, stamp)
                        ts = parsed.get("ts")
                        if (
                            cid != "current"
                            and pose not in ("idle", "sleeping")
                            and isinstance(ts, (int, float))
                            and now - float(ts) < 30.0
                            and float(ts) > latest_active[1]
                        ):
                            latest_active = (cid, float(ts))

                if kind == "sessions":
                    if not self.pause_real_events:
                        self.js(f"setSessions({_js_quote(cid)}, {text})")
                    self.note_sessions(cid, text)
                    continue

                self.dev_js(f"logEvent({_js_quote(cid)}, {_js_quote(kind)}, {text}, {str(self.pause_real_events).lower()})")
                if self.pause_real_events:
                    if kind == "state":
                        self._note_pet(cid, parsed, "skipped", "paused")
                    continue
                if kind == "state":
                    self._note_pet(cid, parsed, "played")
                    self.js(f"applyCharState({_js_quote(cid)}, {text})")
                    if cid != "current":
                        self.note_char_state(cid, text, stamp)
                else:
                    self.quota_js(cid, f"setQuota({_js_quote(cid)}, {text})")

                if kind == "state" and cid == "gpt":
                    if '"event": "Stop"' in text or '"event":"Stop"' in text:
                        self.codex_busy_at = None
                        GLib.timeout_add(1500, lambda: (self.refresh_codex_quota("turnEnd"), False)[1])
                    else:
                        self.codex_busy_at = stamp
                elif kind == "state" and cid == "gemini" and self._is_antigravity_state(parsed):
                    if '"event": "Stop"' in text or '"event":"Stop"' in text:
                        self.agy_busy_at = None
                        self._schedule_agy_turn_end()
                    else:
                        self.agy_busy_at = stamp
                        self.refresh_antigravity_quota("event")

        if latest_active[0] is not None:
            self.follow_event(latest_active[0])

        self.poll_client_states()
        self.apply_layer()
        self.update_dock()
        for c in list(self.companions.values()):
            c.update_dock()

        for host in ("deepseek", "workbuddy", "zcode", "claude", "gpt", "qwen", "qoder", "kimi", "cursor", "opencode", "trae", "ccgui", "minimax"):
            url = self.state_dir / f"{host}-host.json"
            try:
                stamp = url.stat().st_mtime
            except OSError:
                continue
            skey = f"{host}-host"
            if stamp == self.stamps.get(skey):
                continue
            self.stamps[skey] = stamp
            if not self.follow_apps or self.solo_pet or self.pause_real_events:
                continue
            win = self.wm.active_window()
            mapped, ident = self._map_window_to_target(win)
            if mapped != host:
                continue
            cid = self.host_character(host)
            if cid != self.current_id and cid in self.character_ids:
                self.follow_foreground(
                    cid,
                    why="host",
                    via=host,
                    still=lambda i=ident: self._map_window_to_target(self.wm.active_window())[1] == i,
                )

    def follow_event(self, cid: str) -> None:
        self.follow_event_gen += 1
        gen = self.follow_event_gen
        if not self.ready or self.pause_real_events or not self.follow_events or self.solo_pet or cid == self.current_id:
            return
        win = self.wm.active_window()
        host, ident = self._map_window_to_target(win)
        fg_id = self.host_character(host) if host else None
        cur_at = self.current_id
        apps = self.follow_apps
        events = self.follow_events
        mine = self.last_pose.get(cur_at) if cur_at else None
        payload = {
            "eventId": cid,
            "foregroundId": fg_id,
            "followApps": apps,
            "followEvents": events,
            "characters": self.character_ids,
            "multiPets": self.multi_pets_on,
            "currentPose": mine[0] if mine else None,
            "currentAge": (time.time() - mine[1]) if mine else None,
        }
        js_arg = json.dumps(payload, ensure_ascii=False)

        def on_verdict(verdict: Any) -> None:
            if (
                self.follow_event_gen != gen
                or not self.ready
                or self.pause_real_events
                or self.current_id != cur_at
                or self.follow_apps != apps
                or self.follow_events != events
                or self.solo_pet
            ):
                self._note_pet(cid, None, "skipped", "answer-stale")
                return
            now_host, now_ident = self._map_window_to_target(self.wm.active_window())
            now_fg = self.host_character(now_host) if now_host else None
            if now_ident != ident or now_host != host or now_fg != fg_id or cid not in self.character_ids:
                self._note_pet(cid, None, "skipped", "answer-stale")
                return
            if verdict != "ok":
                self._note_pet(cid, None, "skipped", str(verdict or "policy"))
                return
            if cid != self.current_id:
                self.switch_to(cid, why="event")

        self.js(f"FollowPolicy.eventSkip({js_arg}) || 'ok'", on_verdict)

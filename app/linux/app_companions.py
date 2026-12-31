"""Multi-pet companions, state forwarding, and pet message routing (mirrors App+Companions.swift / Pet.Companions.cs)."""

from __future__ import annotations

from pathlib import Path
import json
import os
import time
from typing import Any, Callable

from . import lang, user_plugins
from .app_helpers import _app_dep, _js_quote
from .companion import Companion
from .paths import app_log
from .placement import HEAD_ROOM, Rect, companion_dock_spot, companion_pick
from .window import eval_js
from .wm import ActiveWindow, TERMINAL_CLASSES


class AppCompanionsMixin:
    """Multi-pet companions, state forwarding, and pet message routing (mirrors App+Companions.swift / Pet.Companions.cs)."""

    def companion_origin(self, key: str, w: float, h: float) -> tuple[float, float]:
        others = [c.surface.rect for c in list(self.companions.values()) + list(self.leaving_companions)]
        mons = self.wm.monitors()
        saved_rect: Rect | None = None
        saved = self.config.get_list(f"origin-{key}")
        if len(saved) == 2 and all(isinstance(v, (int, float)) for v in saved):
            r = Rect(float(saved[0]), float(saved[1]), w, h)
            match_mon = next((m for m in mons if m.work_area.intersects(r.inset(40, 40))), None)
            if match_mon is not None:
                vf = match_mon.work_area
                x = min(max(r.min_x, vf.min_x), max(vf.min_x, vf.max_x - w))
                y = min(max(r.min_y, vf.min_y - h * HEAD_ROOM), max(vf.min_y, vf.max_y - h))
                saved_rect = Rect(x, y, w, h)

        cur_mon = self.surface.current_monitor()
        vf = cur_mon.work_area if cur_mon else self._primary_work_area()
        picked = companion_pick(self.surface.rect, others, saved_rect, self.companion_target, w, h, vf)
        side = self.config.get_str(f"dock-{key}")
        if side and self.edge_dock_enabled:
            # 一会儿会滑回边上（_restore_dock），直接按贴边放，不然和主桌宠同一排，滑过去就叠上（#77）
            want = saved_rect or picked
            mon = next((m for m in mons if m.work_area.intersects(want.inset(40, 40))), None)
            picked = companion_dock_spot(want, [self.surface.rect, *others], side, mon.work_area if mon else vf)
        return picked.x, picked.y

    def handle_pet(self, body: Any) -> None:
        if not isinstance(body, dict):
            return
        if user_plugins.handle_pet(self, body, _app_dep("eval_js", eval_js)):
            return
        asking = body.get("taskAsk") is True
        if asking or body.get("taskDone") is True:
            if (self.ready and not self.pause_real_events and not self.screens_asleep
                    and not self.concealed and self.config.get_bool("askSound" if asking else "taskSound", False)):
                self.play_task_sound(asking)
            return
        self.handle_companion_message(body)
        if isinstance(body.get("agentStandby"), bool):
            if self.ready and self.follow_agent_visibility:
                self.set_agent_standby(body["agentStandby"])
        if body.get("openCards") is True:
            self.open_cards()
        if body.get("openApp") is True and self.current_id:
            client = body.get("client") if isinstance(body.get("client"), str) and body.get("client") else None
            self.open_desktop_app(self.current_id, client, self.js)
        tab = body.get("openSettings")
        if isinstance(tab, str):
            self.open_settings_at(tab)
        wear = body.get("wear")
        if isinstance(wear, dict):
            cid = wear.get("id")
            skin = wear.get("skin")
            if (
                isinstance(cid, str)
                and isinstance(skin, str)
                and cid in self.character_ids
                and (not skin or any(s[0] == skin for s in self.skin_choices.get(cid, [])))
            ):
                self.wear(cid, skin)

    def handle_companion_message(self, d: dict[str, Any]) -> None:
        if isinstance(d.get("companionLeave"), str):
            self.companion_leave(d["companionLeave"])
        if isinstance(d.get("companions"), list):
            was = self.companions_forwarding
            self.page_gathering = bool(d.get("gathering", False))
            self.companion_expected = int(d.get("expected") or 0)
            self.sync_companions(d["companions"])
            if self.companions_forwarding and not was:
                self.start_forwarding()
        if isinstance(d.get("companionCall"), dict):
            self.companion_call(d["companionCall"])
        if isinstance(d.get("gatherLabel"), str):
            prev = getattr(self, "gather_label", "")
            self.gather_label = d["gatherLabel"]  # 节日集合：页面按日期给
            if self.gather_label != prev and getattr(self, "tray", None) is not None:
                self.tray.refresh_menu()
        if isinstance(d.get("eggAllowed"), bool):
            self.egg_allowed = d["eggAllowed"]
        if isinstance(d.get("friendship"), list):
            self.friendship_rows = d["friendship"]
            self.push_settings()
        if isinstance(d.get("friendshipStore"), dict):
            self._save_json_file(self.friendship_file, d["friendshipStore"])
        if isinstance(d.get("notebookStore"), dict):
            self._save_json_file(self.notebook_file, d["notebookStore"])
        if d.get("notebookBackfill") is True:
            self.run_notebook_backfill()

    def _save_json_file(self, path: Path, obj: dict[str, Any]) -> None:
        if getattr(self, "importing_save", False) and path in (self.friendship_file, self.notebook_file, self.cards_file):
            return   # 正在导入存档：旧页面发来的进度不收
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            tmp = path.with_name(f".{path.name}.{os.getpid()}.tmp")
            tmp.write_text(json.dumps(obj, ensure_ascii=False, sort_keys=True), encoding="utf-8")
            tmp.replace(path)
        except OSError:
            pass

    def _saved_friendship_json(self) -> str:
        try:
            obj = json.loads(self.friendship_file.read_text(encoding="utf-8"))
            if isinstance(obj, dict):
                return json.dumps(obj, ensure_ascii=False)
        except (OSError, ValueError):
            pass
        return "null"

    def _saved_notebook_json(self) -> str:
        try:
            obj = json.loads(self.notebook_file.read_text(encoding="utf-8"))
            if isinstance(obj, dict):
                return json.dumps(obj, ensure_ascii=False)
        except (OSError, ValueError):
            pass
        return "null"

    def sync_companions(self, lst: list[Any]) -> None:
        seen: set[str] = set()
        self.companion_target = max(len(lst), self.companion_expected)
        for pet in lst:
            if not isinstance(pet, dict):
                continue
            pid = pet.get("id")
            ch = pet.get("character")
            if not isinstance(pid, str) or not pid or pid in seen or ch not in self.character_ids:
                continue
            seen.add(pid)
            if pid in self.companions:
                self.companions[pid].update(pet)
                if self.companions[pid].is_tucked:
                    self.js(f"setCompanionTucked({_js_quote(pid)}, true)")
            else:
                self.companions[pid] = Companion(self, pet)
        for pid, comp in list(self.companions.items()):
            if pid not in seen:
                comp.close()
        self.tray.refresh_menu()

    def companion_leave(self, pid: str) -> None:
        comp = self.companions.pop(pid, None)
        if comp is None:
            return
        self.leaving_companions.append(comp)
        comp.leave()
        self.tray.refresh_menu()

    def companion_call(self, call: dict[str, Any]) -> None:
        pid = call.get("id")
        fn = call.get("fn")
        args = call.get("args")
        if (
            not isinstance(pid, str)
            or fn not in ("celebrate", "chat", "answerRoll", "miniGift", "showPackGift", "pluginPeerCommand")
            or not isinstance(args, list)
            or pid not in self.companions
        ):
            return
        self.companions[pid].js(f"{fn}.apply(null, {json.dumps(args, ensure_ascii=False)})")

    def companion_closed(self, comp: Companion) -> None:
        if self.companions.get(comp.id) is comp:
            del self.companions[comp.id]
            self.js(f"pluginPeerMessage({json.dumps(comp.id)},{{state:null}}); setCompanionTucked({_js_quote(comp.id)}, false)")
        self.leaving_companions = [c for c in self.leaving_companions if c is not comp]
        self.tray.refresh_menu()

    def _companions_main_reloaded(self) -> None:
        self.page_gathering = False
        if self.multi_pets_on:
            return
        for c in list(self.companions.values()) + list(self.leaving_companions):
            c.close()
        self.egg_allowed = True

    def gather_companions(self, _item: Any = None) -> None:
        if not self.ready:
            return

        def on_res(r: Any) -> None:
            if r is True:
                was = self.companions_forwarding
                self.page_gathering = True
                if not was:
                    self.start_forwarding()

        self.js("gather()", on_res)

    def call_companion(self, cid: str) -> None:
        if not self.ready:
            return

        def on_res(r: Any) -> None:
            if r is True:
                was = self.companions_forwarding
                self.page_gathering = True
                if not was:
                    self.start_forwarding()

        self.js(f"callCompanion({_js_quote(cid)})", on_res)

    def dismiss_companions(self, _item: Any = None) -> None:
        if self.ready:
            self.js("dismiss()")

    def push_multi_pets(self) -> None:
        obj = {"on": self.multi_pets_on, "rest": self.pets_rest, "mainPet": self.main_pet, "soloPet": self.solo_pet}
        self.js(f"setMultiPets({json.dumps(obj, ensure_ascii=False)})")

    def set_companion_setting(self, key: str, value: Any) -> bool:
        if key == "multiPets":
            was = self.companions_forwarding
            self.config.set("multiPets", bool(value))
            self.push_multi_pets()
            self.apply_main_pet()
            if self.companions_forwarding and not was:
                self.start_forwarding()
            return True
        if key == "petsRest":
            if value in ("auto", "stay", "open"):
                self.config.set("petsRest", value)
                self.push_multi_pets()
            return True
        if key == "mainPet":
            if isinstance(value, str) and (not value or value in self.character_ids):
                self.config.set("mainPet", value)
                self.push_multi_pets()
                self.apply_main_pet()
            return True
        if key == "soloPet":
            if isinstance(value, str) and (not value or value in self.character_ids):
                self.config.set("soloPet", value)
                self.push_multi_pets()
                self.apply_main_pet()
            return True
        return False

    def apply_main_pet(self) -> None:
        mid = self.main_pet if self.multi_pets_on else self.solo_pet
        if mid and mid != self.current_id:
            self.switch_to(mid, why="manual", via="mainPet" if self.multi_pets_on else "soloPet")

    def companions_setting_changed(self, key: str) -> None:
        if not self.companions:
            return
        if key == "size":
            for c in self.companions.values():
                c.apply_sizes(anchor="bottom")
        elif key in ("textSize", "textLinked"):
            for c in self.companions.values():
                c.apply_sizes(anchor="feet")
        elif key in ("showName", "showMinis", "minisFrom", "miniSlots", "miniSkip", "agyQuotaMode", "aura", "powerSave", "clickEffects", "noSleep", "quotaStyle", "peakStyle"):
            self.companions_js(self.companion_look_js)
        elif key == "edgeDock" and not self.edge_dock_enabled:
            for c in self.companions.values():
                c.undock()
        elif key == "edgeDockInteract":
            self.companions_js(self.companion_look_js)

    @property
    def companion_look_js(self) -> str:
        return (
            f"setLanguage({_js_quote(lang.current())}); "
            f"setAuraMode({_js_quote(self.aura_mode)}); "
            f"setShowName({str(self.show_name).lower()}); "
            f"setShowMinis({str(self.show_minis).lower()}); "
            f"setMinisFrom({_js_quote(self.minis_from)}); "
            f"setMiniSlots({json.dumps(self.mini_slots, ensure_ascii=False)}); "
            f"setMiniSkip({json.dumps(self.mini_skip, ensure_ascii=False)}); "
            f"setAgyQuotaMode({_js_quote(self.agy_quota_mode)}); "
            f"setPowerSave({str(self.power_save).lower()}); "
            f"setClickEffects({str(self.click_effects).lower()}); "
            f"setNeverSleep({str(self.no_sleep).lower()}); "
            f"setEdgeDockInteract({str(self.edge_dock_interact).lower()}); "
            f"setQuotaAggregate(false); "
            f"setPeakStyle({_js_quote(self.peak_style)}); "
            f"setQuotaStyle({_js_quote(self.quota_style)})"
        )

    def companions_js(self, code: str) -> None:
        for c in list(self.companions.values()) + list(self.leaving_companions):
            c.js(code)

    def sync_companion_windows(self) -> None:
        for c in list(self.companions.values()) + list(self.leaving_companions):
            c.sync_with_main()

    def start_forwarding(self) -> None:
        for k in list(self.stamps.keys()):
            if "@" in k:
                del self.stamps[k]
        self.push_foreground()
        self.push_running(force=True)

    def poll_client_states(self) -> None:
        if not self.companions_forwarding or not self.state_dir.is_dir():
            return
        now = time.time()
        try:
            entries = list(self.state_dir.iterdir())
        except OSError:
            return
        for entry in entries:
            name = entry.name
            if not (name.endswith("-state.json") and "@" in name):
                continue
            key = name[: -len("-state.json")]
            ch, _, client = key.partition("@")
            if ch not in self.character_ids or not client:
                continue
            try:
                stamp = entry.stat().st_mtime
            except OSError:
                continue
            skey = key + "-state"
            if stamp == self.stamps.get(skey):
                continue
            self.stamps[skey] = stamp
            if now - stamp > 600:
                continue
            try:
                text = entry.read_text(encoding="utf-8")
                obj = json.loads(text)
                if not isinstance(obj, dict):
                    continue
            except (OSError, ValueError):
                continue
            self.client_state_seen.add(ch)
            self.client_states[key] = (text, stamp)
            if self.pause_real_events:
                continue
            self.js(f"applyClientState({_js_quote(ch)}, {_js_quote(client)}, {text})")
            for c in self.companions.values():
                if c.key == key:
                    c.apply_state(text, stamp)

    def note_char_state(self, cid: str, text: str, stamp: float) -> None:
        self.char_states[cid] = (text, stamp)
        if not self.companions_forwarding or self.pause_real_events or cid in self.client_state_seen:
            return
        for c in self.companions.values():
            if c.character == cid and c.client is not None:
                c.apply_state(text, stamp)

    def note_sessions(self, cid: str, text: str) -> None:
        self.sessions_text[cid] = text
        if not self.companions_forwarding or self.pause_real_events:
            return
        for c in self.companions.values():
            if c.character == cid:
                c.js(f"setSessions({_js_quote(cid)}, {self.sessions_for(c)})")

    def sessions_for(self, comp: Companion) -> str:
        if comp.client is None:
            return "{}"
        text = self.sessions_text.get(comp.character)
        if not text:
            return "{}"
        try:
            mp = json.loads(text)
            if not isinstance(mp, dict):
                return "{}"
        except ValueError:
            return "{}"
        mine = {
            k: v
            for k, v in mp.items()
            if ((v.get("client") if isinstance(v, dict) else None) or comp.character) == comp.client
        }
        return json.dumps(mine, ensure_ascii=False)

    def quota_js(self, character: str, code: str) -> None:
        self.js(code)
        fn = code.split("(", 1)[0]
        self.quota_seq += 1
        self.quota_code[f"{character}|{fn}"] = (self.quota_seq, code)
        for c in self.companions.values():
            if c.character == character and c.quota:
                c.js(code)

    def quota_codes(self, character: str) -> list[str]:
        items = [v for k, v in self.quota_code.items() if k.startswith(character + "|")]
        items.sort(key=lambda x: x[0])
        return [x[1] for x in items]

    def feed_companion(self, comp: Companion) -> None:
        if self.pause_real_events:
            return
        comp.js(f"setSessions({_js_quote(comp.character)}, {self.sessions_for(comp)})")
        now = time.time()
        if comp.client is not None:
            cs = self.client_states.get(comp.key)
            if cs and now - cs[1] < 600:
                comp.apply_state(cs[0], cs[1])
            elif comp.character not in self.client_state_seen:
                chs = self.char_states.get(comp.character)
                if chs and now - chs[1] < 600:
                    comp.apply_state(chs[0], chs[1])
        if comp.quota:
            for code in self.quota_codes(comp.character):
                comp.js(code)
        else:
            comp.js(f"setQuota({_js_quote(comp.character)}, null)")

    def foreground_info(self, win: ActiveWindow | None = None) -> dict[str, Any]:
        if win is None:
            win = self.wm.active_window()
        if win is None:
            return {"kind": "other"}
        if win.pid == os.getpid():
            return {"kind": "ours"}
        mapped, ident = self._map_window_to_target(win)
        if mapped:
            info: dict[str, Any] = {"kind": "ai", "character": self.host_character(mapped)}
            if any(i in self.CLAUDE_DESKTOP_CLASSES for i in win.identifiers):
                info["client"] = "claude-desktop"
            return info
        if any(i in TERMINAL_CLASSES for i in win.identifiers) or ident in TERMINAL_CLASSES:
            return {"kind": "terminal"}
        return {"kind": "other"}

    def push_foreground(self, win: ActiveWindow | None = None) -> None:
        if not self.ready or not self.companions_forwarding:
            return
        self.js(f"setForeground({json.dumps(self.foreground_info(win), ensure_ascii=False)})")

    def client_of(self, ident: str) -> str | None:
        s = ident.lower()
        if s in self.CLAUDE_DESKTOP_CLASSES:
            return "claude-desktop"
        if s in self.CODEX_CLASSES:
            return "codex"
        if s in self.AGY_CLASSES:
            return "antigravity"
        host = self.host_app(s)
        if host:
            return host
        return self.app_to_character.get(s)

    def running_clients(self) -> set[str]:
        clients: set[str] = set()
        for ident in self.wm.running_classes():
            cl = self.client_of(ident)
            if cl:
                clients.add(cl)
        return clients

    def running_keys(self) -> list[str]:
        clients = self.running_clients()
        return sorted(f"{cid}@{cl}" for cl in clients for cid in self.character_ids)

    def push_agent_presence(self) -> None:
        if not self.ready:
            return
        enabled = self.follow_agent_visibility
        has_running = enabled and bool(self.running_clients())
        self.js(f"setAgentPresence({str(enabled).lower()}, {str(has_running).lower()})")

    def set_agent_standby(self, standby: bool) -> None:
        if self.user_hidden:
            return
        if standby == getattr(self, "agent_standby", False):
            return
        self.agent_standby = standby
        if standby:
            self.close_notebook()
        self.apply_hidden_state()
        self.sync_companion_windows()
        self.apply_layer()
        self.tray.refresh_menu()

    def watch_client_quit(self) -> None:
        if not self.ready:
            return
        now = self.running_clients()
        prev = self._present_clients
        self._present_clients = now
        if prev is None:
            if self.follow_agent_visibility:
                self.push_agent_presence()
            return
        for cl in sorted(prev - now):
            _app_dep("app_log", app_log)(f"程序关掉了：{cl}，还没结束的状态当作结束")
            code = f"clientQuit({_js_quote(cl)})"
            self.js(code)
            self.companions_js(code)
        if self.follow_agent_visibility and (bool(prev) != bool(now) or bool(prev - now)):
            self.push_agent_presence()

    def _timer_watch_client_quit(self) -> bool:
        try:
            self.watch_client_quit()
        except Exception as exc:
            _app_dep("app_log", app_log)(f"定时任务出错（watch_client_quit）：{exc!r}")
        return True

    def _timer_push_running(self) -> bool:
        try:
            self.push_running()
        except Exception as exc:
            _app_dep("app_log", app_log)(f"定时任务出错（push_running）：{exc!r}")
        return True

    def push_running(self, force: bool = False) -> None:
        if not self.ready or not self.companions_forwarding:
            self.sent_running = None
            return
        payload = json.dumps(self.running_keys(), ensure_ascii=False)
        if not force and payload == self.sent_running:
            return
        self.sent_running = payload
        self.js(f"setRunning({payload})")

    def follow_foreground(self, cid: str, why: str, via: str, still: Callable[[], bool] | None = None) -> None:
        if not self.multi_pets_on:
            self.switch_to(cid, why=why, via=via)
            return
        standing = sorted({c.character for c in self.companions.values()})
        inp = {"foregroundId": cid, "current": self.current_id, "mainPet": self.main_pet, "standing": standing}
        arg = json.dumps(inp, ensure_ascii=False)

        def on_res(r: Any) -> None:
            if r == cid and cid != self.current_id and cid in self.character_ids and (still is None or still()):
                self.switch_to(cid, why=why, via=via)

        self.js(f"FollowPolicy.foregroundTarget(Object.assign({arg}, {{ mainClaimed: mainClaimed() }}))", on_res)

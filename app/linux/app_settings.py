"""Secondary windows, settings bridge, and dev console bridge (mirrors App+Settings.swift / App+DevConsole.swift / App+WebWindows.swift)."""

from __future__ import annotations

import json
import subprocess
import time
from typing import Any, Callable

import gi

gi.require_version("Gdk", "3.0")
gi.require_version("Gtk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import Gdk, Gtk, WebKit2

from . import lang, user_plugins
from .app_helpers import _app_dep, _js_quote
from .window import create_webview, eval_js


class AppSettingsMixin:
    """Secondary windows, settings bridge, and dev console bridge (mirrors App+Settings.swift / App+DevConsole.swift / App+WebWindows.swift)."""

    def _fit_height(self, desired: int) -> int:
        wa = self._primary_work_area()
        return min(desired, max(400, int(wa.h) - 60))

    def _open_secondary(
        self,
        title: str,
        wm_class: str,
        width: int,
        height: int,
        html_rel: str,
        handler_name: str,
        on_msg: Callable[[Any], None],
        on_load: Callable[[WebKit2.WebView], None],
        on_close: Callable[[], None],
    ) -> tuple[Gtk.Window, WebKit2.WebView]:
        win = _app_dep("Gtk", Gtk).Window(type=_app_dep("Gtk", Gtk).WindowType.TOPLEVEL)
        win.set_title(lang.t(title))
        win.set_wmclass(wm_class, "CrossPet")
        win.set_default_size(width, height)
        win.set_position(_app_dep("Gtk", Gtk).WindowPosition.CENTER)
        icon = self.src_root / "app" / "icon" / "AppIcon.png"
        if icon.exists():
            try:
                win.set_icon_from_file(str(icon))
            except Exception:
                pass
        wv = create_webview(self.web_context, handler_name, on_msg, transparent=False)

        def _apply_gtk_dark_hint(val: Any) -> None:
            if val is True:
                try:
                    settings = _app_dep("Gtk", Gtk).Settings.get_default()
                    if settings is not None:
                        settings.set_property("gtk-application-prefer-dark-theme", True)
                except Exception:
                    pass

        def _on_load_changed(w: WebKit2.WebView, ev: WebKit2.LoadEvent) -> None:
            if ev != WebKit2.LoadEvent.FINISHED:
                return
            _app_dep("eval_js", eval_js)(w, "window.matchMedia('(prefers-color-scheme: dark)').matches", _apply_gtk_dark_hint)
            on_load(w)

        closed = False

        def _finish_close() -> None:
            nonlocal closed
            if closed:
                return
            closed = True
            on_close()

        wv.connect("load-changed", _on_load_changed)
        win.add(wv)
        win.connect("delete-event", lambda *_a: (_finish_close(), False)[1])
        win.connect("destroy", lambda *_a: _finish_close())
        win.show_all()
        win.present()
        wv.load_uri((self.root / html_rel).as_uri())
        return win, wv

    def open_settings_at(self, tab: str | None) -> None:
        if self.settings_win is not None:
            if tab:
                _app_dep("eval_js", eval_js)(self.settings_web, f"showTab({_js_quote(tab)})")
            self.settings_win.present()
            self.apply_hidden_state()
            self.apply_layer()
            return
        self.pending_settings_tab = tab

        def on_load(wv: WebKit2.WebView) -> None:
            self.push_settings()
            if self.pending_settings_tab:
                t = self.pending_settings_tab
                self.pending_settings_tab = None
                _app_dep("eval_js", eval_js)(wv, f"showTab({_js_quote(t)})")

        def on_close() -> None:
            self.settings_win = None
            self.settings_web = None
            self.apply_hidden_state()
            self.apply_layer()

        self.settings_win, self.settings_web = self._open_secondary(
            "CrossPet 设置",
            "crosspet-settings",
            560,
            self._fit_height(780),
            "web/settings.html",
            "settings",
            self.handle_settings,
            on_load,
            on_close,
        )
        self.apply_hidden_state()
        self.apply_layer()

    def open_character_page(self) -> None:
        self.open_settings_at("character")

    def open_feedback(self) -> None:
        self.open_settings_at("feedback")

    def open_dev_console(self) -> None:
        if self.dev_win is not None:
            self.dev_win.present()
            return

        def on_load(wv: WebKit2.WebView) -> None:
            info = json.dumps({"version": self.version, "feedbackPath": str(self.feedback_file)}, ensure_ascii=False)
            _app_dep("eval_js", eval_js)(wv, f"setAppInfo({info}); boot({self.manifest_json})")

        def on_close() -> None:
            self.pause_real_events = False
            self.js("devRelease()")
            self.dev_win = None
            self.dev_web = None

        self.dev_win, self.dev_web = self._open_secondary(
            "CrossPet 开发者控制台",
            "crosspet-devconsole",
            1060,
            760,
            "web/devconsole.html",
            "dev",
            self.handle_dev,
            on_load,
            on_close,
        )

    def _show_dialog(self, title: str, message: str, is_warning: bool = False) -> None:
        dlg = _app_dep("Gtk", Gtk).MessageDialog(
            transient_for=self.settings_win,
            flags=0,
            message_type=_app_dep("Gtk", Gtk).MessageType.WARNING if is_warning else _app_dep("Gtk", Gtk).MessageType.INFO,
            buttons=_app_dep("Gtk", Gtk).ButtonsType.OK,
            text=lang.t(title),
        )
        if message:
            dlg.format_secondary_text(lang.t(message))
        dlg.run()
        dlg.destroy()

    @staticmethod
    def _open_external(target: str) -> None:
        try:
            subprocess.Popen(["xdg-open", target], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except Exception:
            pass

    def settings_state(self) -> dict[str, Any]:
        names = self.config.get_dict("names")
        skins_cfg = self.config.get_dict("skins")
        is_x11 = self.wm.name == "x11"
        hotkeys = (
            [{"id": "off", "label": "不用快捷键"}, {"id": "p", "label": "Ctrl+Alt+P"}, {"id": "h", "label": "Ctrl+Alt+H"}]
            if is_x11
            else [{"id": "wayland", "label": "由窗口管理器绑定（crosspet --toggle）"}]
        )
        hotkey_note = (
            None
            if is_x11
            else f"Wayland（{self.wm.name}）请在窗口管理器配置中绑定 crosspet --toggle（如 Hyprland：bind = CTRL ALT, P, exec, crosspet --toggle）"
        )
        if self.wm.name == "kwin":
            hotkey_note = "在 KDE 系统设置 → 快捷键中添加 CrossPet，为「显示或隐藏桌宠」绑定按键，也可直接绑定命令 crosspet --toggle。"
        try:
            plugins_obj = json.loads(self.plugin_status)
        except ValueError:
            plugins_obj = []

        chars_list = []
        for cid in self.character_ids:
            c: dict[str, Any] = {
                "id": cid,
                "name": self.display_names.get(cid, cid),
                "defaultName": self.default_names.get(cid, cid),
                "custom": names.get(cid, ""),
                "images": self.card_images(cid),
            }
            if cid in self.accents:
                c["accent"] = self.accents[cid]
            skins = self.skin_choices.get(cid) or []
            if skins:
                c["skins"] = [{"id": "", "name": self.base_outfit.get(cid) or "原版", "images": self.card_images(cid)}] + [
                    {"id": sid, "name": sname, "images": self.card_images(sid)} for sid, sname in skins
                ]
                c["skin"] = skins_cfg.get(cid, "")
            chars_list.append(c)

        state: dict[str, Any] = {
            "version": self.version,
            "appVersion": self.version,
            "whatsNewSeen": self.config.get_str("whatsNewSeen", self.version),
            "platform": "linux",
            "size": self.pet_scale,
            "textSize": self.text_scale,
            "textLinked": self.text_linked,
            "showName": self.show_name,
            "showMinis": self.show_minis,
            "minisFrom": self.minis_from,
            "miniSlots": self.mini_slots,
            "miniSkip": self.mini_skip,
            "eggs": self.eggs_enabled,
            "hideFullscreen": self.hide_in_fullscreen,
            "aura": self.aura_mode,
            "followApps": self.follow_apps,
            "followEvents": self.follow_events,
            "followAgentVisibility": self.follow_agent_visibility,
            "hermesFallback": self.hermes_fallback,
            "appClick": self.app_click_mode,
            "gptQuota": self.config.get_bool("gptQuota", False),
            "agyQuota": self.config.get_bool("agyQuota", False),
            "agyQuotaMode": self.agy_quota_mode,
            "gptQuotaNote": self.codex_note,
            "login": self.is_login_autostart(),
            "edgeDock": self.edge_dock_enabled,
            "edgeDockInteract": self.edge_dock_interact,
            "dsQuota": self.ds_quota_enabled,
            "quotaAggregate": self.quota_aggregate,
            "codexResets": self.codex_resets,
            "geminiResets": self.gemini_resets,
            "randomOutfit": self.random_outfit,
            "peakStyle": self.peak_style,
            "quotaStyle": self.quota_style,
            "peakSkins": self.peak_skins,
            "language": lang.choice(),
            "lang": lang.current(),
            "powerSave": self.power_save,
            "clickEffects": self.click_effects,
            "noSleep": self.no_sleep,
            "taskSound": self.config.get_bool("taskSound", False),
            "askSound": self.config.get_bool("askSound", False),
            "cardSounds": self.config.get_bool("cardSounds", True),
            "sitRemind": self.config.get_bool("sitRemind", False),
            "sitEvery": self.break_every("sitEvery", 45),
            "waterRemind": self.config.get_bool("waterRemind", False),
            "waterEvery": self.break_every("waterEvery", 60),
            "hideHotkey": self.hide_hotkey if is_x11 else "wayland",
            "hotkeyFailed": self.hotkey_failed,
            "hotkeys": hotkeys,
            "aiAutostart": self.ai_autostart,
            "multiPets": self.multi_pets_on,
            "petsRest": self.pets_rest,
            "appTargets": self.app_targets,
            "mainPet": self.main_pet,
            "soloPet": self.solo_pet,
            "friendship": self.friendship_rows,
            "character": self.current_id or (self.character_ids[0] if self.character_ids else ""),
            "characters": chars_list,
            "updating": self.updating,
            "plugins": plugins_obj,
        }
        if hotkey_note:
            state["hotkeyNote"] = hotkey_note
        if self.latest_release is not None:
            state["update"] = self.latest_release[0]
            state["updateManual"] = True
            state["updateNote"] = "在发布页下载新版，或从源码目录运行 ./update.sh 更新，设置、角色和 AI 接入都保留。"
        if self.integrated is not None and self.integrate_script is not None:
            seen = self.last_seen
            now = time.time()
            state["integrations"] = [
                {
                    "id": tid,
                    "label": label,
                    "note": note,
                    "installed": tid in self.integrated,
                    "lastSeen": (now - seen[self.SEEN_KEYS[tid]]) if self.SEEN_KEYS.get(tid) in seen else None,
                }
                for tid, label, note in self.INTEGRATION_TARGETS
            ]
        return state

    def push_settings(self) -> None:
        if self.settings_web is None:
            return

        def on_char_id(val: Any) -> None:
            if self.current_id is None and isinstance(val, str) and val in self.character_ids:
                self.current_id = val
            text = json.dumps(self.settings_state(), ensure_ascii=False)
            if self.settings_web is not None:
                _app_dep("eval_js", eval_js)(self.settings_web, f"setState({text})")

        self.js("charId", on_char_id)

    def handle_settings(self, msg: Any) -> None:
        if not isinstance(msg, dict) or not isinstance(msg.get("cmd"), str):
            return
        cmd = msg["cmd"]
        if cmd == "userPlugins":
            user_plugins.handle_settings(self, msg)
            return
        if cmd == "set":
            key = msg.get("key")
            if not isinstance(key, str):
                return
            val = msg.get("value")
            if self.set_companion_setting(key, val):
                self.push_settings()
                return
            if key == "size" and isinstance(val, (int, float)):
                v = min(1.6, max(0.6, round(float(val) * 100.0) / 100.0))
                self.config.set("size", v)
                self.apply_sizes(animate_to=v)
            elif key == "textSize" and isinstance(val, (int, float)):
                v = min(1.6, max(0.6, round(float(val) * 100.0) / 100.0))
                self.config.set("textSize", v)
                self.config.set("textLinked", False)
                self.apply_sizes()
            elif key == "textLinked":
                self.config.set("textLinked", bool(val))
                self.apply_sizes()
            elif key == "showName":
                on = bool(val)
                self.config.set("showName", on)
                self.js(f"setShowName({str(on).lower()})")
            elif key in ("cardSounds", "taskSound", "askSound"):
                on = bool(val)
                self.config.set(key, on)
                if not on:
                    self._get_sounds().stop(key)
            elif key == "showMinis":
                on = bool(val)
                self.config.set("showMinis", on)
                self.js(f"setShowMinis({str(on).lower()})")
            elif key == "agyQuotaMode" and val in ("week", "cg"):
                self.config.set("agyQuotaMode", val)
                self.js(f"setAgyQuotaMode({_js_quote(val)})")
            elif key == "minisFrom" and val in ("own", "all"):
                self.config.set("minisFrom", val)
                self.js(f"setMinisFrom({_js_quote(val)})")
            elif key == "aura" and val in ("auto", "on", "off"):
                self.config.set("auraMode", val)
                self.js(f"setAuraMode({_js_quote(val)})")
            elif key == "followApps":
                self.config.set("followApps", bool(val))
            elif key == "followEvents":
                self.config.set("followEvents", bool(val))
            elif key == "followAgentVisibility":
                on = bool(val)
                self.config.set("followAgentVisibility", on)
                if not on:
                    self.set_agent_standby(False)
                self.push_agent_presence()
            elif key == "hermesFallback" and isinstance(val, str) and (val == "" or val in self.character_ids):
                self._save_json_file(self.hermes_file, {"character": val})
            elif key == "appClick" and isinstance(val, str) and val in ("off", "double", "single"):
                self.config.set("appClick", val)
            elif key == "hideFullscreen":
                self.config.set("hideFullscreen", bool(val))
                self.check_fullscreen()
            elif key == "eggs":
                on = bool(val)
                self.config.set("eggs", on)
                self.js(f"setEggsEnabled({str(on).lower()})")
            elif key == "gptQuota":
                if bool(val) != self.config.get_bool("gptQuota", False):
                    on = not self.config.get_bool("gptQuota", False)
                    self.config.set("gptQuota", on)
                    if on:
                        self.refresh_codex_quota("now")
                    else:
                        self.quota_js("gpt", "setCodexQuota(null)")
            elif key == "agyQuota":
                if bool(val) != self.config.get_bool("agyQuota", False):
                    on = not self.config.get_bool("agyQuota", False)
                    self.config.set("agyQuota", on)
                    if on:
                        self.refresh_antigravity_quota("now")
                    else:
                        self.agy_last = None
                        self._save_agy_last()
                        self.agy_source = None
                        self.agy_live = False
                        self.agy_pending_force = False
                        self.quota_js("gemini", "setQuota('gemini', null)")
            elif key == "hideHotkey" and isinstance(val, str) and val in ("off", "p", "h"):
                self.config.set("hideHotkey", val)
                self._register_hotkey()
            elif key == "language" and val in ("auto", "zh-Hans", "zh-Hant", "en", "ja"):
                self.config.set("language", val)
                lang.setup(self.root / "web", val)
                self.js(f"setLanguage({_js_quote(lang.current())})")
                self.companions_js(f"setLanguage({_js_quote(lang.current())})")
                if self.settings_win is not None:
                    self.settings_win.set_title(lang.t("CrossPet 设置"))
                if self.dev_win is not None:
                    self.dev_win.set_title(lang.t("CrossPet 开发者控制台"))
                if getattr(self, "cards_win", None) is not None:
                    self.cards_win.set_title(self._cards_window_title())
                if getattr(self, "cards_web", None) is not None:
                    _app_dep("eval_js", eval_js)(self.cards_web, f"setLanguage({_js_quote(lang.current())})")
                self.tray.refresh_menu()
            elif key == "powerSave":
                on = bool(val)
                self.config.set("powerSave", on)
                self.js(f"setPowerSave({str(on).lower()})")
            elif key == "clickEffects":
                on = bool(val)
                self.config.set(key, on)
                self.js(f"setClickEffects({str(on).lower()})")
            elif key == "noSleep":
                on = bool(val)
                self.config.set("noSleep", on)
                self.js(f"setNeverSleep({str(on).lower()})")
            elif key in ("sitRemind", "waterRemind"):
                self.config.set(key, bool(val))
                self.js(self.break_reminders_js)
            elif key in ("sitEvery", "waterEvery") and isinstance(val, (int, float)) and int(val) in self.BREAK_CHOICES:
                self.config.set(key, int(val))
                self.js(self.break_reminders_js)
            elif key == "quotaAggregate":
                on = bool(val)
                self.config.set("quotaAggregate", on)
                self.js(f"setQuotaAggregate({str(on).lower()})")
            elif key == "whatsNewSeen" and isinstance(val, str):
                self.config.set("whatsNewSeen", val)
            elif key == "codexResets":
                on = bool(val)
                self.config.set("codexResets", on)
                self.js(f"setCodexResets({str(on).lower()})")
            elif key == "geminiResets":
                on = bool(val)
                self.config.set("geminiResets", on)
                self.js(f"setGeminiResets({str(on).lower()})")
            elif key == "randomOutfit":
                on = bool(val)
                self.config.set("randomOutfit", on)
                self.js(f"setRandomOutfit({str(on).lower()})")
            elif key == "miniSkip":
                self.config.set("miniSkip", self.clean_mini_skip(val))
                self.js(f"setMiniSkip({json.dumps(self.mini_skip, ensure_ascii=False)})")
            elif key == "miniSlots":
                self.config.set("miniSlots", self.clean_mini_slots(val))
                self.js(f"setMiniSlots({json.dumps(self.mini_slots, ensure_ascii=False)})")
            elif key == "peakSkins":
                self.config.set("peakSkins", self.clean_peak_skins(val))
                self.js(f"setPeakSkins({self.peak_skins_json})")
            elif key == "quotaStyle" and val in ("text", "bars"):
                self.config.set("quotaStyle", val)
                self.js(f"setQuotaStyle({_js_quote(val)})")
            elif key == "peakStyle" and val in ("bar", "text", "off"):
                self.config.set("peakStyle", val)
                self.js(f"setPeakStyle({_js_quote(val)})")
            elif key == "dsQuota":
                on = bool(val)
                self.config.set("dsQuota", on)
                self.stamps.pop("deepseek-quota", None)
                if not on:
                    self.quota_js("deepseek", "setQuota('deepseek', null)")
            elif key == "edgeDock":
                on = bool(val)
                self.config.set("edgeDock", on)
                if not on:
                    self.undock()
            elif key == "edgeDockInteract":
                on = bool(val)
                self.config.set("edgeDockInteract", on)
                self.js(f"setEdgeDockInteract({str(on).lower()})")
            elif key == "aiAutostart":
                self.set_ai_autostart(bool(val))
            elif key == "login":
                if bool(val) != self.is_login_autostart():
                    self.toggle_login()
            elif key == "character" and isinstance(val, str) and val in self.character_ids:
                self.switch_to(val, why="manual", via="settings")
            self.companions_setting_changed(key)
            self.push_settings()
        elif cmd == "integrate":
            target, action = msg.get("target"), msg.get("action")
            if isinstance(target, str) and isinstance(action, str):
                self.integrate(action, target)
        elif cmd == "skin":
            cid, skin = msg.get("id"), msg.get("skin")
            if isinstance(cid, str) and cid in self.character_ids and isinstance(skin, str):
                self.wear(cid, skin)
                self.switch_to(cid, why="skin", via=skin)
                self.push_settings()
        elif cmd == "listApps":
            self.send_installed_apps()
        elif cmd == "pickApp":
            if isinstance(msg.get("character"), str):
                self.pick_app(msg["character"])
        elif cmd == "appTarget":
            if isinstance(msg.get("character"), str):
                self.set_app_target(msg["character"], msg.get("app"))
                self.push_settings()
        elif cmd == "rename":
            cid = msg.get("id")
            if isinstance(cid, str) and cid in self.character_ids:
                names = self.config.get_dict("names")
                val = str(msg.get("name") or "").strip()
                if not val:
                    names.pop(cid, None)
                else:
                    names[cid] = val
                self.config.set("names", names)
                self.load_characters()
                new_name = self.display_names.get(cid, cid)
                self.js(f"setName({_js_quote(cid)}, {_js_quote(new_name)})")
                self.companions_js(f"setName({_js_quote(cid)}, {_js_quote(new_name)})")
                self.push_settings()
        elif cmd == "importSave":   # 对比完点了「换成这份」
            if isinstance(msg.get("save"), dict):
                self.import_save(msg["save"])
            self.push_settings()
        elif cmd == "feedback":
            self.handle_feedback(msg.get("msg"))
        elif cmd == "action":
            name = msg.get("name")
            if name == "update":
                self.open_release()
            elif name == "previewCardSound":
                cue = msg.get("cue") if isinstance(msg.get("cue"), str) else "ssr"
                self._get_sounds().card(cue, self.root, preview=True)
            elif name in ("previewTaskSound", "previewAskSound"):
                self.play_task_sound(name == "previewAskSound", preview=True)
            elif name == "checkUpdate":
                self.check_for_update(manual=True)
            elif name == "openCharacters":
                self._open_external(str(self.characters_dir))
            elif name == "openCodexResets":
                self._open_external("https://codex-resets.com")
            elif name == "openGeminiResets":
                self._open_external("https://gemini-resets.com")
            elif name == "openData":
                self._open_external(str(self.root))
            elif name == "exportSave":
                self.export_save()
            elif name == "importSave":
                self.pick_save()
            elif name == "openBackups":
                self.open_backups()
            elif name == "openReleases":
                self._open_external(f"https://github.com/{self.REPO_SLUG}/releases")
            elif name == "devConsole":
                self.open_dev_console()
            self.push_settings()
        else:
            if self.integrated is None:
                self.refresh_integrated()
            self.push_settings()

    def handle_dev(self, msg: Any) -> None:
        if not isinstance(msg, dict) or not isinstance(msg.get("cmd"), str):
            return
        cmd = msg["cmd"]
        if cmd == "pet":
            if isinstance(msg.get("code"), str):
                self.js(msg["code"])
        elif cmd == "status":
            self.js("JSON.stringify(devStatus())", lambda r: self.dev_js(f"onPetStatus({r})") if isinstance(r, str) else None)
        elif cmd == "pause":
            self.pause_real_events = bool(msg.get("on", False))
        elif cmd == "save":
            text = str(msg.get("text") or "")
            try:
                self.feedback_file.write_text(text, encoding="utf-8")
            except OSError:
                pass
            try:
                cb = _app_dep("Gtk", Gtk).Clipboard.get(Gdk.SELECTION_CLIPBOARD)
                cb.set_text(text, -1)
            except Exception:
                pass
            self.dev_js(f"onSaved({_js_quote(str(self.feedback_file))})")
        elif cmd == "reveal":
            self._open_external(str(self.root))
        elif cmd == "reload":
            self.surface.reload()

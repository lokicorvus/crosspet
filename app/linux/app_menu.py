"""Tray and context menu actions, drag/click callbacks, and visibility toggles (mirrors App+Menu.swift / App+StatusItem.swift / Pet.Menu.cs)."""

from __future__ import annotations

import gi

gi.require_version("Gdk", "3.0")
gi.require_version("Gtk", "3.0")
from gi.repository import Gdk, Gtk

from . import lang
from .app_helpers import _app_dep
from .desktop_apps import ClickCounter
from .paths import app_log
from .placement import gather_spot_keys


class AppMenuMixin:
    """Tray and context menu actions, drag/click callbacks, and visibility toggles (mirrors App+Menu.swift / App+StatusItem.swift / Pet.Menu.cs)."""

    def _on_pet_click(self, cx: float, cy: float) -> None:
        counter = getattr(self, "_click_counter", None)
        if counter is None:
            counter = ClickCounter()
            self._click_counter = counter
        count = counter.record(cx, cy)
        self.pet_clicked(count, cx, cy, self.js, counter)

    def _on_pet_drag_start(self) -> None:
        self.close_notebook()
        self.undock()

    def _on_pet_drag_end(self, shook: bool) -> None:
        if not shook:
            self.check_dock()
        if self.dock is None:
            self.surface.clamp_horizontal_to_monitor()
        self.config.set("origin", [self.surface.rect.x, self.surface.rect.y])

    def _on_pet_menu(self, ev: Gdk.EventButton, shift: bool) -> None:
        menu = self.build_menu(show_dev=shift)
        menu.show_all()
        menu.popup_at_pointer(ev)

    def build_menu(self, show_dev: bool = False) -> Gtk.Menu:
        menu = _app_dep("Gtk", Gtk).Menu()
        if self.latest_release is not None:
            tag, _url = self.latest_release
            it = _app_dep("Gtk", Gtk).MenuItem(label=f"⬆️ 有新版本 {tag}，点这里下载")
            it.connect("activate", lambda _i: self.open_release())
            menu.append(it)
            menu.append(_app_dep("Gtk", Gtk).SeparatorMenuItem())

        for label, cb in (
            ("摸摸头", lambda _i: self.js("handleClick('pat')")),
            ("戳一下", lambda _i: self.js("handleClick('poke')")),
            ("我们的小本子", self.open_own_notebook),
            ("卡册 ●" if getattr(self, "cards_badge", False) else "卡册", self.open_cards),
        ):
            it = _app_dep("Gtk", Gtk).MenuItem(label=label)
            it.connect("activate", cb)
            menu.append(it)
        if getattr(self, "ready", False):
            self.refresh_cards_badge()

        egg_item = _app_dep("Gtk", Gtk).MenuItem(label="召唤彩蛋")
        if self.egg_allowed:
            egg_item.connect("activate", lambda _i: self.js("playEgg(true)"))
        else:
            egg_item.set_sensitive(False)
        menu.append(egg_item)

        gather_item = _app_dep("Gtk", Gtk).MenuItem(label=getattr(self, "gather_label", "") or "集合！")
        gather_item.connect("activate", self.gather_companions)
        menu.append(gather_item)

        if self.page_gathering:
            dismiss_item = _app_dep("Gtk", Gtk).MenuItem(label="解散")
            dismiss_item.connect("activate", self.dismiss_companions)
            menu.append(dismiss_item)

        others = [cid for cid in self.character_ids if cid != self.current_id]
        if others:
            standing = {c.character for c in self.companions.values()}
            call_item = _app_dep("Gtk", Gtk).MenuItem(label="叫她出来")
            sub = _app_dep("Gtk", Gtk).Menu()
            for cid in others:
                it = _app_dep("Gtk", Gtk).CheckMenuItem(label=self.display_names.get(cid, cid))
                if cid in standing:
                    it.set_active(True)
                    it.set_sensitive(False)
                else:
                    it.connect("activate", lambda _i, c=cid: self.call_companion(c))
                sub.append(it)
            call_item.set_submenu(sub)
            menu.append(call_item)

        if (self.codex_resets and self.current_id == "gpt") or (self.gemini_resets and self.current_id == "gemini"):
            rst = _app_dep("Gtk", Gtk).MenuItem(label="会重置吗？")
            rst.connect("activate", lambda _i: self.js("askReset()"))
            menu.append(rst)

        if len(self.character_ids) > 1:
            menu.append(_app_dep("Gtk", Gtk).SeparatorMenuItem())
            sw_item = _app_dep("Gtk", Gtk).MenuItem(label="换角色")
            sub = _app_dep("Gtk", Gtk).Menu()
            worn = self.config.get_dict("skins")
            for cid in self.character_ids:
                cname = self.display_names.get(cid, cid)
                skins = self.skin_choices.get(cid) or []
                if skins:
                    is_current = cid == self.current_id
                    char_item = _app_dep("Gtk", Gtk).CheckMenuItem(label=cname)
                    char_item.set_active(is_current)

                    def _keep_checked(item: Any, expected: bool = is_current) -> None:
                        if hasattr(item, "get_active") and item.get_active() != expected:
                            item.set_active(expected)

                    char_item.connect("activate", _keep_checked)
                    outfit_sub = _app_dep("Gtk", Gtk).Menu()
                    outfits = [("", self.base_outfit.get(cid) or "原版")] + skins
                    for sid, title in outfits:
                        it = _app_dep("Gtk", Gtk).CheckMenuItem(label=title)
                        it.set_active(cid == self.current_id and worn.get(cid, "") == sid)
                        it.connect("activate", lambda _i, c=cid, s=sid: self._menu_switch_character(c, s))
                        outfit_sub.append(it)
                    char_item.set_submenu(outfit_sub)
                    sub.append(char_item)
                else:
                    it = _app_dep("Gtk", Gtk).CheckMenuItem(label=cname)
                    it.set_active(cid == self.current_id)
                    it.connect("activate", lambda _i, c=cid: self._menu_switch_character(c, ""))
                    sub.append(it)
            sub.append(_app_dep("Gtk", Gtk).SeparatorMenuItem())
            cards_item = _app_dep("Gtk", Gtk).MenuItem(label="看图选…")
            cards_item.connect("activate", lambda _i: self.open_character_page())
            sub.append(cards_item)
            sw_item.set_submenu(sub)
            menu.append(sw_item)

        menu.append(_app_dep("Gtk", Gtk).SeparatorMenuItem())
        layer_item = _app_dep("Gtk", Gtk).MenuItem(label="显示层级")
        layer_sub = _app_dep("Gtk", Gtk).Menu()
        for mode, title in (
            ("always", "始终在最上层"),
            ("ai", "跟着 AI（用 AI 时才浮在最上层）"),
            ("normal", "普通窗口（不置顶）"),
        ):
            it = _app_dep("Gtk", Gtk).CheckMenuItem(label=title)
            it.set_active(self.layer_mode == mode)
            it.connect("activate", lambda _i, m=mode: self._set_layer_mode(m))
            layer_sub.append(it)
        layer_item.set_submenu(layer_sub)
        menu.append(layer_item)
        if getattr(self, "plugin_panels", None):
            self.plugin_panels.append_menu(menu, _app_dep("Gtk", Gtk))

        for label, cb in (
            ("设置…", lambda _i: self.open_settings_at(None)),
            ("反馈问题…", lambda _i: self.open_feedback()),
        ):
            it = _app_dep("Gtk", Gtk).MenuItem(label=label)
            it.connect("activate", cb)
            menu.append(it)

        if show_dev:
            dev_item = _app_dep("Gtk", Gtk).MenuItem(label="开发者控制台…")
            dev_item.connect("activate", lambda _i: self.open_dev_console())
            menu.append(dev_item)
            cards_test_item = _app_dep("Gtk", Gtk).MenuItem(label="卡册（测试模式）")
            cards_test_item.connect("activate", self.open_cards_test)
            menu.append(cards_test_item)

        reset_item = _app_dep("Gtk", Gtk).MenuItem(label="回到右下角")
        reset_item.connect("activate", lambda _i: self.reset_position())
        menu.append(reset_item)

        hidden_now = self.concealed
        hide_title = "取消隐藏" if hidden_now else "暂时隐藏"
        hide_label = (
            f"{hide_title}（Ctrl+Alt+{self.hide_hotkey.upper()}）"
            if self.wm.name == "x11" and self.hide_hotkey != "off"
            else hide_title
        )
        hide_item = _app_dep("Gtk", Gtk).MenuItem(label=hide_label)
        hide_item.connect("activate", lambda _i, h=hidden_now: self.set_user_hidden(not h))
        menu.append(hide_item)

        menu.append(_app_dep("Gtk", Gtk).SeparatorMenuItem())
        quit_item = _app_dep("Gtk", Gtk).MenuItem(label="退出 CrossPet")
        quit_item.connect("activate", self.quit)
        menu.append(quit_item)
        return lang.menu(menu)

    def _menu_switch_character(self, cid: str, skin: str) -> None:
        if self.skin_choices.get(cid):
            self.wear(cid, skin)
            self.switch_to(cid, why="skin", via=skin)
        else:
            self.switch_to(cid, why="manual", via="menu")
        self.push_settings()

    def _set_layer_mode(self, mode: str) -> None:
        self.config.set("layer", mode)
        _app_dep("app_log", app_log)(f"显示层级改成 {mode}")
        self.apply_layer()
        self.tray.refresh_menu()

    def reset_position(self) -> None:
        self.undock()
        wa = self._primary_work_area()
        nx = wa.max_x - self.surface.rect.w - 40.0
        ny = wa.max_y - self.surface.rect.h - 100.0
        self.surface.set_geometry(nx, ny, self.surface.rect.w, self.surface.rect.h)
        self.config.remove("origin")
        for key in gather_spot_keys(self.config.keys()):
            self.config.remove(key)

    def bring_to_front(self) -> None:
        mons = self.wm.monitors()
        r = self.surface.rect.inset(40, 40)
        if mons and not any(m.work_area.intersects(r) for m in mons):
            self.reset_position()
        self.set_user_hidden(False)
        self.fullscreen_override = True
        self.hidden_for_fullscreen = False
        self.apply_hidden_state()
        self.apply_layer()
        self.js("handleClick('pat')")

    def toggle_hidden(self) -> None:
        self.set_user_hidden(not self.concealed)

    def set_user_hidden(self, hidden: bool) -> None:
        standby = getattr(self, "agent_standby", False)
        if hidden == self.user_hidden and (hidden or (not self.hidden_for_fullscreen and not standby)):
            return
        self.user_hidden = hidden
        self.agent_standby = False
        if hidden:
            self.close_notebook()
        else:
            self.fullscreen_override = True
            self.hidden_for_fullscreen = False
        self.apply_hidden_state()
        self.sync_companion_windows()
        self.apply_layer()
        self.tray.refresh_menu()

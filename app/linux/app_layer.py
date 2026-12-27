"""Layer mode, fullscreen hiding, and click-through yielding (mirrors App+Layer.swift / App+ClickThrough.swift / Pet.Layer.cs / Pet.Mouse.cs)."""

from __future__ import annotations

import time
from typing import Any

import gi

gi.require_version("Gdk", "3.0")
gi.require_version("Gtk", "3.0")
from gi.repository import Gdk, Gtk

from .app_helpers import _app_dep
from .paths import app_log


class AppLayerMixin:
    """Layer mode, fullscreen hiding, and click-through yielding (mirrors App+Layer.swift / App+ClickThrough.swift / Pet.Layer.cs / Pet.Mouse.cs)."""

    @property
    def front_is_ai(self) -> bool:
        win = self.wm.active_window()
        mapped, _ = self._map_window_to_target(win)
        return mapped is not None

    @property
    def ai_active(self) -> bool:
        if self.front_is_ai:
            return True
        now = time.time()
        for pose, at in self.last_pose.values():
            age = now - at
            if pose == "asking" and age < 600:
                return True
            if pose in ("happy", "proud") and age < 8:
                return True
        return False

    @staticmethod
    def _is_previewing_settings(obj: Any) -> bool:
        settings = getattr(obj, "settings_win", None)
        return settings is not None and bool(settings.get_mapped())

    @staticmethod
    def _is_playing_cards(obj: Any) -> bool:
        cards = getattr(obj, "cards_win", None)
        if cards is None or not cards.get_mapped():
            return False
        is_active = getattr(cards, "is_active", None)
        return bool(is_active()) if callable(is_active) else True

    @property
    def previewing_settings(self) -> bool:
        return self._is_previewing_settings(self)

    @property
    def playing_cards(self) -> bool:
        return self._is_playing_cards(self)

    @property
    def using_own_window(self) -> bool:
        return self._is_previewing_settings(self) or self._is_playing_cards(self)

    def effective_layer(self) -> str:
        if AppLayerMixin._is_previewing_settings(self) or AppLayerMixin._is_playing_cards(self):
            return "overlay"
        if self.layer_mode == "normal":
            return "bottom"
        if self.layer_mode == "ai":
            return "overlay" if self.ai_active else "bottom"
        return "overlay"

    def apply_layer(self) -> None:
        try:
            if self.user_hidden:
                return
            if time.monotonic() - self.fullscreen_checked_at >= 0.25:
                self.check_fullscreen()
            if self.hidden_for_fullscreen:
                return
            if getattr(self, "agent_standby", False) and not (
                AppLayerMixin._is_previewing_settings(self) or AppLayerMixin._is_playing_cards(self)
            ):
                return
            target = self.effective_layer()
            if self.surface.layer_mode != target:
                self.surface.set_layer(target)
        finally:
            self.sync_companion_windows()

    def check_fullscreen(self) -> None:
        self.fullscreen_checked_at = time.monotonic()
        if self.user_hidden:
            return
        mon = self.surface.current_monitor()
        mon_name = mon.name if mon else None
        full = bool(
            self.hide_in_fullscreen
            and not self.fullscreen_override
            and not self.front_is_ai
            and self.wm.is_fullscreen_on(mon_name)
        )
        if full == self.hidden_for_fullscreen:
            return
        self.hidden_for_fullscreen = full
        _app_dep("app_log", app_log)("全屏中，先藏起来" if full else "退出全屏，出来了")
        self.apply_hidden_state()
        self.sync_companion_windows()
        self.tray.refresh_menu()

    @property
    def concealed(self) -> bool:
        using_own = AppLayerMixin._is_previewing_settings(self) or AppLayerMixin._is_playing_cards(self)
        waiting = getattr(self, "agent_standby", False) and not using_own
        return self.user_hidden or self.hidden_for_fullscreen or waiting

    def apply_hidden_state(self) -> None:
        hidden = self.concealed
        self.surface.set_hidden(hidden)
        self.update_page_hidden()

    def update_page_hidden(self) -> None:
        if not self.ready:
            return
        hidden = self.screens_asleep or self.concealed
        self.js(f"setPageHidden({str(hidden).lower()})")
        for c in list(self.companions.values()):
            c.update_page_hidden()
        away = self.screens_asleep or self.user_hidden or getattr(self, "agent_standby", False)
        if self.was_away and not away:
            self.refresh_codex_quota("tick")
            self.refresh_antigravity_quota("wake")
        self.was_away = away

    def _on_modifier_event(self, _w: Gtk.Widget, ev: Gdk.EventKey) -> bool:
        self._update_yield_key_from_state(ev.state)
        return False

    def _on_pet_motion_modifiers(self, _w: Gtk.Widget, ev: Gdk.EventMotion) -> bool:
        self._update_yield_key_from_state(ev.state)
        return False

    def _update_yield_key_from_state(self, state: Gdk.ModifierType) -> None:
        ctrl = bool(state & Gdk.ModifierType.CONTROL_MASK)
        alt = bool(state & Gdk.ModifierType.MOD1_MASK)
        shift = bool(state & Gdk.ModifierType.SHIFT_MASK)
        sup = bool(state & Gdk.ModifierType.SUPER_MASK)
        self._yield_key_held = (ctrl or alt) and not (shift or sup)

    def _timer_click_through(self) -> bool:
        if not self.ready:
            return True
        try:
            cursor = self.wm.cursor_pos()
            if cursor is None and not self.concealed:
                # Layer Shell 不抢键盘焦点。鼠标静止时也要能感知 Ctrl / Alt。
                keymap = Gdk.Keymap.get_for_display(self.surface.win.get_display())
                if keymap:
                    self._update_yield_key_from_state(keymap.get_modifier_state())
            elif self.wm.name == "x11":
                try:
                    gdk_win = self.surface.win.get_window()
                    display = Gdk.Display.get_default()
                    seat = display.get_default_seat() if display else None
                    ptr = seat.get_pointer() if seat else None
                    if gdk_win and ptr:
                        _, _, _, mod = ptr.get_state(gdk_win)
                        self._update_yield_key_from_state(mod)
                except Exception:
                    pass

            self._update_main_click_through(cursor, self._yield_key_held)
            for c in list(self.companions.values()):
                c.update_click_through(cursor, self._yield_key_held)
        except Exception as exc:
            _app_dep("app_log", app_log)(f"定时任务出错（click_through）：{exc!r}")
        return True

    def _update_main_click_through(self, cursor: tuple[float, float] | None, yield_key: bool) -> None:
        if self.concealed:
            self._set_yield(False)
            return
        if self.surface.is_dragging:
            return

        now = time.monotonic()
        interval = 0.08 if self.dock is not None else 0.25
        if now - self.hit_rects_at > interval:
            self.hit_rects_at = now

            def on_rects(val: Any) -> None:
                self.hit_rects = self.surface.update_hit_rects(val)

            self.surface.js("hitRects(true)", on_rects)

        over, yielding = self.surface.hover_and_yield(cursor, yield_key)
        self._set_yield(yielding)
        self.update_dock_hover(over and bool(self.hit_rects))

    def _set_yield(self, on: bool) -> None:
        if on == self.yielding:
            return
        self.yielding = on
        self.surface.set_yielding(on)
        self.js(f"setYield({str(on).lower()})")

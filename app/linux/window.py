"""Transparent overlay window (Wayland gtk-layer-shell & X11 fallback) and WebKit2GTK helpers."""

from __future__ import annotations

import json
import math
import time
from pathlib import Path
from typing import Any, Callable

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
gi.require_version("WebKit2", "4.1")
gi.require_version("GtkLayerShell", "0.1")

import cairo
from gi.repository import Gdk, GLib, Gtk, GtkLayerShell, WebKit2

from .paths import app_log
from .placement import Rect, yield_next
from .wm import MonitorRect, WMBackend


def create_shared_web_context(root: Path) -> WebKit2.WebContext:
    """Create a shared WebContext so main pet, companions, and notebook share localStorage."""
    data_dir = root / "webkit-data"
    cache_dir = root / "webkit-cache"
    data_dir.mkdir(parents=True, exist_ok=True)
    cache_dir.mkdir(parents=True, exist_ok=True)
    mgr = WebKit2.WebsiteDataManager(
        base_data_directory=str(data_dir),
        base_cache_directory=str(cache_dir),
    )
    return WebKit2.WebContext.new_with_website_data_manager(mgr)


SECONDARY_WEBVIEW_CSS = """
:root { color-scheme: light dark; }
select {
  -webkit-appearance: none !important;
  appearance: none !important;
  background-color: var(--field, #fffdfa) !important;
  color: var(--ink, #3b2a22) !important;
  border: 1px solid var(--line, #e7dfd5) !important;
  border-radius: 6px !important;
  padding: 3px 26px 3px 8px !important;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath fill='none' stroke='%238a7a70' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round' d='M1 1l4 4 4-4'/%3E%3C/svg%3E") !important;
  background-repeat: no-repeat !important;
  background-position: right 8px center !important;
  background-size: 10px 6px !important;
  cursor: pointer;
}
@media (prefers-color-scheme: dark) {
  select {
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath fill='none' stroke='%23a8998d' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round' d='M1 1l4 4 4-4'/%3E%3C/svg%3E") !important;
  }
}
select:hover:not(:disabled) {
  border-color: var(--accent, #c8792f) !important;
}
select:disabled {
  opacity: 0.55;
  cursor: default;
}
select option {
  background-color: var(--panel, #fff);
  color: var(--ink, #3b2a22);
}
"""

TRANSPARENT_WEBVIEW_CSS = """
@keyframes crosspet_dirty_bounds { 0% { opacity: 0.996; } 100% { opacity: 1; } }
#fit { animation: crosspet_dirty_bounds 1s linear infinite; }
/* 网页特效歇下来后，这几处无限动画仍会让整个透明窗口按显示器刷新率重绘。
   暂停待机循环，保留眨眼、偶发动作和小帮手出发、返回的动画。 */
html.fx-resting :is(#fit, #body, #aura, .mini:not(.lap) .spr.bob) {
  animation-play-state: paused !important;
}
"""


def create_webview(
    context: WebKit2.WebContext,
    handler_name: str,
    on_message: Callable[[Any], None],
    transparent: bool = False,
) -> WebKit2.WebView:
    """Create a WebKit2.WebView configured for local file access and JS-to-Python messaging."""
    ucm = WebKit2.UserContentManager()
    ucm.register_script_message_handler(handler_name)
    if not transparent:
        ucm.add_style_sheet(
            WebKit2.UserStyleSheet(
                SECONDARY_WEBVIEW_CSS,
                WebKit2.UserContentInjectedFrames.ALL_FRAMES,
                WebKit2.UserStyleLevel.USER,
                None,
                None,
            )
        )

    def _on_msg(_ucm: WebKit2.UserContentManager, js_result: WebKit2.JavascriptResult) -> None:
        try:
            val = js_result.get_js_value()
            raw = val.to_json(0)
            obj = json.loads(raw) if raw else None
        except Exception:
            obj = None
        if obj is not None:
            # 来源校验（规范 P2-1）：插件沙箱 iframe 与主页面共用这条消息通道，
            # plugin:* 只认主文档（top frame），防止插件页冒充主页面调 storage/扫描。
            if isinstance(obj, dict) and isinstance(obj.get("type"), str) and obj["type"].startswith("plugin:"):
                try:
                    ctx = js_result.get_global_context()
                    top = ctx.evaluate("window === window.top", -1)
                    if not (top is not None and top.is_boolean() and top.to_boolean()):
                        return
                except Exception:
                    return   # 判不了来源就拒绝（fail-closed）
            on_message(obj)

    ucm.connect(f"script-message-received::{handler_name}", _on_msg)
    wv = WebKit2.WebView(web_context=context, user_content_manager=ucm)
    settings = wv.get_settings()
    settings.set_allow_file_access_from_file_urls(True)
    settings.set_allow_universal_access_from_file_urls(True)
    settings.set_javascript_can_access_clipboard(True)
    settings.set_enable_developer_extras(True)
    if transparent:
        wv.set_background_color(Gdk.RGBA(0.0, 0.0, 0.0, 0.0))
    return wv


def eval_js(webview: WebKit2.WebView | None, code: str, callback: Callable[[Any], None] | None = None) -> None:
    """Evaluate JavaScript in a WebKit2.WebView and optionally pass decoded Python value to callback."""
    if webview is None:
        if callback:
            callback(None)
        return

    def _done(wv: WebKit2.WebView, res: Any) -> None:
        out: Any = None
        try:
            val = wv.evaluate_javascript_finish(res)
            if val is not None and not val.is_null() and not val.is_undefined():
                if val.is_boolean():
                    out = val.to_boolean()
                elif val.is_number():
                    out = val.to_double()
                elif val.is_string():
                    out = val.to_string()
                else:
                    raw = val.to_json(0)
                    out = json.loads(raw) if raw else None
        except Exception:
            out = None
        if callback:
            callback(out)

    webview.evaluate_javascript(code, -1, None, None, None, _done if callback else None)


def _draw_transparent(_widget: Gtk.Widget, cr: cairo.Context) -> bool:
    cr.save()
    cr.set_operator(cairo.OPERATOR_SOURCE)
    cr.set_source_rgba(0.0, 0.0, 0.0, 0.0)
    cr.paint()
    cr.restore()
    return False


class PetSurface:
    """Transparent desktop pet / notebook overlay window supporting Wayland Layer-Shell and X11."""

    def __init__(
        self,
        context: WebKit2.WebContext,
        handler_name: str,
        on_message: Callable[[Any], None],
        wm: WMBackend,
        initial_rect: Rect,
        namespace: str = "crosspet",
        keyboard_mode: str = "none",
        interactive_bridge: bool = True,
        on_click: Callable[[float, float], None] | None = None,
        on_menu: Callable[[Gdk.EventButton, bool], None] | None = None,
        on_drag_start: Callable[[], None] | None = None,
        on_drag_end: Callable[[bool], None] | None = None,
        on_shake: Callable[[], None] | None = None,
        on_load_finished: Callable[[], None] | None = None,
        on_load_started: Callable[[], None] | None = None,
        on_crash: Callable[[], None] | None = None,
        top_room: Callable[[], float] | None = None,
    ) -> None:
        self.wm = wm
        self.rect = initial_rect
        self.zoom = 1.0
        self.hidden = False
        self.yielding = False
        self._yield_until = 0.0
        self.layer_mode = "overlay"  # "overlay" | "top" | "bottom"
        self._has_hit_rects = False
        self._hit_rects: list[Rect] = []
        self._hit_json: str | None = None
        self._slide_timer: int | None = None
        self._current_monitor_name: str | None = None
        self._current_gdk_monitor: Gdk.Monitor | None = None
        self._mon_removed_sig: tuple[Any, int] | None = None
        self._x11_noncomp_logged = False

        self._on_click = on_click
        self._on_menu = on_menu
        self._on_drag_start = on_drag_start
        self._on_drag_end = on_drag_end
        self._on_shake = on_shake
        self._top_room = top_room

        # Drag / shake state
        self._down_local: tuple[float, float] | None = None
        self._down_global: tuple[float, float] | None = None
        self._origin_at: tuple[float, float] = (initial_rect.x, initial_rect.y)
        self._dragged = False
        self._shook = False
        self._swing_x = 0.0
        self._swing_dir = 0.0
        self._swings: list[float] = []
        self._shake_said = 0.0
        self._last_fallback_drag = 0.0
        self._pointer_over = False
        # 拖动中固定住 layer surface 所属的显示器，见 set_geometry
        self._drag_monitor: MonitorRect | None = None
        self._drag_gdk_monitor: Gdk.Monitor | None = None

        self.win = Gtk.Window(type=Gtk.WindowType.TOPLEVEL)
        self.win.set_title("CrossPet")
        self.win.set_wmclass(namespace, "CrossPet")
        self.win.set_decorated(False)
        self.win.set_resizable(False)
        self.win.set_skip_taskbar_hint(True)
        self.win.set_skip_pager_hint(True)
        self.win.set_accept_focus(keyboard_mode != "none")

        screen = self.win.get_screen()
        visual = screen.get_rgba_visual()
        if visual is not None:
            self.win.set_visual(visual)
        self.win.set_app_paintable(True)
        self.win.connect("draw", _draw_transparent)

        self.use_layer_shell = bool(GtkLayerShell.is_supported())
        if self.use_layer_shell:
            GtkLayerShell.init_for_window(self.win)
            GtkLayerShell.set_namespace(self.win, namespace)
            GtkLayerShell.set_exclusive_zone(self.win, -1)
            GtkLayerShell.set_anchor(self.win, GtkLayerShell.Edge.TOP, True)
            GtkLayerShell.set_anchor(self.win, GtkLayerShell.Edge.LEFT, True)
            kb = (
                GtkLayerShell.KeyboardMode.ON_DEMAND
                if keyboard_mode == "on_demand"
                else GtkLayerShell.KeyboardMode.NONE
            )
            GtkLayerShell.set_keyboard_mode(self.win, kb)
            GtkLayerShell.set_layer(self.win, GtkLayerShell.Layer.OVERLAY)
        else:
            self.win.set_type_hint(Gdk.WindowTypeHint.NORMAL)
            self.win.set_position(Gtk.WindowPosition.NONE)
            self.win.set_gravity(Gdk.Gravity.STATIC)
            self._apply_x11_window_state()

        self.webview = create_webview(context, handler_name, on_message, transparent=True)
        self.webview.get_user_content_manager().add_style_sheet(
            WebKit2.UserStyleSheet(
                TRANSPARENT_WEBVIEW_CSS,
                WebKit2.UserContentInjectedFrames.ALL_FRAMES,
                WebKit2.UserStyleLevel.USER,
                None,
                None,
            )
        )
        self.win.add(self.webview)

        def _on_load_changed(_wv: WebKit2.WebView, ev: WebKit2.LoadEvent) -> None:
            if ev == WebKit2.LoadEvent.STARTED and on_load_started:
                on_load_started()
            elif ev == WebKit2.LoadEvent.FINISHED and on_load_finished:
                on_load_finished()

        self.webview.connect("load-changed", _on_load_changed)
        if on_crash:
            self.webview.connect("web-process-terminated", lambda _wv, _reason: on_crash())

        if interactive_bridge:
            self.win.add_events(Gdk.EventMask.KEY_PRESS_MASK | Gdk.EventMask.FOCUS_CHANGE_MASK)
            self.win.connect("focus-out-event", self._on_focus_out)
            self.win.connect("key-press-event", self._on_key_press)
            self.webview.add_events(
                Gdk.EventMask.BUTTON_PRESS_MASK
                | Gdk.EventMask.BUTTON_RELEASE_MASK
                | Gdk.EventMask.POINTER_MOTION_MASK
                | Gdk.EventMask.ENTER_NOTIFY_MASK
                | Gdk.EventMask.LEAVE_NOTIFY_MASK
            )
            self.webview.connect("context-menu", lambda *_args: True)
            self.webview.connect("button-press-event", self._on_button_press)
            self.webview.connect("motion-notify-event", self._on_motion)
            self.webview.connect("button-release-event", self._on_button_release)
            self.webview.connect("grab-broken-event", self._on_grab_broken)
            self.webview.connect("enter-notify-event", self._on_enter)
            self.webview.connect("leave-notify-event", self._on_leave)
            display = Gdk.Display.get_default()
            if display is not None:
                hid = display.connect("monitor-removed", self._on_monitor_removed)
                self._mon_removed_sig = (display, hid)

        self.set_geometry(initial_rect.x, initial_rect.y, initial_rect.w, initial_rect.h)

    def _apply_x11_window_state(self) -> None:
        self.win.set_skip_taskbar_hint(True)
        self.win.set_skip_pager_hint(True)
        self.win.stick()
        if self.layer_mode == "overlay":
            self.win.set_keep_below(False)
            self.win.set_keep_above(True)
        elif self.layer_mode == "bottom":
            self.win.set_keep_above(False)
            self.win.set_keep_below(True)
        else:
            self.win.set_keep_above(False)
            self.win.set_keep_below(False)

    def show(self) -> None:
        self.win.show_all()
        self.set_geometry(self.rect.x, self.rect.y, self.rect.w, self.rect.h)
        if not self.use_layer_shell:
            self._apply_x11_window_state()
            if not self._x11_noncomp_logged:
                screen = self.win.get_screen()
                if screen is not None and not screen.is_composited():
                    self._x11_noncomp_logged = True
                    app_log("当前 X11 桌面未启用混成器，窗口边缘无法透明（可安装 picom 或启用桌面混成）")
        self._apply_input_region()

    def close(self) -> None:
        self.cancel_slide()
        self._down_local = None
        self._down_global = None
        self._dragged = False
        self._shook = False
        self._drag_monitor = None
        self._drag_gdk_monitor = None
        sig = getattr(self, "_mon_removed_sig", None)
        if sig is not None:
            display, hid = sig
            self._mon_removed_sig = None
            try:
                display.disconnect(hid)
            except Exception:
                pass
        try:
            self.webview.stop_loading()
        except Exception:
            pass
        try:
            self.win.destroy()
        except Exception:
            pass

    def load_uri(self, uri: str) -> None:
        self.webview.load_uri(uri)

    def reload(self) -> None:
        self.webview.reload()

    def set_zoom(self, zoom: float) -> None:
        self.zoom = max(0.01, float(zoom))
        self.webview.set_zoom_level(self.zoom)
        if self._has_hit_rects:
            self._apply_input_region()

    def js(self, code: str, callback: Callable[[Any], None] | None = None) -> None:
        eval_js(self.webview, code, callback)

    def set_layer(self, mode: str) -> None:
        """Set layer mode: 'overlay' (always-on-top), 'top' (normal/top), or 'bottom' (behind windows)."""
        if mode == self.layer_mode:
            return
        self.layer_mode = mode
        if self.use_layer_shell:
            layer_map = {
                "overlay": GtkLayerShell.Layer.OVERLAY,
                "top": GtkLayerShell.Layer.TOP,
                "bottom": GtkLayerShell.Layer.BOTTOM,
            }
            GtkLayerShell.set_layer(self.win, layer_map.get(mode, GtkLayerShell.Layer.OVERLAY))
        else:
            self._apply_x11_window_state()

    def set_hidden(self, hidden: bool) -> None:
        if hidden == self.hidden:
            return
        if hidden and getattr(self, "_down_local", None) is not None:
            self._end_drag(commit=False)
        self.hidden = hidden
        if not self.use_layer_shell:
            screen = self.win.get_screen()
            if screen is not None and not screen.is_composited():
                if hidden:
                    self.win.hide()
                else:
                    self.win.show_all()
                    self.set_geometry(self.rect.x, self.rect.y, self.rect.w, self.rect.h)
                    self._apply_x11_window_state()
                    self._apply_input_region()
                return
        self.win.set_opacity(0.0 if hidden else 1.0)
        self._apply_input_region()

    def set_yielding(self, yielding: bool) -> None:
        if yielding == self.yielding:
            return
        if yielding and getattr(self, "_down_local", None) is not None:
            self._end_drag(commit=False)
        self.yielding = yielding
        if yielding:
            self._yield_until = time.monotonic() + 2.5
        self._apply_input_region()

    def hover_and_yield(self, cursor: tuple[float, float] | None, key: bool) -> tuple[bool, bool]:
        if not self._hit_rects:
            return False, False
        if cursor is None:
            # Wayland 清空输入区域会触发 leave，此时不能把它当作鼠标移走。
            # 穿透到另一个进程后也可能收不到松键事件，限时恢复，避免一直点不到。
            if self.yielding:
                return False, key and time.monotonic() < self._yield_until
            over = self.pointer_over
        else:
            x = (cursor[0] - self.rect.x) / self.zoom
            y = (cursor[1] - self.rect.y) / self.zoom
            over = self.rect.contains_point(*cursor) and any(r.contains_point(x, y) for r in self._hit_rects)
        return over, yield_next(self.yielding, over=over, key=key)

    def update_hit_rects(self, value: Any) -> list[Rect]:
        # 一张立绘通常有数百条扫描线，静止时避免反复解码和提交相同的 Wayland region。
        if value == self._hit_json:
            return self._hit_rects
        try:
            rows = json.loads(value) if isinstance(value, str) else value
            if not isinstance(rows, list):
                return self._hit_rects
            rects = [Rect(*map(float, row)) for row in rows if isinstance(row, list) and len(row) == 4]
        except (ValueError, TypeError):
            return self._hit_rects
        self._hit_json = value if isinstance(value, str) else None
        if rects != self._hit_rects:
            self._hit_rects = rects
            if rects:
                self._has_hit_rects = True
            self._apply_input_region()
        return self._hit_rects

    def _apply_input_region(self) -> None:
        if self.hidden or self.yielding:
            self.win.input_shape_combine_region(cairo.Region())
        elif not self._has_hit_rects:
            self.win.input_shape_combine_region(None)
        else:
            spans = []
            z = self.zoom
            for r in self._hit_rects:
                rx = int(math.floor(r.x * z))
                ry = int(math.floor(r.y * z))
                rw = max(1, int(math.ceil((r.x + r.w) * z)) - rx)
                rh = max(1, int(math.ceil((r.y + r.h) * z)) - ry)
                spans.append(cairo.RectangleInt(rx, ry, rw, rh))
            self.win.input_shape_combine_region(cairo.Region(spans))
        self.win.queue_draw()
        if self.use_layer_shell:
            try:
                GtkLayerShell.try_force_commit(self.win)
            except Exception:
                pass

    @staticmethod
    def _select_monitor(x: float, y: float, w: float, h: float, mons: list[MonitorRect]) -> MonitorRect | None:
        """Pick the monitor owning rect (x, y, w, h) by max overlap area, then nearest edge."""
        if not mons:
            return None
        cx, cy = x + w / 2.0, y + h / 2.0

        def _overlap(m: MonitorRect) -> float:
            iw = min(x + w, m.frame.max_x) - max(x, m.frame.min_x)
            ih = min(y + h, m.frame.max_y) - max(y, m.frame.min_y)
            return max(0.0, iw) * max(0.0, ih)

        best = max(mons, key=lambda m: (_overlap(m), m.frame.contains_point(cx, cy), m.focused))
        if _overlap(best) > 0.0:
            return best

        def _dist2(m: MonitorRect) -> float:
            dx = max(m.x - cx, 0.0, cx - m.frame.max_x)
            dy = max(m.y - cy, 0.0, cy - m.frame.max_y)
            return dx * dx + dy * dy

        return min(mons, key=lambda m: (_dist2(m), not m.focused))

    def _find_monitor_and_gdk(self, x: float, y: float, w: float, h: float) -> tuple[MonitorRect | None, Gdk.Monitor | None]:
        mons = self.wm.monitors()
        target = self._select_monitor(x, y, w, h, mons)

        gdk_mon: Gdk.Monitor | None = None
        display = Gdk.Display.get_default()
        if display is not None and display.get_n_monitors() > 0:
            if target is not None:
                best_dist = float("inf")
                for i in range(display.get_n_monitors()):
                    gm = display.get_monitor(i)
                    conn = gm.get_connector() if hasattr(gm, "get_connector") else None
                    if conn and conn == target.name:
                        gdk_mon = gm
                        break
                    gg = gm.get_geometry()
                    dist = abs(gg.x - target.x) + abs(gg.y - target.y)
                    if dist < best_dist:
                        best_dist = dist
                        gdk_mon = gm
            if gdk_mon is None:
                gdk_mon = display.get_monitor(0)
        return target, gdk_mon

    def current_monitor(self) -> MonitorRect | None:
        mon, _ = self._find_monitor_and_gdk(self.rect.x, self.rect.y, self.rect.w, self.rect.h)
        return mon

    def set_geometry(self, x: float, y: float, w: float, h: float) -> None:
        self.rect = Rect(x, y, w, h)
        iw = max(1, int(round(w)))
        ih = max(1, int(round(h)))
        self.win.set_size_request(iw, ih)
        self.win.resize(iw, ih)
        if self.use_layer_shell:
            # 拖动时不要换 wl_output：gtk_layer_set_monitor 会把窗口重映射一遍，
            # wl_pointer 的隐式抓取随旧表面一起销毁，拖动当场断掉（跨屏就得重新按一次）。
            # KWin 会把 layer surface 画到所属 output 之外，所以拖动期间留在起始屏、
            # 让 margin 变负 / 超出屏宽就行；松手后再换回来（见 _end_drag）。
            if self._drag_monitor is not None and self.wm.layer_shell_spans_outputs:
                mon, gdk_mon = self._drag_monitor, self._drag_gdk_monitor
            else:
                mon, gdk_mon = self._find_monitor_and_gdk(x, y, w, h)
                if gdk_mon is not None:
                    mname = mon.name if mon else ""
                    cur_gdk = getattr(self, "_current_gdk_monitor", None)
                    if gdk_mon != cur_gdk or mname != self._current_monitor_name:
                        self._current_monitor_name = mname
                        self._current_gdk_monitor = gdk_mon
                        GtkLayerShell.set_monitor(self.win, gdk_mon)
            if mon is not None:
                ox, oy = mon.x, mon.y
            elif gdk_mon is not None:
                gg = gdk_mon.get_geometry()
                ox, oy = float(gg.x), float(gg.y)
            else:
                ox, oy = 0.0, 0.0
            GtkLayerShell.set_margin(self.win, GtkLayerShell.Edge.LEFT, int(round(x - ox)))
            GtkLayerShell.set_margin(self.win, GtkLayerShell.Edge.TOP, int(round(y - oy)))
        else:
            self.win.move(int(round(x)), int(round(y)))

    def cancel_slide(self) -> None:
        if self._slide_timer is not None:
            GLib.source_remove(self._slide_timer)
            self._slide_timer = None

    def slide_to(self, x: float, y: float, duration: float = 0.35) -> None:
        self.cancel_slide()
        start_x, start_y = self.rect.x, self.rect.y
        if abs(x - start_x) < 1.0 and abs(y - start_y) < 1.0:
            self.set_geometry(x, y, self.rect.w, self.rect.h)
            return
        t0 = time.monotonic()

        def step() -> bool:
            k = min(1.0, (time.monotonic() - t0) / max(0.01, duration))
            eased = 0.5 - 0.5 * math.cos(math.pi * k)
            nx = start_x + (x - start_x) * eased
            ny = start_y + (y - start_y) * eased
            self.set_geometry(nx, ny, self.rect.w, self.rect.h)
            if k >= 1.0:
                self._slide_timer = None
                return False
            return True

        self._slide_timer = GLib.timeout_add(16, step)

    def _global_cursor(self, ev: Any) -> tuple[float, float] | None:
        pos = self.wm.cursor_pos()
        if pos is not None:
            return pos
        if self.wm.name == "x11" and hasattr(ev, "x_root") and hasattr(ev, "y_root"):
            return float(ev.x_root), float(ev.y_root)
        return None

    def _on_enter(self, _w: Gtk.Widget, _ev: Any) -> bool:
        self._pointer_over = True
        return False

    def _on_leave(self, _w: Gtk.Widget, _ev: Any) -> bool:
        self._pointer_over = False
        return False

    def _bottom_room(self) -> float:
        if not self._hit_rects:
            return 0.0
        return max(0.0, self.rect.h - max(r.max_y for r in self._hit_rects) * self.zoom)

    def _side_rooms(self) -> tuple[float, float]:
        if not self._hit_rects:
            return 0.0, 0.0
        left = max(0.0, min(r.min_x for r in self._hit_rects) * self.zoom)
        right = max(0.0, self.rect.w - max(r.max_x for r in self._hit_rects) * self.zoom)
        return left, right

    def _resolve_bound_monitor(self) -> tuple[MonitorRect | None, Gdk.Monitor | None]:
        cur_gdk = getattr(self, "_current_gdk_monitor", None)
        if cur_gdk is not None:
            mons = self.wm.monitors()
            gg = cur_gdk.get_geometry()
            matched = min(mons, key=lambda m: abs(m.x - gg.x) + abs(m.y - gg.y)) if mons else None
            return matched, cur_gdk
        return self._find_monitor_and_gdk(self.rect.x, self.rect.y, self.rect.w, self.rect.h)

    def _rebind_and_clamp_on_release(self, frozen_output: bool, *, clamp: bool = True) -> MonitorRect | None:
        x, y, w, h = self.rect.x, self.rect.y, self.rect.w, self.rect.h
        mons = self.wm.monitors() if hasattr(self.wm, "monitors") else []
        mon = self._select_monitor(x, y, w, h, mons)
        if clamp and mon is not None:
            top_fn = getattr(self, "_top_room", None)
            room = max(0.0, top_fn() if top_fn else 0.0)
            bottom_room = self._bottom_room()
            has_above = any(
                m != mon and m.frame.max_y <= mon.frame.min_y + 2.0 and m.frame.min_x < x + w and m.frame.max_x > x
                for m in mons
            )
            has_below = any(
                m != mon and m.frame.min_y >= mon.frame.max_y - 2.0 and m.frame.min_x < x + w and m.frame.max_x > x
                for m in mons
            )
            if not has_above:
                y = max(y, mon.work_y - room)
            if not has_below:
                y = min(y, max(mon.work_y - room, mon.work_area.max_y - h + bottom_room))
        if frozen_output or y != self.rect.y:
            self.set_geometry(x, y, w, h)
        return mon

    def clamp_horizontal_to_monitor(self, mon: MonitorRect | None = None) -> bool:
        x, y, w, h = self.rect.x, self.rect.y, self.rect.w, self.rect.h
        mons = self.wm.monitors() if hasattr(self.wm, "monitors") else []
        if not mons:
            return False
        if mon is None:
            mon = self._select_monitor(x, y, w, h, mons)
        if mon is None:
            return False
        has_left = any(
            m != mon and m.frame.min_y < y + h and m.frame.max_y > y and abs(m.frame.max_x - mon.frame.min_x) < 2.0
            for m in mons
        )
        has_right = any(
            m != mon and m.frame.min_y < y + h and m.frame.max_y > y and abs(m.frame.min_x - mon.frame.max_x) < 2.0
            for m in mons
        )
        left_room, right_room = self._side_rooms()
        min_x = mon.work_x - left_room
        max_x = mon.work_area.max_x + right_room - w
        nx = x
        if not has_left and nx < min_x:
            nx = min_x
        if not has_right and nx > max_x:
            nx = max(min_x, max_x)
        if nx != x:
            self.set_geometry(nx, y, w, h)
            return True
        return False

    def _clamp_horizontal_after_release(self, mon: MonitorRect) -> None:
        self.clamp_horizontal_to_monitor(mon)

    def _end_drag(self, *, commit: bool) -> None:
        was_dragged = self._dragged
        was_shook = self._shook
        frozen_output = self._drag_monitor is not None
        self._down_local = None
        self._down_global = None
        self._dragged = False
        self._shook = False
        self._drag_monitor = None
        self._drag_gdk_monitor = None
        if not was_dragged:
            return
        mon = self._rebind_and_clamp_on_release(frozen_output, clamp=commit)
        pre_cb_pos = (self.rect.x, self.rect.y)
        if commit and self._on_drag_end:
            self._on_drag_end(was_shook)
        if (
            commit
            and mon is not None
            and getattr(self, "_slide_timer", None) is None
            and (self.rect.x, self.rect.y) == pre_cb_pos
        ):
            self.clamp_horizontal_to_monitor(mon)

    def _on_grab_broken(self, _w: Gtk.Widget, _ev: Any) -> bool:
        if self._down_local is not None:
            self._end_drag(commit=True)
        return False

    def _on_focus_out(self, _w: Gtk.Widget, _ev: Any) -> bool:
        if self._down_local is not None:
            self._end_drag(commit=True)
        return False

    def _on_key_press(self, _w: Gtk.Widget, ev: Any) -> bool:
        if ev.keyval == Gdk.KEY_Escape and self._down_local is not None:
            self._end_drag(commit=False)
            return True
        return False

    def _on_monitor_removed(self, _display: Any, _mon: Any) -> None:
        if self._drag_monitor is not None:
            self._end_drag(commit=True)

    def _on_button_press(self, _w: Gtk.Widget, ev: Gdk.EventButton) -> bool:
        if ev.button == 3:
            if self._down_local is not None:
                self._end_drag(commit=False)
            shift = bool(ev.state & Gdk.ModifierType.SHIFT_MASK)
            if self._on_menu:
                self._on_menu(ev, shift)
            return True
        if ev.button == 1:
            self.cancel_slide()
            self._down_local = (float(ev.x), float(ev.y))
            self._down_global = self._global_cursor(ev)
            self._origin_at = (self.rect.x, self.rect.y)
            self._drag_monitor = None
            self._drag_gdk_monitor = None
            self._dragged = False
            self._shook = False
            self._swing_x = 0.0
            self._swing_dir = 0.0
            self._swings = []
            return True
        return False

    def _on_motion(self, _w: Gtk.Widget, ev: Gdk.EventMotion) -> bool:
        self._pointer_over = True
        if self._down_local is None:
            return False
        if not (ev.state & Gdk.ModifierType.BUTTON1_MASK):
            self._end_drag(commit=True)
            return False

        cur = self._global_cursor(ev)
        if cur is not None and self._down_global is not None:
            gx, gy = cur
            dx = gx - self._down_global[0]
            dy = gy - self._down_global[1]
            nx = self._origin_at[0] + dx
            ny = self._origin_at[1] + dy
        else:
            now = time.monotonic()
            if now - self._last_fallback_drag < 0.016:
                return True
            self._last_fallback_drag = now
            dx = float(ev.x) - self._down_local[0]
            dy = float(ev.y) - self._down_local[1]
            gx = self.rect.x + float(ev.x)
            nx = self.rect.x + dx
            ny = self.rect.y + dy

        if not self._dragged:
            if abs(dx) + abs(dy) <= 3.0:
                return True
            self._dragged = True
            if self.use_layer_shell and self.wm.layer_shell_spans_outputs:
                self._drag_monitor, self._drag_gdk_monitor = self._resolve_bound_monitor()
            self._swing_x = gx
            self._swing_dir = 0.0
            self._swings = []
            if self._on_drag_start:
                self._on_drag_start()

        now = time.monotonic()
        if self._swing_dir == 0.0:
            if abs(gx - self._swing_x) > 18.0:
                self._swing_dir = 1.0 if gx > self._swing_x else -1.0
                self._swing_x = gx
        elif (gx - self._swing_x) * self._swing_dir > 0.0:
            self._swing_x = gx
        elif (self._swing_x - gx) * self._swing_dir > 18.0:
            self._swing_dir = -self._swing_dir
            self._swing_x = gx
            self._swings.append(now)
            self._swings = [t for t in self._swings if now - t < 0.9]
            if len(self._swings) >= 2 and now - self._shake_said > 0.3:
                self._shook = True
                self._shake_said = now
                if self._on_shake:
                    self._on_shake()

        mons = self.wm.monitors() if hasattr(self.wm, "monitors") else []
        mon = self._select_monitor(nx, ny, self.rect.w, self.rect.h, mons)
        if mon is not None:
            room = max(0.0, self._top_room() if self._top_room else 0.0)
            upper = [
                m
                for m in mons
                if m != mon
                and m.frame.min_y < mon.frame.min_y
                and m.frame.max_x > nx
                and m.frame.min_x < nx + self.rect.w
            ]
            ceil_mon = min(upper, key=lambda m: m.work_y) if upper else mon
            ny = max(ceil_mon.work_y - room, ny)
        self.set_geometry(nx, ny, self.rect.w, self.rect.h)
        return True

    def _on_button_release(self, _w: Gtk.Widget, ev: Gdk.EventButton) -> bool:
        if ev.button != 1 or self._down_local is None:
            return False
        if self._dragged:
            self._end_drag(commit=True)
        else:
            self._end_drag(commit=False)
            if self._on_click:
                self._on_click(float(ev.x) / self.zoom, float(ev.y) / self.zoom)
        return True

    @property
    def is_dragging(self) -> bool:
        return self._down_local is not None

    @property
    def pointer_over(self) -> bool:
        return self._pointer_over

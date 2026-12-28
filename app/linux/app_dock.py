"""Edge docking, peek tucking, and scaling (mirrors App+Dock.swift / Pet.Dock.cs / Pet.Position.cs)."""

from __future__ import annotations

import json
import time
from typing import Any

import gi

from gi.repository import GLib

from .app_helpers import _js_quote
from .placement import Rect, dock_busy, dock_clamp_y, dock_counts, dock_edge_x, dock_side, place_window, tuck_x


class AppDockMixin:
    """Edge docking, peek tucking, and scaling (mirrors App+Dock.swift / Pet.Dock.cs / Pet.Position.cs)."""

    def undock(self) -> None:
        if self.dock is None:
            return
        self.dock = None
        self.dock_out = False
        self.dock_hover = False
        self.dock_tucked = False
        self.config.remove("dock")
        self.js("setTucked(null)")

    def check_dock(self) -> None:
        if not self.edge_dock_enabled:
            return
        mon = self.surface.current_monitor()
        if mon is None:
            return
        f = self.surface.rect
        mons = self.wm.monitors()
        left_nb = any(
            m != mon and m.frame.min_y < f.max_y and m.frame.max_y > f.min_y and abs(m.frame.max_x - mon.frame.min_x) < 2
            for m in mons
        )
        right_nb = any(
            m != mon and m.frame.min_y < f.max_y and m.frame.max_y > f.min_y and abs(m.frame.min_x - mon.frame.max_x) < 2
            for m in mons
        )
        reach = f.w * (self.BASE_W / max(1.0, self.page_size[0])) * 0.3
        side = dock_side(f, mon.work_area, reach, left_nb, right_nb)
        if side:
            self.set_dock(side)

    def set_dock(self, side: str) -> None:
        self.dock = side
        self.docked_at = time.time()
        self.config.set("dock", side)
        self.dock_out = self._dock_busy()
        self.apply_dock()

    def _dock_busy(self) -> bool:
        react = "*" if self.solo_pet else self.react_to.get(self.current_id) if self.current_id else None
        mine = [
            pose
            for k, pose in self.last_pose.items()
            if dock_counts(k, self.current_id, self.companions_forwarding, react)
        ]
        return dock_busy(mine, since=self.docked_at, now=time.time())

    def update_dock(self) -> None:
        if self.dock is None:
            return
        busy = self._dock_busy()
        if busy != self.dock_out:
            self.dock_out = busy
            self.dock_hover = False
            self.apply_dock()

    def apply_dock(self) -> None:
        if self.dock is None:
            return
        mon = self.surface.current_monitor()
        if mon is None:
            return
        side = self.dock
        hover_only = self.dock_tucked and not self.dock_out
        if not hover_only:
            self.hit_rects = []
        self.hit_rects_at = 0.0
        vf = mon.work_area
        f = dock_clamp_y(self.surface.rect, vf)
        if self.dock_out:
            self.dock_tucked = False
            self.js("setTucked(null)")
            gx = dock_edge_x(side, f.w, vf)
            self.surface.slide_to(gx, f.y)
            return
        if not self.dock_tucked:
            gx = dock_edge_x(side, f.w, vf)
            if abs(self.surface.rect.x - gx) > 1 or abs(self.surface.rect.y - f.y) > 1:
                self.surface.slide_to(gx, f.y)
                GLib.timeout_add(370, lambda: (self._tuck(side, vf), False)[1])
                return
        self._tuck(side, vf)

    def _tuck(self, side: str, vf: Rect) -> None:
        if self.dock != side or self.dock_out:
            return
        self.dock_tucked = True
        peek = self.dock_hover
        self.js(f"setTucked({_js_quote(side)}, {str(peek).lower()})")
        key = f"{side}{'-peek' if peek else ''}{self.current_id or ''}"
        f = dock_clamp_y(self.surface.rect, vf)

        def place(cut: float) -> None:
            if self.dock != side or self.dock_out or self.dock_hover != peek:
                return
            zoom = f.w / max(1.0, self.page_size[0])
            tx = tuck_x(side, cut, zoom, vf)
            if abs(tx - self.surface.rect.x) > 1:
                self.surface.slide_to(tx, f.y)

        if key in self.dock_cut:
            place(self.dock_cut[key])
            return

        def measure() -> bool:
            if self.dock != side or self.dock_out or self.dock_hover != peek:
                return False

            def on_cut(val: Any) -> None:
                if isinstance(val, (int, float)) and not isinstance(val, bool):
                    self.dock_cut[key] = float(val)
                    place(float(val))

            self.js(f"dockCut({_js_quote(side)})", on_cut)
            return False

        GLib.timeout_add(450, measure)

    def update_dock_hover(self, inside: bool) -> None:
        if self.dock is None or self.dock_out:
            return
        now = time.monotonic()
        if inside:
            self.dock_leave_at = None
            if self.dock_hover:
                return
            if self.dock_enter_at is None:
                self.dock_enter_at = now
            elif now - self.dock_enter_at > 0.15:
                self.dock_enter_at = None
                self.dock_hover = True
                self.apply_dock()
        else:
            self.dock_enter_at = None
            if self.dock_hover:
                if self.dock_leave_at is None:
                    self.dock_leave_at = now
                elif now - self.dock_leave_at > 0.3:
                    self.dock_hover = False
                    self.dock_leave_at = None
                    self.apply_dock()

    def apply_scale(self, scale: float, anchor: str = "bottom") -> None:
        w = self.page_size[0] * scale
        h = self.page_size[1] * scale
        mon = self.surface.current_monitor()
        vis_max_y = mon.work_area.max_y if mon else None
        r = place_window(
            self.surface.rect,
            w,
            h,
            self.shown_foot_pt,
            self.page_foot * scale,
            anchor,
            vis_max_y,
        )
        self.surface.set_geometry(r.x, r.y, r.w, r.h)
        self.surface.set_zoom(scale)
        self.shown_foot_pt = self.page_foot * scale
        self.config.set("origin", [r.x, r.y])

    def apply_sizes(self, animate_to: float | None = None, anchor: str = "feet") -> None:
        if self.shown_foot_pt == 0.0 and self.page_size[0] > 0:
            self.shown_foot_pt = self.page_foot * (self.surface.rect.w / self.page_size[0])

        def finish() -> None:
            if animate_to is not None:
                self.animate_scale(animate_to)
                return
            s = self.shown_scale if self.shown_scale > 0 else self.pet_scale
            self.apply_scale(s, anchor=anchor)
            if anchor == "feet" and self.dock is not None:
                self.apply_dock()

        if not self.ready:
            finish()
            return

        def on_res(val: Any) -> None:
            if isinstance(val, str):
                try:
                    val = json.loads(val)
                except ValueError:
                    val = None
            if isinstance(val, dict) and all(k in val for k in ("w", "h", "foot")):
                page = (float(val["w"]), float(val["h"]))
                foot = float(val["foot"])
                if page != self.page_size or foot != self.page_foot:
                    self.dock_cut = {}
                self.page_size = page
                self.page_foot = foot
            finish()

        target = animate_to if animate_to is not None else self.pet_scale
        self.js(f"setSizes({target}, {self.text_scale}, {str(self.text_linked).lower()})", on_res)

    def animate_scale(self, target: float) -> None:
        if self._scale_timer is not None:
            GLib.source_remove(self._scale_timer)
            self._scale_timer = None
        frm = self.shown_scale if self.shown_scale > 0 else self.pet_scale
        if abs(target - frm) <= 0.06:
            self.shown_scale = target
            self.apply_scale(target)
            return
        start = time.monotonic()

        def tick() -> bool:
            k = min(1.0, (time.monotonic() - start) / 0.2)
            eased = 1.0 - (1.0 - k) ** 3
            self.shown_scale = frm + (target - frm) * eased
            self.apply_scale(self.shown_scale)
            if k >= 1.0:
                self._scale_timer = None
                if self.dock is not None:
                    self.apply_dock()
                return False
            return True

        self._scale_timer = GLib.timeout_add(16, tick)

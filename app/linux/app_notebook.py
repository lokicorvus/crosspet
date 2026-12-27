"""Notebook overlay window and history backfill (mirrors App+Notebook.swift / Pet.Notebook.cs)."""

from __future__ import annotations

from pathlib import Path
import json
import os
import threading
import time
from typing import Any

import gi

from gi.repository import GLib

from .app_helpers import _app_dep, _js_quote
from .notebook_scan import scan_all as scan_notebook_history
from .paths import app_log
from .placement import Rect, notebook_frame
from .window import PetSurface


class AppNotebookMixin:
    """Notebook overlay window and history backfill (mirrors App+Notebook.swift / Pet.Notebook.cs)."""

    def run_notebook_backfill(self) -> None:
        if self.notebook_backfilling:
            return
        self.notebook_backfilling = True

        def worker() -> None:
            t0 = time.monotonic()
            try:
                created = self.root.stat().st_ctime
            except OSError:
                created = time.time()
            files = scan_notebook_history(Path.home(), os.environ)
            count = sum(len(f.get("events") or []) for f in files)
            payload = {"installedAt": int(created * 1000), "files": files}
            js_payload = json.dumps(payload, ensure_ascii=False)
            took = time.monotonic() - t0

            def finish() -> bool:
                self.notebook_backfilling = False
                _app_dep("app_log", app_log)(f"小本子补算：{count} 个事件，用时 {took:.1f}s")
                self.js(f"applyNotebookBackfill({js_payload})")
                return False

            GLib.idle_add(finish)

        threading.Thread(target=worker, name="crosspet-notebook-backfill", daemon=True).start()

    def open_own_notebook(self, _item: Any = None) -> None:
        if self.current_id:
            self.open_notebook(self.current_id, self.surface.rect, "main")

    def open_notebook(self, character: str, near: Rect, owner: str) -> None:
        self.close_notebook(animated=False)
        if not self.ready:
            return
        self.notebook_character = character
        self.notebook_owner = owner
        self.notebook_near = near
        self.notebook_closing = False
        surf = PetSurface(
            context=self.web_context,
            handler_name="notebook",
            on_message=self.handle_notebook,
            wm=self.wm,
            initial_rect=Rect(near.max_x, near.min_y, 408, 720),
            namespace="crosspet-notebook",
            keyboard_mode="on_demand",
            interactive_bridge=False,
        )
        surf.set_layer("overlay")
        surf.win.connect("focus-out-event", lambda _w, _e: (self.close_notebook(), False)[1])
        self.notebook_surface = surf
        surf.set_hidden(True)
        surf.show()
        surf.load_uri((self.root / "web" / "notebook.html").as_uri())

    def handle_notebook(self, body: Any) -> None:
        if not isinstance(body, dict) or self.notebook_surface is None or not self.notebook_character:
            return
        surf = self.notebook_surface
        ch = self.notebook_character
        if body.get("ready") is True:
            def on_view(val: Any) -> None:
                if self.notebook_surface is not surf or not isinstance(val, str):
                    self.close_notebook(animated=False)
                    return
                surf.js(f"render({val})")

            self.js(f"JSON.stringify(notebookFor({_js_quote(ch)}))", on_view)

        size = body.get("size")
        if isinstance(size, dict) and isinstance(size.get("w"), (int, float)) and isinstance(size.get("h"), (int, float)):
            w, h = float(size["w"]), float(size["h"])
            mons = self.wm.monitors()
            mon = next((m for m in mons if m.frame.intersects(self.notebook_near)), None)
            vf = mon.work_area if mon else self._primary_work_area()
            r = notebook_frame(self.notebook_near, w, h, vf)
            surf.set_geometry(r.x, r.y, r.w, r.h)
            if surf.hidden:
                surf.set_hidden(False)
                surf.win.present()
                GLib.timeout_add(50, lambda: (surf.js("openBook()") if self.notebook_surface is surf else None, False)[1])

        if body.get("closed") is True:
            self.close_notebook(animated=False)

    def close_notebook(self, animated: bool = True) -> None:
        surf = self.notebook_surface
        if surf is None:
            return
        if animated and surf.win.get_visible() and not self.notebook_closing:
            self.notebook_closing = True
            surf.js("closeBook()")
            GLib.timeout_add(1000, lambda: (self.close_notebook(animated=False) if self.notebook_surface is surf else None, False)[1])
            return
        self.notebook_surface = None
        self.notebook_character = None
        self.notebook_owner = None
        self.notebook_closing = False
        surf.close()

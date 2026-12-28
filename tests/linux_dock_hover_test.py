"""Focused regression tests for preserving hit_rects during tucked edge-dock hover transitions."""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

REPO = Path(__file__).resolve().parent.parent
if str(REPO) not in sys.path:
    sys.path.insert(0, str(REPO))

from app.linux import app as linux_app
from app.linux import companion as linux_companion
from app.linux import paths as linux_paths
from app.linux.placement import Rect
from app.linux.wm import MonitorRect


def _mon(w: float = 1920.0, h: float = 1080.0) -> MonitorRect:
    return MonitorRect(
        name="eDP-1", x=0.0, y=0.0, w=w, h=h,
        work_x=0.0, work_y=0.0, work_w=w, work_h=h,
        scale=1.0, focused=True,
    )


class EdgeDockHoverHitRectTests(unittest.TestCase):
    def test_app_apply_dock_preserves_hit_rects_on_hover_only(self):
        with tempfile.TemporaryDirectory() as td:
            inst = object.__new__(linux_app.CrossPetApp)
            inst.config = linux_paths.ConfigStore(Path(td) / "config.json")
            inst.current_id = "claude"
            inst.dock = "right"
            inst.dock_out = False
            inst.dock_hover = True
            inst.dock_tucked = True
            inst.dock_cut = {"right-peekclaude": 80.0}
            inst.page_size = (260.0, 362.0)
            inst.hit_rects = [Rect(10, 10, 50, 50)]
            inst.hit_rects_at = 123.0
            inst.surface = mock.Mock()
            inst.surface.rect = Rect(1800, 500, 260, 362)
            inst.surface.current_monitor = lambda: _mon()
            inst.js = mock.Mock()

            saved = list(inst.hit_rects)
            inst.apply_dock()
            self.assertEqual(inst.hit_rects, saved)
            self.assertEqual(inst.hit_rects_at, 0.0)

            inst.dock_tucked = False
            inst.apply_dock()
            self.assertEqual(inst.hit_rects, [])
            self.assertEqual(inst.hit_rects_at, 0.0)

    def test_companion_apply_dock_preserves_hit_rects_on_hover_only(self):
        with tempfile.TemporaryDirectory() as td:
            app_inst = object.__new__(linux_app.CrossPetApp)
            app_inst.config = linux_paths.ConfigStore(Path(td) / "config.json")
            app_inst.js = mock.Mock()

            comp = object.__new__(linux_companion.Companion)
            comp.app = app_inst
            comp.id = "gemini@antigravity"
            comp.character = "gemini"
            comp.closed = False
            comp.leaving = False
            comp.dock = "left"
            comp.dock_out = False
            comp.dock_hover = True
            comp.dock_tucked = True
            comp._reported_tucked = True
            comp.dock_cut = {"left-peekgemini": 80.0}
            comp.page_size = (260.0, 362.0)
            comp.hit_rects = [Rect(5, 5, 40, 40)]
            comp.hit_rects_at = 99.0
            comp.surface = mock.Mock()
            comp.surface.rect = Rect(0, 400, 260, 362)
            comp.surface.current_monitor = lambda: _mon()
            comp.js = mock.Mock()

            saved = list(comp.hit_rects)
            comp.apply_dock()
            self.assertEqual(comp.hit_rects, saved)
            self.assertEqual(comp.hit_rects_at, 0.0)

            comp.dock_tucked = False
            comp.apply_dock()
            self.assertEqual(comp.hit_rects, [])
            self.assertEqual(comp.hit_rects_at, 0.0)


if __name__ == "__main__":
    unittest.main()

"""Focused regression tests for companion sendHome and submenu parent checkmark guard."""

from __future__ import annotations

import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest import mock

REPO = Path(__file__).resolve().parent.parent
if str(REPO) not in sys.path:
    sys.path.insert(0, str(REPO))

from app.linux import app as linux_app
from app.linux import companion as linux_companion
from app.linux import paths as linux_paths


class CompanionSendHomeAndMenuTests(unittest.TestCase):
    def test_companion_menu_send_home_calls_sendHome(self):
        class _Item:
            def __init__(self, label=""):
                self.label = label
                self.submenu = None
                self.callbacks = []

            def connect(self, _sig, cb):
                self.callbacks.append(cb)

            def set_active(self, _v):
                pass

            def set_submenu(self, m):
                self.submenu = m

        class _Menu:
            def __init__(self):
                self.items = []

            def append(self, it):
                self.items.append(it)

            def get_children(self):
                return self.items

            def show_all(self):
                pass

            def popup_at_pointer(self, _ev):
                pass

        gtk = types.SimpleNamespace(
            Menu=_Menu, MenuItem=_Item, CheckMenuItem=_Item, SeparatorMenuItem=lambda: _Item("---"),
        )
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            app_inst = object.__new__(linux_app.CrossPetApp)
            app_inst.config = linux_paths.ConfigStore(root / "config.json")
            app_inst.skin_choices = {}
            app_inst.js_calls = []
            app_inst.js = lambda code, cb=None: (app_inst.js_calls.append(code), cb(None) if cb else None)

            comp = object.__new__(linux_companion.Companion)
            comp.app = app_inst
            comp.id = "gemini@gather"
            comp.character = "gemini"
            comp.quota = None
            comp.js = mock.Mock()
            comp.surface = mock.Mock()

            captured = []
            orig_popup = _Menu.popup_at_pointer
            _Menu.popup_at_pointer = lambda self, _ev: captured.append(self)
            try:
                with mock.patch.object(linux_companion, "Gtk", gtk), mock.patch.object(linux_companion.lang, "menu"):
                    comp._on_menu(None, False)
            finally:
                _Menu.popup_at_pointer = orig_popup

            self.assertEqual(len(captured), 1)
            home_item = next(it for it in captured[0].items if it.label == "让她先回去")
            for cb in home_item.callbacks:
                cb(home_item)
            self.assertEqual(app_inst.js_calls, ['sendHome("gemini@gather")'])

    def test_switch_character_submenu_parent_resists_self_toggle(self):
        class _Item:
            def __init__(self, label=""):
                self.label = label
                self.submenu = None
                self.active = False
                self.callbacks = []

            def connect(self, _sig, cb):
                self.callbacks.append(cb)

            def set_sensitive(self, _v):
                pass

            def set_active(self, v):
                self.active = bool(v)

            def get_active(self):
                return self.active

            def get_label(self):
                return self.label

            def set_label(self, label):
                self.label = label

            def set_submenu(self, m):
                self.submenu = m

            def get_submenu(self):
                return self.submenu

        class _Menu:
            def __init__(self):
                self.items = []

            def append(self, it):
                self.items.append(it)

            def get_children(self):
                return self.items

        gtk = types.SimpleNamespace(
            Menu=_Menu, MenuItem=_Item, CheckMenuItem=_Item, SeparatorMenuItem=lambda: _Item("---"),
        )
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            inst = object.__new__(linux_app.CrossPetApp)
            inst.config = linux_paths.ConfigStore(root / "config.json")
            inst.ready = True
            inst.user_hidden = False
            inst.hidden_for_fullscreen = False
            inst.agent_standby = False
            inst.latest_release = None
            inst.egg_allowed = True
            inst.page_gathering = False
            inst.gather_label = ""
            inst.current_id = "gemini"
            inst.character_ids = ["gemini", "claude"]
            inst.display_names = {"gemini": "Gemini", "claude": "Claude"}
            inst.base_outfit = {"gemini": "原版", "claude": "原版"}
            inst.skin_choices = {
                "gemini": [("gemini-winter", "贺岁冬装（社区创作：Baizhi-Angelica、Gemini500）")],
                "claude": [("claude-winter", "驯鹿暖冬")],
            }
            inst.companions = {}
            inst.plugin_panels = None
            inst.wm = types.SimpleNamespace(name="wayland")
            inst.js = lambda _c, _cb=None: None

            with mock.patch.object(linux_app, "Gtk", gtk), mock.patch.object(linux_app.lang, "current", return_value="zh-Hans"):
                menu = inst.build_menu()
            sw = next(it for it in menu.items if it.label == "换角色")
            gem_item = next(it for it in sw.submenu.items if it.label == "Gemini")
            cla_item = next(it for it in sw.submenu.items if it.label == "Claude")
            self.assertTrue(gem_item.get_active())
            self.assertFalse(cla_item.get_active())
            cla_item.set_active(True)
            for cb in cla_item.callbacks:
                cb(cla_item)
            self.assertTrue(gem_item.get_active())
            self.assertFalse(cla_item.get_active())


if __name__ == "__main__":
    unittest.main()

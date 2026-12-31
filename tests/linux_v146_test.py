"""Regression tests for Linux v1.4.6 parity: edgeDockInteract, plugin menuGroup, Gemini launch retry, and WorkBuddy."""

from __future__ import annotations

import sys
import tempfile
import time
import types
import unittest
from pathlib import Path
from unittest import mock

REPO = Path(__file__).resolve().parent.parent
if str(REPO) not in sys.path:
    sys.path.insert(0, str(REPO))

from app.linux import app as linux_app
from app.linux import paths as linux_paths
from app.linux import quota as linux_quota
from app.linux import user_plugins as linux_plugins


def _make_app(root: Path) -> linux_app.CrossPetApp:
    inst = object.__new__(linux_app.CrossPetApp)
    inst.root = root
    inst.src_root = REPO
    inst.version = "1.4.6"
    inst.config = linux_paths.ConfigStore(root / "config.json")
    inst.ready = True
    inst.screens_asleep = False
    inst.user_hidden = False
    inst.hidden_for_fullscreen = False
    inst.agent_standby = False
    inst.character_ids = ["hunyuan", "gemini", "claude"]
    inst.current_id = "claude"
    inst.display_names = {"hunyuan": "混元", "gemini": "Gemini", "claude": "Claude"}
    inst.js_calls: list[str] = []
    inst.js = lambda code, cb=None: (inst.js_calls.append(code), cb(None) if cb else None)
    inst.companions = {}
    inst.companions_js = mock.Mock()
    inst.settings_web = None
    inst.push_settings = mock.Mock()
    inst.tray = mock.Mock()
    inst.agy_route = None
    inst.agy_unread_since = None
    inst.agy_last = None
    inst.agy_launch_until = 0.0
    inst.agy_live = False
    inst.agy_live_at = 0.0
    inst.agy_cli_at = -1e9
    inst.agy_source = None
    inst.agy_busy_at = None
    inst.agy_in_flight = False
    inst.agy_pending_force = False
    inst._agy_hub_sig = None
    inst.last_agy_note = ""
    inst.quota_js = mock.Mock()
    inst.state_dir = root / "state"
    inst.state_dir.mkdir(parents=True, exist_ok=True)
    return inst


class EdgeDockInteractSettingTests(unittest.TestCase):
    def test_click_effects_default_on_and_sync_to_all_pets(self):
        with tempfile.TemporaryDirectory() as td:
            inst = _make_app(Path(td))
            inst.companions = {"gemini@antigravity": mock.Mock()}
            inst.skin_choices = {}
            inst.base_outfit = {}
            self.assertTrue(inst.click_effects)
            inst.handle_settings({"cmd": "set", "key": "clickEffects", "value": False})
            self.assertFalse(inst.click_effects)
            self.assertFalse(linux_paths.ConfigStore(Path(td) / "config.json").get_bool("clickEffects", True))
            self.assertTrue(inst.edge_dock_interact)
            self.assertIn("setClickEffects(false)", inst.js_calls)
            self.assertIn("setClickEffects(false)", inst.companions_js.call_args[0][0])

    def test_edge_dock_interact_persists_and_syncs_companions(self):
        with tempfile.TemporaryDirectory() as td:
            inst = _make_app(Path(td))
            inst.companions = {"gemini@antigravity": mock.Mock()}
            inst.skin_choices = {}
            inst.base_outfit = {}
            self.assertTrue(inst.edge_dock_interact)
            inst.handle_settings({"cmd": "set", "key": "edgeDockInteract", "value": False})
            self.assertFalse(inst.edge_dock_interact)
            self.assertFalse(inst.config.get_bool("edgeDockInteract", True))
            self.assertIn("setEdgeDockInteract(false)", inst.js_calls)
            inst.companions_js.assert_called_once()
            self.assertIn("setEdgeDockInteract(false)", inst.companions_js.call_args[0][0])


class PluginMenuGroupTests(unittest.TestCase):
    def test_append_menu_groups_and_flat_entries(self):
        class _Item:
            def __init__(self, label=""):
                self.label = label
                self.submenu = None

            def set_submenu(self, m):
                self.submenu = m

            def connect(self, *_a):
                pass

        class _Menu:
            def __init__(self):
                self.items = []

            def append(self, it):
                self.items.append(it)

        gtk = types.SimpleNamespace(Menu=_Menu, MenuItem=_Item)
        panels = linux_plugins.PluginPanels(mock.Mock(), lambda *_a: None)
        panels.handle({
            "op": "menu",
            "entries": [
                {"key": "a", "label": "平铺项"},
                {"key": "b", "label": "分组项1", "group": "工具箱"},
                {"key": "c", "label": "分组项2", "group": "工具箱"},
            ],
        })
        root = _Menu()
        panels.append_menu(root, gtk)
        self.assertEqual(len(root.items), 1)
        plugin_menu = root.items[0].submenu
        self.assertEqual([i.label for i in plugin_menu.items], ["平铺项", "工具箱"])
        self.assertEqual([i.label for i in plugin_menu.items[1].submenu.items], ["分组项1", "分组项2"])


class GeminiQuotaLaunchRetryTests(unittest.TestCase):
    def test_daemon_check_retries_launch_for_30s_and_toggling_off_clears_file(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            inst = _make_app(root)
            inst.config.set("agyQuota", True)
            hub = linux_quota.AgyService(pid=1234, token="tok", https=None, http=4567)
            calls: list[str] = []

            with (
                mock.patch.object(linux_quota.AntigravityQuota, "antigravity_hub", return_value=hub),
                mock.patch.object(inst, "refresh_antigravity_quota", side_effect=calls.append),
                mock.patch("app.linux.app_quota.time.monotonic", return_value=100.0),
            ):
                inst._check_antigravity_daemon()
                self.assertEqual(calls, ["daemon"])
                self.assertEqual(inst.agy_launch_until, 130.0)

            with (
                mock.patch.object(linux_quota.AntigravityQuota, "antigravity_hub", return_value=hub),
                mock.patch.object(inst, "refresh_antigravity_quota", side_effect=calls.append),
                mock.patch("app.linux.app_quota.time.monotonic", return_value=110.0),
            ):
                inst._check_antigravity_daemon()
                self.assertEqual(calls, ["daemon", "launch"])

            with (
                mock.patch.object(linux_quota.AntigravityQuota, "antigravity_hub", return_value=hub),
                mock.patch.object(inst, "refresh_antigravity_quota", side_effect=calls.append),
                mock.patch("app.linux.app_quota.time.monotonic", return_value=131.0),
            ):
                inst._check_antigravity_daemon()
                self.assertEqual(calls, ["daemon", "launch"])

            inst.agy_last = ({"text": "80%"}, time.time())
            inst._save_agy_last()
            cache_file = root / "agy-quota-last.json"
            self.assertTrue(cache_file.is_file())
            inst.handle_settings({"cmd": "set", "key": "agyQuota", "value": False})
            self.assertFalse(cache_file.exists())
            self.assertIsNone(inst.agy_last)


class WorkBuddyHunyuanTests(unittest.TestCase):
    def test_workbuddy_detection_and_hunyuan_default(self):
        with tempfile.TemporaryDirectory() as td:
            inst = _make_app(Path(td))
            for good in (
                "workbuddy",
                "workbuddy-ai",
                "WorkBuddy AI",
                "workbuddy-app",
                "com.workbuddy.workbuddy-ai",
                "com.tencent.workbuddy",
                "com.tencent.workbuddy.desktop",
            ):
                self.assertEqual(inst.host_app(good), "workbuddy", good)
            for bad in (
                "com.tencent.workbuddy.mac.helper",
                "com.tencent.workbuddy.office",
                "com.tencent.workbuddy.update-progress",
                "com.workbuddy.repair",
                "com.workbuddy.app.helper",
                "com.tencent.xinWeChat",
            ):
                self.assertIsNone(inst.host_app(bad), bad)
            self.assertEqual(inst.host_character("workbuddy"), "hunyuan")
            wb_row = next(t for t in linux_app.CrossPetApp.INTEGRATION_TARGETS if t[0] == "workbuddy")
            self.assertIn("混元", wb_row[2])


if __name__ == "__main__":
    unittest.main()

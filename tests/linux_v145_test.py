"""Regression tests for Linux v1.4.5+, modular app_* split, and post-1.4.5 dev parity."""

from __future__ import annotations

import importlib
import json
import os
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
from app.linux import paths as linux_paths
from app.linux import save_file as linux_save_file


SPLIT_MODULES = (
    "app_helpers",
    "app_click",
    "app_characters",
    "app_state",
    "app_layer",
    "app_dock",
    "app_companions",
    "app_notebook",
    "app_quota",
    "app_integrations",
    "app_menu",
    "app_settings",
    "app_cards",
    "app_save",
    "app_feedback",
)


class _FakeItem:
    def __init__(self, label: str = ""):
        self.label = label
        self.submenu = None
        self.active = False
        self.sensitive = True
        self.handlers: dict[str, list] = {}

    def set_submenu(self, menu):
        self.submenu = menu

    def set_active(self, val: bool):
        self.active = val

    def set_sensitive(self, val: bool):
        self.sensitive = val

    def connect(self, sig: str, cb):
        self.handlers.setdefault(sig, []).append(cb)


class _FakeMenu:
    def __init__(self):
        self.items: list[_FakeItem] = []

    def append(self, item: _FakeItem):
        self.items.append(item)


class _FakeWindow:
    def __init__(self, **_kwargs):
        self.handlers: dict[str, list] = {}
        self.destroyed = False
        self.active = True
        self.title = ""
        self.child = None

    def set_title(self, t: str):
        self.title = t

    def set_wmclass(self, *_a):
        pass

    def set_default_size(self, *_a):
        pass

    def set_position(self, *_a):
        pass

    def set_icon_from_file(self, *_a):
        pass

    def set_size_request(self, *_a):
        pass

    def add(self, child):
        self.child = child

    def connect(self, sig: str, cb):
        self.handlers.setdefault(sig, []).append(cb)

    def emit(self, sig: str, *args):
        for cb in list(self.handlers.get(sig, [])):
            cb(self, *args)

    def show_all(self):
        pass

    def present(self):
        pass

    def is_active(self) -> bool:
        return self.active

    def destroy(self):
        self.destroyed = True
        self.emit("destroy")


class _FakeWebView:
    def __init__(self):
        self.handlers: dict[str, list] = {}
        self.focused = 0
        self.uri = ""
        self.bg = None

    def connect(self, sig: str, cb):
        self.handlers.setdefault(sig, []).append(cb)

    def set_background_color(self, rgba):
        self.bg = rgba

    def load_uri(self, uri: str):
        self.uri = uri

    def grab_focus(self):
        self.focused += 1


class _FakeGtk:
    Menu = _FakeMenu
    MenuItem = _FakeItem
    CheckMenuItem = _FakeItem
    SeparatorMenuItem = staticmethod(lambda: _FakeItem("---"))
    Window = _FakeWindow
    WindowType = types.SimpleNamespace(TOPLEVEL=0)
    WindowPosition = types.SimpleNamespace(CENTER=1)
    Settings = types.SimpleNamespace(get_default=staticmethod(lambda: None))


def _make_stub_app(root: Path) -> linux_app.CrossPetApp:
    inst = object.__new__(linux_app.CrossPetApp)
    inst.root = root
    inst.src_root = REPO
    inst.version = "1.4.5"
    inst.config = linux_paths.ConfigStore(root / "config.json")
    inst.wm = types.SimpleNamespace(name="wayland", monitors=lambda: [])
    inst.web_context = object()
    inst.ready = True
    inst.pause_real_events = False
    inst.screens_asleep = False
    inst.user_hidden = False
    inst.hidden_for_fullscreen = False
    inst.agent_standby = False
    inst.latest_release = None
    inst.egg_allowed = True
    inst.page_gathering = False
    inst.gather_label = ""
    inst.character_ids = ["gemini", "deepseek"]
    inst.current_id = "gemini"
    inst.display_names = {"gemini": "Gemini", "deepseek": "DeepSeek"}
    inst.default_names = {"gemini": "Gemini", "deepseek": "DeepSeek"}
    inst.base_outfit = {"gemini": "原版", "deepseek": "原版"}
    inst.accents = {"gemini": "#5c8df6"}
    inst.skin_choices = {"gemini": [("gemini-winter", "贺岁冬装（社区创作）")]}
    inst.companions = {}
    inst.leaving_companions = []
    inst.settings_win = None
    inst.settings_web = None
    inst.dev_win = None
    inst.dev_web = None
    inst.cards_win = None
    inst.cards_web = None
    inst.cards_test = False
    inst.cards_badge = False
    inst.cards_pack_states = {}
    inst.importing_save = False
    inst._save_dialog = None
    inst.plugin_panels = mock.Mock()
    inst.tray = mock.Mock()
    inst.surface = mock.Mock()
    inst.surface.rect = linux_app.Rect(0, 0, 260, 362)
    inst.surface.reload = mock.Mock()
    inst.close_notebook = mock.Mock()
    inst.apply_hidden_state = mock.Mock()
    inst.apply_layer = mock.Mock()
    inst._open_external = mock.Mock()
    inst.switch_to = mock.Mock()
    inst.push_settings = mock.Mock()
    inst.js_calls: list[str] = []
    inst.js = lambda code, cb=None: (inst.js_calls.append(code), cb(None) if cb else None)
    inst.companions_js = mock.Mock()
    inst.dev_js = mock.Mock()
    inst._primary_work_area = lambda: linux_app.Rect(0, 0, 1920, 1080)
    return inst


class ModularSplitTests(unittest.TestCase):
    def test_all_split_modules_import_and_compose_crosspet_app(self):
        for name in SPLIT_MODULES:
            mod = importlib.import_module(f"app.linux.{name}")
            self.assertIsNotNone(mod)
        for attr in (
            "load_characters",
            "handle_pet",
            "handle_companion_message",
            "build_menu",
            "_open_secondary",
            "cards_payload",
            "show_cards",
            "_focus_cards_web",
            "_on_cards_key_press",
            "handle_cards",
            "import_save",
            "apply_pending_save",
            "adopt_save_code",
            "handle_settings",
            "check_for_update",
        ):
            self.assertTrue(callable(getattr(linux_app.CrossPetApp, attr)), f"Missing method: {attr}")

    def test_app_dep_patch_on_linux_app_intercepts_mixin_calls(self):
        with tempfile.TemporaryDirectory() as td:
            inst = _make_stub_app(Path(td))
            inst.settings_web = object()
            captured: list[str] = []
            logs: list[str] = []
            with (
                mock.patch.object(linux_app, "eval_js", side_effect=lambda _wv, code: captured.append(code)),
                mock.patch.object(linux_app, "app_log", side_effect=logs.append),
            ):
                inst._save_done("boom")
                inst._set_layer_mode("normal")
            self.assertEqual(len(captured), 1)
            self.assertIn('"error": "boom"', captured[0])
            self.assertTrue(any("normal" in msg for msg in logs))


class LocalPluginsAndUpdateTests(unittest.TestCase):
    def test_sync_preserves_plugins_and_user_saves_and_copies_guide(self):
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            data = tmp / "data"
            plugin_js = data / "plugins" / "my-pat" / "plugin.js"
            plugin_js.parent.mkdir(parents=True, exist_ok=True)
            plugin_js.write_text("// user plugin", encoding="utf-8")
            (data / "plugins-state.json").write_text('{"enabled":["my-pat"]}', encoding="utf-8")
            (data / "cards.json").write_text('{"packs":3}', encoding="utf-8")
            (data / "notebook.json").write_text('{"turns":12}', encoding="utf-8")
            (data / "friendship.json").write_text('{"pairs":{}}', encoding="utf-8")
            backup_file = data / "backups" / "CrossPet-存档-备份-2026-12-27.json"
            backup_file.parent.mkdir(parents=True, exist_ok=True)
            backup_file.write_text('{"v":1}', encoding="utf-8")

            src = tmp / "src"
            (src / "app" / "web").mkdir(parents=True)
            (src / "app" / "web" / "index.html").write_text("<html></html>", encoding="utf-8")
            (src / "docs").mkdir(parents=True)
            (src / "docs" / "插件.md").write_text("# 插件开发指南", encoding="utf-8")
            (src / "integrations").mkdir(parents=True)
            (src / "integrations" / "crosspet-hook.py").write_text("# hook", encoding="utf-8")

            linux_paths.sync_bundled_resources(data, src)

            self.assertEqual((data / "web" / "插件开发.md").read_text(encoding="utf-8"), "# 插件开发指南")
            self.assertEqual(plugin_js.read_text(encoding="utf-8"), "// user plugin")
            self.assertEqual((data / "plugins-state.json").read_text(encoding="utf-8"), '{"enabled":["my-pat"]}')
            self.assertEqual((data / "cards.json").read_text(encoding="utf-8"), '{"packs":3}')
            self.assertEqual((data / "notebook.json").read_text(encoding="utf-8"), '{"turns":12}')
            self.assertEqual((data / "friendship.json").read_text(encoding="utf-8"), '{"pairs":{}}')
            self.assertEqual(backup_file.read_text(encoding="utf-8"), '{"v":1}')

    def test_handle_pet_and_settings_route_user_plugins(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            plugin_dir = root / "plugins" / "my-pat"
            plugin_dir.mkdir(parents=True)
            (plugin_dir / "plugin.js").write_text("export default {}", encoding="utf-8")
            inst = _make_stub_app(root)
            inst.settings_web = object()
            sent_settings: list[str] = []

            with mock.patch.object(linux_app, "eval_js", side_effect=lambda _wv, code: sent_settings.append(code)):
                inst.handle_pet({"scanPlugins": True})
                inst.handle_pet({"pluginStore": '{"ok":true}'})
                inst.handle_pet({"pluginRestore": True})
                inst.handle_pet({"userPluginView": '{"items":[]}'})
                inst.handle_pet({"pluginUI": {"op": "menu", "entries": []}})
                inst.handle_pet({"pluginCharacter": "deepseek"})

                inst.handle_settings({"cmd": "userPlugins", "op": "folder"})
                inst.handle_settings({"cmd": "userPlugins", "op": "guide"})
                inst.handle_settings({"cmd": "userPlugins", "op": "toggle", "id": "my-pat"})

            self.assertTrue(any(c.startswith("setPlugins(") for c in inst.js_calls))
            self.assertEqual((root / "plugins-state.json").read_text(encoding="utf-8"), '{"ok":true}')
            self.assertTrue(any(c.startswith("restorePlugins(") for c in inst.js_calls))
            self.assertTrue(any(c.startswith("setUserPlugins(") for c in sent_settings))
            inst.plugin_panels.handle.assert_called_once_with({"op": "menu", "entries": []})
            inst.switch_to.assert_called_once_with("deepseek", why="plugin")
            inst._open_external.assert_any_call(str(root / "plugins"))
            inst._open_external.assert_any_call(str(root / "web" / "插件开发.md"))
            self.assertTrue(any(c.startswith("userPluginCommand(") for c in inst.js_calls))

    def test_edge_dock_interact_setting_is_saved_and_sent_to_every_pet(self):
        with tempfile.TemporaryDirectory() as td:
            inst = _make_stub_app(Path(td))
            self.assertTrue(inst.edge_dock_interact)
            inst.handle_settings({"cmd": "set", "key": "edgeDockInteract", "value": False})
            self.assertFalse(inst.edge_dock_interact)
            self.assertIn("setEdgeDockInteract(false)", inst.js_calls)
            self.assertIn("setEdgeDockInteract(false)", inst.companion_look_js)

    def test_closed_companion_is_no_longer_counted_as_tucked(self):
        with tempfile.TemporaryDirectory() as td:
            inst = _make_stub_app(Path(td))
            comp = types.SimpleNamespace(id="c1")
            inst.companions, inst.leaving_companions = {"c1": comp}, [comp]
            inst.companion_closed(comp)
            self.assertTrue(any('setCompanionTucked("c1", false)' in c for c in inst.js_calls))


class FestivalAndCommunitySkinTests(unittest.TestCase):
    def test_gather_label_refreshes_tray_only_on_change_and_shows_in_menu(self):
        with tempfile.TemporaryDirectory() as td:
            inst = _make_stub_app(Path(td))
            inst.handle_companion_message({"gatherLabel": "🎄 圣诞集合！"})
            self.assertEqual(inst.gather_label, "🎄 圣诞集合！")
            inst.tray.refresh_menu.assert_called_once()

            inst.handle_companion_message({"gatherLabel": "🎄 圣诞集合！"})
            inst.tray.refresh_menu.assert_called_once()

            with (
                mock.patch.object(linux_app, "Gtk", _FakeGtk),
                mock.patch.object(linux_app.lang, "current", return_value="zh-Hans"),
            ):
                menu = inst.build_menu()
            labels = [it.label for it in menu.items]
            self.assertIn("🎄 圣诞集合！", labels)

            # Minimal stub without gather_label attribute should still fall back cleanly
            delattr(inst, "gather_label")
            with (
                mock.patch.object(linux_app, "Gtk", _FakeGtk),
                mock.patch.object(linux_app.lang, "current", return_value="zh-Hans"),
            ):
                menu2 = inst.build_menu()
            self.assertIn("集合！", [it.label for it in menu2.items])

    def test_load_characters_borrows_fest_poses_and_lists_community_skin(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            chars = root / "characters"
            base = chars / "gemini"
            skin = chars / "gemini-winter"
            ds = chars / "deepseek"
            base.mkdir(parents=True)
            skin.mkdir(parents=True)
            ds.mkdir(parents=True)
            (base / "character.json").write_text(json.dumps({"name": "Gemini", "outfit": "原版"}), encoding="utf-8")
            (base / "idle.webp").write_bytes(b"base-idle")
            (base / "fest_christmas.webp").write_bytes(b"base-fest")
            (ds / "character.json").write_text(json.dumps({"name": "DeepSeek", "outfit": "原版"}), encoding="utf-8")
            (ds / "idle.webp").write_bytes(b"ds-idle")
            (skin / "character.json").write_text(
                json.dumps({"skinOf": "gemini", "skinName": "贺岁冬装（社区创作）"}),
                encoding="utf-8",
            )
            (skin / "idle.webp").write_bytes(b"skin-idle")

            inst = _make_stub_app(root)
            inst.config.set("skins", {"gemini": "gemini-winter"})
            inst.linux_apps_map = {}
            inst.follow_event_gen = 0
            inst.load_characters()

            manifest = json.loads(inst.manifest_json)
            g = manifest["characters"]["gemini"]
            self.assertEqual(g["skin"], "gemini-winter")
            self.assertIn("fest_christmas", g["festPoses"])
            self.assertEqual(inst.skin_choices["gemini"], [("gemini-winter", "贺岁冬装（社区创作）")])

            with (
                mock.patch.object(linux_app, "Gtk", _FakeGtk),
                mock.patch.object(linux_app.lang, "current", return_value="zh-Hans"),
            ):
                menu = inst.build_menu()
            sw_item = next(it for it in menu.items if it.label == "换角色")
            gem_item = next(it for it in sw_item.submenu.items if it.label == "Gemini")
            self.assertIn("贺岁冬装（社区创作）", [it.label for it in gem_item.submenu.items])


class CardsCommunityAndEscapeTests(unittest.TestCase):
    def test_cards_payload_community_local(self):
        with tempfile.TemporaryDirectory() as td:
            inst = _make_stub_app(Path(td))
            with mock.patch.dict(os.environ, {"CROSSPET_COMMUNITY_LOCAL": "http://127.0.0.1:9999"}):
                inst.cards_test = False
                self.assertEqual(inst.cards_payload().get("communityLocal"), "http://127.0.0.1:9999")
                inst.cards_test = True
                self.assertNotIn("communityLocal", inst.cards_payload())

    def test_cards_focus_escape_and_adopt_save_prefix(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            inst = _make_stub_app(root)
            fake_win = _FakeWindow()
            fake_web = _FakeWebView()
            timeouts: list[tuple[int, object]] = []
            idles: list[object] = []
            evals: list[str] = []

            with (
                mock.patch.object(linux_app, "Gtk", _FakeGtk),
                mock.patch("app.linux.app_settings.create_webview", return_value=fake_web),
                mock.patch.object(linux_app.GLib, "timeout_add", side_effect=lambda ms, fn: (timeouts.append((ms, fn)), 1)[1]),
                mock.patch.object(linux_app.GLib, "idle_add", side_effect=lambda fn: (idles.append(fn), 1)[1]),
                mock.patch.object(linux_app, "eval_js", side_effect=lambda _wv, code, *_a: evals.append(code)),
            ):
                inst.show_cards(test=False)
                self.assertIn("notify::is-active", inst.cards_win.handlers)
                self.assertIn("key-press-event", inst.cards_win.handlers)

                # Active window triggers idle focus restore
                inst.cards_win.active = True
                inst.cards_win.emit("notify::is-active", None)
                self.assertEqual(len(idles), 1)
                idles[0]()
                self.assertEqual(fake_web.focused, 1)

                # Inactive window skips grab_focus
                inst.cards_win.active = False
                inst._focus_cards_web()
                self.assertEqual(fake_web.focused, 1)

                # Escape forwards shellEscape() and returns False
                ev_esc = types.SimpleNamespace(keyval=linux_app.Gdk.KEY_Escape)
                ev_other = types.SimpleNamespace(keyval=linux_app.Gdk.KEY_a)
                self.assertFalse(inst._on_cards_key_press(inst.cards_win, ev_other))
                self.assertEqual(evals, [])
                self.assertFalse(inst._on_cards_key_press(inst.cards_win, ev_esc))
                self.assertEqual(evals, ["typeof shellEscape === 'function' && shellEscape()"])

                # cardsFocus schedules delayed focus restore
                inst.handle_cards({"cardsFocus": True})
                self.assertTrue(any(ms == 100 for ms, _ in timeouts))

                # cardsReady includes adoptSave(...) when save-stamp.json exists
                (root / "save-stamp.json").write_text(json.dumps({"id": "stamp-42"}), encoding="utf-8")
                evals.clear()
                inst.handle_cards({"cardsReady": True})
                self.assertEqual(len(evals), 1)
                self.assertIn("adoptSave(", evals[0])
                self.assertIn("stamp-42", evals[0])
                self.assertIn("restoreCards(", evals[0])


class SaveImportAndWindowDestroyTests(unittest.TestCase):
    def test_open_secondary_calls_on_close_once_on_delete_and_destroy(self):
        with tempfile.TemporaryDirectory() as td:
            inst = _make_stub_app(Path(td))
            closed = []
            with (
                mock.patch.object(linux_app, "Gtk", _FakeGtk),
                mock.patch("app.linux.app_settings.create_webview", return_value=_FakeWebView()),
            ):
                win, _wv = inst._open_secondary(
                    "测试", "crosspet-test", 400, 300, "web/cards.html", "test",
                    lambda _m: None, lambda _w: None, lambda: closed.append(True),
                )
            win.emit("delete-event", None)
            win.destroy()
            self.assertEqual(len(closed), 1)

    def test_import_save_clears_cards_window_and_blocks_stale_writes(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            inst = _make_stub_app(root)
            inst.settings_web = object()
            stub_cards = mock.Mock()
            inst.cards_win = stub_cards
            inst.cards_web = object()
            evals: list[str] = []

            save_payload = {
                "format": "crosspet-save",
                "version": 1,
                "appVersion": "1.4.5",
                "names": {"gemini": "小咪"},
                "skins": {"gemini": "gemini-winter"},
                "notebook": {"turns": 7},
                "cards": {"dust": 99},
                "friendship": {"pairs": {}},
            }

            with (
                mock.patch.object(linux_app, "eval_js", side_effect=lambda _wv, code, *_a: evals.append(code)),
            ):
                inst.import_save(save_payload)

            stub_cards.destroy.assert_called_once()
            self.assertIsNone(inst.cards_win)
            self.assertIsNone(inst.cards_web)
            self.assertTrue(inst.importing_save)
            inst.close_notebook.assert_called_once_with(animated=False)
            inst.surface.reload.assert_called_once()
            self.assertTrue(any('saveDone({"ok": true' in c for c in evals))

            # Verify stale writes to save files are ignored while importing_save is True
            before_cards = (root / "cards.json").read_text(encoding="utf-8")
            inst._save_json_file(inst.cards_file, {"dust": 0})
            self.assertEqual((root / "cards.json").read_text(encoding="utf-8"), before_cards)
            self.assertEqual(json.loads(before_cards), {"dust": 99})
            self.assertEqual(inst.config.get_dict("names"), {"gemini": "小咪"})
            self.assertTrue(linux_save_file.SaveFile(root).backups.is_dir())


if __name__ == "__main__":
    unittest.main()

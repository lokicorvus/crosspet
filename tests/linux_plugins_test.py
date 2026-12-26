"""不用图形环境，直接测试 Linux 正式插件通道与临时数据目录。"""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock

from app.linux import user_plugins


class UserPluginTests(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.app = Mock(root=Path(root.name), version="test", character_ids=["gpt"])
        self.evaluate = Mock()
        self.folder = self.app.root / "plugins"
        self.folder.mkdir()

    def pet(self, **body):
        return user_plugins.handle_pet(self.app, body, self.evaluate)

    def test_scan_and_recovery(self):
        script = self.folder / "demo" / "plugin.js"
        script.parent.mkdir()
        script.write_text("// example")
        (self.folder / "alias").symlink_to(script.parent)
        (self.folder / "second").mkdir()
        (self.folder / "second" / "plugin.js").symlink_to(script)
        self.assertTrue(self.pet(scanPlugins=True))
        reply = self.app.js.call_args.args[0]
        self.assertIn(script.as_uri(), reply)
        self.assertNotIn("alias", reply)
        self.assertNotIn("second", reply)
        (self.folder / ".disabled").touch()
        self.pet(scanPlugins=True)
        self.app.js.assert_called_with('setPlugins([], "test", true)')

    def test_state_backup_is_verbatim(self):
        """启用名单和插件数据另存一份，原样写、原样交回；没有就给 null"""
        self.assertEqual(user_plugins.restore_code(self.app.root), "restorePlugins(null)")
        text = '{"v":1,"rev":2,"enabled":["demo"],"data":{"demo":{"values":{"n":"台词\\n"}}}}'
        self.assertTrue(self.pet(pluginStore=text))
        self.assertEqual((self.app.root / "plugins-state.json").read_text(encoding="utf-8"), text)
        self.assertEqual(user_plugins.restore_code(self.app.root), f"restorePlugins({json.dumps(text)})")
        self.assertEqual(list(self.folder.iterdir()), [])
        self.assertTrue(self.pet(pluginRestore=True))
        self.app.js.assert_called_with(f"restorePlugins({json.dumps(text)})")
        # 有但读不到：说读不到，不能说成没有
        (self.app.root / "plugins-state.json").unlink()
        (self.app.root / "plugins-state.json").mkdir()
        self.assertEqual(user_plugins.restore_code(self.app.root), "restorePlugins(false)")

    def test_settings_messages_preserve_text(self):
        value = 'a"b\n台词'
        msg = dict(cmd="userPlugins", op="config", id="demo", key="text", value=value)
        user_plugins.handle_settings(self.app, msg)
        self.app.js.assert_called_once_with(f"userPluginCommand({json.dumps(msg)})")
        self.assertTrue(self.pet(userPluginView=value))
        self.evaluate.assert_called_once_with(self.app.settings_web, f"setUserPlugins({json.dumps(value)})")
        user_plugins.handle_settings(self.app, dict(op="folder"))
        self.app._open_external.assert_called_with(str(self.folder))
        user_plugins.handle_settings(self.app, dict(op="guide"))
        self.app._open_external.assert_called_with(str(self.app.root / "web" / "插件开发.md"))

    def test_character_request_and_fallthrough(self):
        self.assertFalse(self.pet(taskDone=True))
        self.assertFalse(self.pet(pluginCharacter="unknown"))
        self.assertTrue(self.pet(pluginCharacter="gpt"))
        self.app.switch_to.assert_called_once_with("gpt", why="plugin")
        self.app.push_settings.assert_called_once()

    def test_panel_menu_and_lifecycle(self):
        from types import SimpleNamespace
        controllers = []

        def open_window(title, kind, width, height, path, channel, send, load, close):
            win = SimpleNamespace(show=Mock(), present=Mock(), destroy=Mock())
            self.assertEqual((path, channel), ("web/plugin-panel.html", "pluginPanel"))
            controllers.append((win, send, load, close))
            return win, Mock()
        self.app._open_secondary.side_effect = open_window
        panels = user_plugins.PluginPanels(self.app, self.evaluate)
        self.app.plugin_panels = panels
        self.pet(pluginUI={"op":"menu", "entries":[{"key":"one", "label":"Test", "group":"G"},
                                                  {"key":"two", "label":"Flat"}]})
        self.assertEqual(panels.entries, [("one","Test","G"), ("two","Flat","")])
        self.app.tray.refresh_menu.assert_called_once()
        model = {"op":"open", "token":"t1", "title":"Test", "view":{"revision":1}}
        self.pet(pluginUI=model)
        self.pet(pluginUI={"op":"focus","token":"t1"})
        self.assertEqual(len(controllers), 1)
        win, send, load, close = controllers[0]
        win.present.assert_called_once()
        panels.handle(dict(model, op="update", view={"revision":2}))
        self.evaluate.assert_not_called()
        web = Mock()
        load(web)
        self.evaluate.assert_called_once_with(web, 'renderPanel({"revision": 2})')
        send({"action":"add","value":"sample","token":"other"})
        msg = self.app.js.call_args.args[0]
        self.assertEqual(json.loads(msg[len("pluginUIMessage("):-1])["token"],"t1")
        close()
        self.assertFalse(panels.windows)
        self.app.js.reset_mock()
        send({"action":"late"})
        self.app.js.assert_not_called()
        panels.handle(dict(model,op="update"))
        self.assertFalse(panels.windows)
        panels.handle(model)
        panels.reset()
        controllers[1][0].destroy.assert_called_once()
        self.assertFalse(panels.windows)
        self.assertFalse(panels.entries)

    def test_menu_grouping(self):
        from types import SimpleNamespace
        panels = user_plugins.PluginPanels(self.app, self.evaluate)
        panels.entries = [("one", "调试", "G"), ("two", "动作", "G"), ("three", "平铺", "")]
        class Item:
            def __init__(self, label): self.label = label; self.sub = None
            def set_submenu(self, m): self.sub = m
            def connect(self, *a): pass
        class Menu:
            def __init__(self): self.items = []
            def append(self, x): self.items.append(x)
        root = Menu()
        panels.append_menu(root, SimpleNamespace(MenuItem=Item, Menu=Menu))
        group = root.items[0]
        self.assertEqual(group.label, "插件")
        self.assertEqual([i.label for i in group.sub.items], ["G", "平铺"])
        self.assertEqual([i.label for i in group.sub.items[0].sub.items], ["调试", "动作"])

    def test_panel_local_assets(self):
        folder = self.folder / "demo" / "assets"
        folder.mkdir(parents=True)
        (folder / "test.png").write_bytes(b"abc")
        (folder / "big.png").write_bytes(b"x" * 262145)
        (folder / "link.png").symlink_to(folder / "test.png")
        blocks = [{"type":"image", "file":"plugins/demo/assets/" + name, "data":"untrusted"}
                  for name in ("test.png", "big.png", "link.png", "../test.png", "fake.svg", "missing.webp")]
        panels = user_plugins.PluginPanels(self.app, self.evaluate)
        panels.handle({"op":"update", "token":"t1", "view":{"blocks":blocks}})
        self.assertEqual(blocks[0]["data"], "YWJj")
        self.assertTrue(all("data" not in b for b in blocks[1:]))

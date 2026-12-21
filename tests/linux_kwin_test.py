"""KWin event bridge regressions. Never load scripts into the test runner's desktop."""

import contextlib
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.linux import kwin, main, wm  # noqa: E402


class KWinBackendTests(unittest.TestCase):
    @mock.patch.dict(os.environ, CROSSPET_KWIN_SCRIPT="1")
    @mock.patch.object(kwin, "KWinWatcher")
    @mock.patch.object(wm.WMBackend, "monitors")
    def test_focus_and_fullscreen_on_mixed_scale_monitors(self, monitors, watcher):
        monitors.return_value = [
            wm.MonitorRect("panel", 0, 0, 1440, 900, 0, 0, 1440, 900),
            wm.MonitorRect("panel#1", -1200, 0, 1200, 800, -1200, 0, 1200, 800, scale=2),
        ]
        backend = wm.KWinBackend()
        events = []
        backend.start_events(events.append)
        update = watcher.call_args.args[0]
        data = dict(app="ChatGPT", instance="codex", x=0, y=0, output="eDP-1", title="private")
        update(data)
        update(data)
        self.assertEqual(backend.active_window().identifiers, ["chatgpt", "codex"])
        self.assertEqual(backend.info()["activeWindow"]["title"], "")
        self.assertFalse(backend.is_fullscreen_on("panel"))
        update(dict(data, fullscreen=True))
        self.assertTrue(backend.is_fullscreen_on("panel"))
        update(dict(data, fullscreen=True, output="DP-2", x=-1200))
        self.assertFalse(backend.is_fullscreen_on("panel"))
        self.assertTrue(backend.is_fullscreen_on("panel#1"))
        update(None)
        self.assertIsNone(backend.active_window())
        self.assertEqual(events, ["activewindow", "fullscreen", "fullscreen", "activewindow"])
        backend.stop()
        backend.stop()
        watcher.return_value.stop.assert_called_once()

    @mock.patch.dict(os.environ, CROSSPET_KWIN_SCRIPT="0")
    @mock.patch.object(kwin, "KWinWatcher")
    def test_disabled_does_not_contact_kwin(self, watcher):
        backend = wm.KWinBackend()
        backend.start_events(mock.Mock())
        self.assertEqual(backend.info()["kwinScript"], "disabled")
        self.assertIsNone(backend.active_window())
        watcher.assert_not_called()

    @mock.patch.object(main, "detect_wm_backend", return_value=wm.KWinBackend())
    @mock.patch.object(main, "send_control_command")
    def test_probe_reuses_running_app_or_falls_back_without_starting(self, send, detect):
        for status in ("running", "not-running"):
            send.return_value = {"info": {"kwinScript": status}} if status == "running" else None
            with contextlib.redirect_stdout(io.StringIO()) as out:
                self.assertEqual(main.main(["--wm-info"]), 0)
            self.assertEqual(json.loads(out.getvalue())["kwinScript"], status)
            send.assert_called_with("wm-info")


class KWinWatcherTests(unittest.TestCase):
    def setUp(self):
        with mock.patch.object(kwin.Gio, "bus_watch_name", return_value=17):
            self.update = mock.Mock()
            self.watcher = kwin.KWinWatcher(self.update)
        self.bus = mock.Mock()
        self.bus.get_unique_name.return_value = ":1.42"

    def test_reclaim_temporary_script_and_accept_only_kwin(self):
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(kwin.GLib, "get_user_runtime_dir", return_value=tmp):
            def call(_owner, _path, _iface, method, args, *_):
                if method == "loadScript":
                    path = Path(args.unpack()[0])
                    self.assertIn('const crosspetBus = ":1.42"', path.read_text(encoding="utf-8"))
                return mock.Mock(unpack=lambda: {"isScriptLoaded": (True,), "loadScript": (9,)}.get(method, ()))

            self.bus.call_sync.side_effect = call
            self.watcher._appeared(self.bus, "org.kde.KWin", ":1.5")
            self.assertEqual(list(Path(tmp).iterdir()), [])
        invoke = mock.Mock()
        params = kwin.GLib.Variant("(s)", ('{"app":"chatgpt"}',))
        self.watcher._changed(self.bus, ":1.2", None, None, None, params, invoke)
        invoke.return_dbus_error.assert_called_once()
        self.update.assert_not_called()
        self.watcher._changed(self.bus, ":1.5", None, None, None, params, invoke)
        self.update.assert_called_once_with({"app": "chatgpt"})
        self.assertEqual(self.watcher.status, "running")
        with mock.patch.object(kwin.Gio, "bus_unwatch_name") as unwatch:
            self.watcher.stop()
            unwatch.assert_called_once_with(17)
        methods = [c.args[3] for c in self.bus.call_sync.call_args_list]
        self.assertEqual(methods, ["isScriptLoaded", "unloadScript", "loadScript", "run", "unloadScript"])
        self.bus.unregister_object.assert_called_once()

    @mock.patch.object(kwin, "app_log")
    def test_missing_interface_and_owner_disappearance(self, log):
        self.bus.call_sync.side_effect = kwin.GLib.Error("unknown interface")
        self.watcher._appeared(self.bus, "org.kde.KWin", ":1.5")
        log.assert_called_once()
        self.assertEqual(self.watcher.status, "unavailable")
        self.watcher._vanished(self.bus, "org.kde.KWin")
        self.update.assert_called_once_with(None)
        self.bus.unregister_object.assert_called_once()


if __name__ == "__main__":
    unittest.main()

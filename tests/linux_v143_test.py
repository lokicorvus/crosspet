"""Unit tests for CrossPet Linux v1.4.3 port sync features."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import types
import unittest
from pathlib import Path
from unittest import mock

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))

from app.linux import app as linux_app  # noqa: E402
from app.linux import companion as linux_companion  # noqa: E402
from app.linux import desktop_apps, lang, paths, placement, tray  # noqa: E402
from app.linux.placement import Rect  # noqa: E402


class TaskSoundTests(unittest.TestCase):
    def test_task_sounds_require_individual_switch_and_visible_pet(self):
        app = types.SimpleNamespace(ready=True, pause_real_events=False, concealed=False, screens_asleep=False,
                                    config=mock.Mock(), play_task_sound=mock.Mock())
        for enabled, hidden, paused, asleep in [(False, False, False, False), (True, True, False, False),
                                                (True, False, True, False), (True, False, False, True)]:
            app.config.get_bool.return_value = enabled
            app.concealed, app.pause_real_events, app.screens_asleep = hidden, paused, asleep
            linux_app.CrossPetApp.handle_pet(app, {"taskDone": True})
            linux_app.CrossPetApp.handle_pet(app, {"taskAsk": True})
            app.play_task_sound.assert_not_called()
        app.screens_asleep = False
        for setting, asking in (("askSound", True), ("taskSound", False)):
            app.config.get_bool.side_effect = lambda key, default: key == setting
            app.play_task_sound.reset_mock()
            linux_app.CrossPetApp.handle_pet(app, {"taskDone": True})
            linux_app.CrossPetApp.handle_pet(app, {"taskAsk": True})
            app.play_task_sound.assert_called_once_with(asking)


class SettingsPreviewTests(unittest.TestCase):
    def test_preview_uses_only_visible_settings(self):
        app = types.SimpleNamespace(layer_mode="normal", settings_win=None)
        layer = linux_app.CrossPetApp.effective_layer
        self.assertEqual(layer(app), "bottom")
        app.settings_win = types.SimpleNamespace(get_mapped=lambda: True)
        self.assertEqual(layer(app), "overlay")
        app.settings_win.get_mapped = lambda: False
        self.assertEqual(layer(app), "bottom")
        self.assertEqual(app.layer_mode, "normal")


class GatherPlacementV143Tests(unittest.TestCase):
    def test_side_shares_and_core_rect_match_upstream(self):
        self.assertEqual(placement.SIDE_SHARES, (0.0, 0.065, 0.12, 0.16, 0.19))
        r = Rect(100.0, 200.0, 200.0, 362.0)
        c = placement.core_rect(r)
        self.assertAlmostEqual(c.x, 100.0 + 200.0 * 0.19)
        self.assertAlmostEqual(c.w, 200.0 * (1.0 - 2.0 * 0.19))

    def test_exhaustive_9_pets_at_2560x1600_never_overlap(self):
        vf = Rect(0.0, 0.0, 2560.0, 1600.0)
        w, h = 624.0, 869.0
        checked = 0
        for mx in range(0, int(vf.w - w) + 1, 20):
            for my in range(0, int(vf.h - h) + 1, 20):
                checked += 1
                main = Rect(float(mx), float(my), w, h)
                slots = placement.companion_slots(main, 8, w, h, vf)
                self.assertEqual(len(slots), 8)
                main_core = placement.core_rect(main)
                for i, s in enumerate(slots):
                    self.assertGreaterEqual(s.min_x, vf.min_x - 0.01)
                    self.assertLessEqual(s.max_x, vf.max_x + 0.01)
                    self.assertGreaterEqual(s.min_y, vf.min_y - 0.01)
                    self.assertLessEqual(s.max_y, vf.max_y + 0.01)
                    self.assertFalse(placement.core_rect(s).intersects(main_core, inset=0.5), (mx, my, i))
                    for j in range(i + 1, len(slots)):
                        self.assertFalse(
                            placement.core_rect(s).intersects(placement.core_rect(slots[j]), inset=0.5),
                            (mx, my, i, j),
                        )
        self.assertGreater(checked, 3000)

    # #85：同一块屏幕 10 只，上下再压着头顶空白；一只一只放（真实集合的放法）也不叠
    def test_10_pets_at_2560x1600_rarely_overlap(self):
        vf = Rect(0.0, 0.0, 2560.0, 1600.0)
        w, h = 624.0, 869.0

        def overlaps(main, slots):
            cores = [placement.core_rect(r, tight=True) for r in [main] + slots]
            return any(a.intersects(b, inset=0.5) for i, a in enumerate(cores) for b in cores[:i])

        bad = total = 0
        for mx in range(0, int(vf.w - w) + 1, 20):
            for my in range(0, int(vf.h - h) + 1, 20):
                total += 1
                main = Rect(float(mx), float(my), w, h)
                bad += overlaps(main, placement.companion_slots(main, 9, w, h, vf))
        self.assertLess(bad * 33, total, f"{bad} / {total}")

        main = Rect(146.0, 694.0, w, h)
        placed = []
        for _ in range(9):
            placed.append(placement.companion_pick(main, placed, None, 9, w, h, vf))
        self.assertFalse(overlaps(main, placed))

    def test_edge_flush_fallback_avoids_wasting_half_columns(self):
        vf = Rect(0.0, 0.0, 1400.0, 400.0)
        main = Rect(300.0, 20.0, 260.0, 362.0)
        slots = placement.companion_slots(main, 4, 260.0, 362.0, vf)
        self.assertEqual(len(slots), 4)
        for i, s in enumerate(slots):
            self.assertFalse(placement.core_rect(s).intersects(placement.core_rect(main), inset=0.5))
            for j in range(i + 1, len(slots)):
                self.assertFalse(placement.core_rect(s).intersects(placement.core_rect(slots[j]), inset=0.5))


class MinimaxCnRecognitionTests(unittest.TestCase):
    def test_apps_json_and_host_app_recognize_minimax_cn(self):
        apps_map = json.loads((REPO / "app" / "linux" / "apps.json").read_text(encoding="utf-8"))
        for key in ("com.minimax.agent.cn", "minimax-code-cn", "minimax code cn"):
            self.assertEqual(apps_map.get(key), "minimax")

        inst = object.__new__(linux_app.CrossPetApp)
        inst.app_to_character = {k.lower(): v for k, v in apps_map.items()}
        for ident in ("com.minimax.agent.cn", "Minimax-Code-CN", "MiniMax Code CN"):
            self.assertEqual(inst.host_app(ident), "minimax")
            self.assertEqual(inst.client_of(ident), "minimax")


class DesktopAppsTests(unittest.TestCase):
    def test_click_counter_interval_distance_and_reset(self):
        cc = desktop_apps.ClickCounter(interval=0.4, max_dist=16.0)
        self.assertEqual(cc.record(100.0, 100.0, now=1.0), 1)
        self.assertEqual(cc.record(108.0, 105.0, now=1.25), 2)
        self.assertEqual(cc.record(108.0, 105.0, now=1.35), 3)
        cc.reset()
        self.assertEqual(cc.record(108.0, 105.0, now=1.40), 1)
        # Too far apart
        self.assertEqual(cc.record(150.0, 105.0, now=1.50), 1)
        # Too slow
        self.assertEqual(cc.record(150.0, 105.0, now=2.10), 1)

    def test_candidate_idents_resolution_and_cli_exclusions(self):
        apps_map = json.loads((REPO / "app" / "linux" / "apps.json").read_text(encoding="utf-8"))
        inst = object.__new__(linux_app.CrossPetApp)
        inst.app_to_character = {k.lower(): v for k, v in apps_map.items()}

        # Client-owned pet: Claude on Cursor resolves Cursor apps, not Claude
        cands = desktop_apps.candidate_idents("claude", "cursor", inst.app_to_character, inst.client_of, inst.host_app)
        self.assertIn("cursor", cands)
        self.assertIn("com.todesktop.230313mzl4w4u92", cands)
        self.assertNotIn("claude-desktop", cands)
        self.assertNotIn("cursor-url-handler", cands)

        # Codex prioritized over ChatGPT
        gpt_cands = desktop_apps.candidate_idents("gpt", "codex", inst.app_to_character, inst.client_of, inst.host_app)
        self.assertLess(gpt_cands.index("codex"), gpt_cands.index("chatgpt"))

        # claude-cli has no desktop window
        self.assertEqual(
            desktop_apps.candidate_idents("claude", "claude-cli", inst.app_to_character, inst.client_of, inst.host_app),
            [],
        )

        # GLM 自己没有桌面应用：没有客户端归属时开 ZCode；通义自己的应用排在 Qoder 前面
        def idle(who):
            return desktop_apps.candidate_idents(
                who, None, inst.app_to_character, inst.client_of, inst.host_app, inst.HOST_DEFAULTS
            )

        self.assertIn("zcode", idle("glm"))
        self.assertNotIn("cursor", idle("glm"))
        self.assertLess(idle("qwen").index("qwen"), idle("qwen").index("qoder"))

        # Antigravity excludes CLI-only 'agy'
        agy_cands = desktop_apps.candidate_idents("gemini", None, inst.app_to_character, inst.client_of, inst.host_app)
        self.assertIn("antigravity", agy_cands)
        self.assertNotIn("agy", agy_cands)
        self.assertNotIn("codex", desktop_apps.DESKTOP_BINARIES)
        self.assertNotIn("claude", desktop_apps.DESKTOP_BINARIES)

    def test_parse_and_find_desktop_entry(self):
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            (d / "broken.desktop").write_text("[Desktop Entry]\nType=Application\nHidden=true\nExec=cursor\n", encoding="utf-8")
            (d / "cursor-url-handler.desktop").write_text(
                "[Desktop Entry]\nType=Application\nName=Cursor URL\nExec=/opt/cursor/cursor --open-url %U\nNoDisplay=true\n",
                encoding="utf-8",
            )
            (d / "cursor.desktop").write_text(
                "[Desktop Entry]\nType=Application\nName=Cursor\nStartupWMClass=Cursor\nExec=env FOO=1 /opt/cursor/cursor %F\n",
                encoding="utf-8",
            )
            (d / "minimax-cn.desktop").write_text(
                "[Desktop Entry]\nType=Application\nName=MiniMax Code\nStartupWMClass=com.minimax.agent.cn\nExec=flatpak run com.minimax.agent.cn %u\n",
                encoding="utf-8",
            )

            self.assertIsNone(desktop_apps.parse_desktop_file(d / "broken.desktop"))
            entry = desktop_apps.find_desktop_entry(["cursor"], search_dirs=[d])
            self.assertIsNotNone(entry)
            assert entry is not None
            self.assertEqual(entry.desktop_id, "cursor")
            self.assertEqual(entry.exec_bin, "cursor")
            self.assertEqual(desktop_apps.exec_argv(entry.exec_line), ["env", "FOO=1", "/opt/cursor/cursor"])

            mm = desktop_apps.find_desktop_entry(["com.minimax.agent.cn"], search_dirs=[d])
            self.assertIsNotNone(mm)
            assert mm is not None
            self.assertEqual(mm.desktop_id, "minimax-cn")
            self.assertEqual(mm.exec_bin, "com.minimax.agent.cn")

    def test_focus_running_window_across_wms(self):
        # Hyprland
        hypr_clients = json.dumps([{"class": "Cursor", "initialClass": "cursor", "address": "0xabc", "mapped": True}])
        with mock.patch("app.linux.desktop_apps._run_cmd", side_effect=[(0, hypr_clients), (0, "ok")]) as run_mock:
            ok, target = desktop_apps.focus_running_window("hyprland", ["cursor"])
            self.assertTrue(ok)
            self.assertEqual(target, "Cursor")
            self.assertEqual(run_mock.call_args_list[1].args[0], ["hyprctl", "dispatch", "focuswindow", "address:0xabc"])

        # Sway
        sway_tree = json.dumps(
            {
                "id": 1,
                "nodes": [
                    {
                        "id": 42,
                        "app_id": None,
                        "window_properties": {"class": "Qoder-CN"},
                        "nodes": [],
                        "floating_nodes": [],
                    }
                ],
                "floating_nodes": [],
            }
        )
        with mock.patch("app.linux.desktop_apps._run_cmd", side_effect=[(0, sway_tree), (0, "")]) as run_mock:
            ok, target = desktop_apps.focus_running_window("sway", ["qoder"], is_qoder_fn=linux_app.CrossPetApp.is_qoder)
            self.assertTrue(ok)
            self.assertEqual(target, "con_id=42")
            self.assertEqual(run_mock.call_args_list[1].args[0], ["swaymsg", "[con_id=42]", "focus"])

        # X11 wmctrl
        wmctrl_out = "0x01200003  0 cursor.Cursor  host Cursor - Project\n"
        with (
            mock.patch("shutil.which", side_effect=lambda b: "/usr/bin/wmctrl" if b == "wmctrl" else None),
            mock.patch("app.linux.desktop_apps._run_cmd", side_effect=[(0, wmctrl_out), (0, "")]) as run_mock,
        ):
            ok, target = desktop_apps.focus_running_window("x11", ["cursor"])
            self.assertTrue(ok)
            self.assertEqual(target, "cursor.Cursor")
            self.assertEqual(run_mock.call_args_list[1].args[0], ["wmctrl", "-i", "-a", "0x01200003"])

        # KWin with kdotool
        with (
            mock.patch("shutil.which", side_effect=lambda b: "/usr/bin/kdotool" if b == "kdotool" else None),
            mock.patch("app.linux.desktop_apps._run_cmd", side_effect=[(0, "win-99\n"), (0, "")]) as run_mock,
        ):
            ok, target = desktop_apps.focus_running_window("kwin", ["cursor"])
            self.assertTrue(ok)
            self.assertEqual(target, "cursor")
            self.assertEqual(run_mock.call_args_list[1].args[0], ["kdotool", "windowactivate", "win-99"])

    def test_open_desktop_app_results(self):
        apps_map = {"cursor": "cursor"}
        inst = object.__new__(linux_app.CrossPetApp)
        inst.app_to_character = dict(apps_map)

        with mock.patch("app.linux.desktop_apps.focus_running_window", return_value=(True, "Cursor")):
            res = desktop_apps.open_desktop_app("claude", "cursor", "hyprland", apps_map, inst.client_of, inst.host_app)
            self.assertTrue(res.ok)
            self.assertEqual(res.method, "focus")

        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            (d / "cursor.desktop").write_text(
                "[Desktop Entry]\nType=Application\nName=Cursor\nExec=/opt/cursor/cursor\n",
                encoding="utf-8",
            )
            with (
                mock.patch("app.linux.desktop_apps.focus_running_window", return_value=(False, "")),
                mock.patch("app.linux.desktop_apps.launch_desktop_entry", return_value=(True, "")),
            ):
                res = desktop_apps.open_desktop_app(
                    "cursor", None, "wayland", apps_map, inst.client_of, inst.host_app, search_dirs=[d]
                )
                self.assertTrue(res.ok)
                self.assertEqual(res.method, "desktop")

            with (
                mock.patch("app.linux.desktop_apps.focus_running_window", return_value=(False, "")),
                mock.patch("app.linux.desktop_apps.launch_desktop_entry", return_value=(False, "spawn failed")),
            ):
                res = desktop_apps.open_desktop_app(
                    "cursor", None, "wayland", apps_map, inst.client_of, inst.host_app, search_dirs=[d]
                )
                self.assertFalse(res.ok)
                self.assertTrue(res.found)
                self.assertEqual(res.error, "spawn failed")

        with (
            mock.patch("app.linux.desktop_apps.focus_running_window", return_value=(False, "")),
            mock.patch("app.linux.desktop_apps.find_desktop_entry", return_value=None),
            mock.patch("shutil.which", return_value=None),
        ):
            res = desktop_apps.open_desktop_app("cursor", None, "wayland", apps_map, inst.client_of, inst.host_app)
            self.assertFalse(res.ok)
            self.assertFalse(res.found)

    def test_ai_targets_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            for app in ["mail", "cursor", "cursor-url-handler", "my-model", "ollama", "opencode-desktop", "qoder", "opencode-helper"]:
                (folder / f"{app}.desktop").write_text(
                    f"[Desktop Entry]\nType=Application\nName={app}\nExec={app}\n", encoding="utf-8")
            entries = desktop_apps.ai_targets(desktop_apps.installed_apps([folder]), {"my-model"}, {"ollama"})
            self.assertEqual([e.desktop_id for e in entries], ["cursor", "my-model", "ollama", "opencode-desktop", "qoder"])

    def test_open_chosen_app(self):
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            head = "[Desktop Entry]\nType=Application\n"
            (d / "zed.desktop").write_text(head + "Name=Zed\nExec=/opt/zed %F\n", encoding="utf-8")
            (d / "mail.desktop").write_text(head + "Name=Mail\nStartupWMClass=crx_mail\nExec=chrome --app-id=1\n", encoding="utf-8")
            (d / "hidden.desktop").write_text(head + "Name=Hidden\nExec=x\nNoDisplay=true\n", encoding="utf-8")
            self.assertEqual([e.desktop_id for e in desktop_apps.installed_apps([d])], ["mail", "zed"])
            with (
                mock.patch("app.linux.desktop_apps.focus_running_window", return_value=(False, "")) as focus,
                mock.patch("app.linux.desktop_apps.launch_desktop_entry", return_value=(True, "")) as launch,
            ):
                self.assertTrue(desktop_apps.open_chosen_app("mail", "x11", [d]).ok)
                self.assertEqual(focus.call_args.args[1], ["crx_mail"])  # 不拿 chrome 去找，免得切错窗口
                self.assertEqual(launch.call_args.args[0].desktop_id, "mail")
                launch.reset_mock()
                self.assertFalse(desktop_apps.open_chosen_app("gone", "x11", [d]).found)
                launch.assert_not_called()


class AppAndCompanionV143Tests(unittest.TestCase):
    def _make_stub_app(self, tmp: Path) -> linux_app.CrossPetApp:
        inst = object.__new__(linux_app.CrossPetApp)
        inst.root = tmp
        inst.src_root = REPO
        inst.state_dir = tmp / "state"
        inst.state_dir.mkdir(parents=True, exist_ok=True)
        inst.config = paths.ConfigStore(tmp / "config.json")
        inst.version = "1.4.3"
        inst.ready = True
        inst.current_id = "claude"
        inst.character_ids = ["claude", "gpt"]
        inst.skin_choices = {}
        inst.base_outfit = {}
        inst.display_names = {"claude": "Claude"}
        inst.default_names = {"claude": "Claude"}
        inst.accents = {}
        inst.app_to_character = {"cursor": "cursor"}
        inst.codex_note = ""
        inst.integrated = None
        inst.plugin_status = "[]"
        inst.friendship_rows = []
        inst.latest_release = None
        inst.updating = False
        inst.hotkey_failed = False
        inst.user_hidden = False
        inst.hidden_for_fullscreen = False
        inst.egg_allowed = True
        inst.page_gathering = False
        inst.gather_label = ""
        inst.companions = {}
        inst.leaving_companions = []
        inst.settings_win = None
        inst.settings_web = None
        inst.dev_win = None
        inst.dev_web = None
        inst.tray = mock.MagicMock()
        inst.wm = types.SimpleNamespace(name="x11")
        inst.js_calls = []
        inst.js = lambda code, cb=None: inst.js_calls.append(code)
        inst.companions_js = lambda code: None
        inst.push_settings = lambda: None
        inst.set_companion_setting = lambda _k, _v: False
        inst.break_every = lambda _k, d: d
        inst.is_login_autostart = lambda: False
        return inst

    def test_pick_app_uses_native_desktop_id(self):
        with tempfile.TemporaryDirectory() as tmp:
            inst = self._make_stub_app(Path(tmp))
            inst.settings_win = mock.Mock()
            inst.settings_web = None
            other = {"id": "old", "name": "Old"}
            inst.config.set("appTargets", {"gpt": other, "claude": other})
            with (mock.patch.object(linux_app, "Gtk") as gtk,
                  mock.patch.object(linux_app, "installed_apps", return_value=[mock.Mock(desktop_id="other")]) as entries):
                entries.return_value[0].name = "Other"
                dialog = gtk.AppChooserDialog.new_for_content_type.return_value
                def pick(response, app_id):
                    inst.handle_settings({"cmd": "pickApp", "character": "gpt", "path": "ignored"})
                    dialog.get_app_info.return_value.get_id.return_value = app_id
                    dialog.connect.call_args.args[1](dialog, response)
                pick(gtk.ResponseType.CANCEL, "other.desktop")
                pick(gtk.ResponseType.OK, "missing.desktop")
                self.assertEqual(inst.app_targets["gpt"], other)
                pick(gtk.ResponseType.OK, "other.desktop")
                self.assertEqual(inst.app_targets["gpt"], {"id": "other", "name": "Other", "manual": True})
                self.assertEqual(inst.app_targets["claude"], other)

    def test_app_target_per_character(self):
        with tempfile.TemporaryDirectory() as tmp:
            inst = self._make_stub_app(Path(tmp))
            inst.offered_apps = [{"id": "zed", "name": "Zed"}]
            inst.handle_settings({"cmd": "appTarget", "character": "gpt", "app": {"id": "zed", "name": "假名字"}})
            self.assertEqual(inst.app_targets, {"gpt": {"id": "zed", "name": "Zed"}})
            inst.handle_settings({"cmd": "appTarget", "character": "gpt", "app": {"id": "没列过"}})
            inst.handle_settings({"cmd": "appTarget", "character": "nobody", "app": {"id": "zed"}})
            self.assertEqual(inst.app_targets, {"gpt": {"id": "zed", "name": "Zed"}})
            ok = desktop_apps.OpenAppResult(ok=True, found=True, method="focus", target="zed")

            class NowThread:
                def __init__(self, target=None, **_kw):
                    self.start = target

            with (
                mock.patch.object(linux_app.threading, "Thread", NowThread),
                mock.patch.object(linux_app, "open_chosen_app", return_value=ok) as chosen,
                mock.patch.object(linux_app, "open_linux_desktop_app", return_value=ok) as auto,
            ):
                inst.open_desktop_app("gpt", "claude-cli", inst.js)
                chosen.assert_called_once_with("zed", "x11")
                auto.assert_not_called()
                inst.open_desktop_app("claude", None, inst.js)
                auto.assert_called_once()
            inst.handle_settings({"cmd": "appTarget", "character": "gpt", "app": None})
            self.assertEqual(inst.app_targets, {})

    def test_mini_slots_saved_and_pushed(self):
        with tempfile.TemporaryDirectory() as tmp:
            inst = self._make_stub_app(Path(tmp))
            good = ["gpt", "", "claude", "", "", ""]
            inst.handle_settings({"cmd": "set", "key": "miniSlots", "value": {"claude": good, "gpt": ["短了"], "x": "坏的"}})
            self.assertEqual(inst.mini_slots, {"claude": good})
            self.assertEqual(inst.js_calls, [f"setMiniSlots({json.dumps({'claude': good})})"])

    def test_mini_skip_saved_and_pushed(self):
        with tempfile.TemporaryDirectory() as tmp:
            inst = self._make_stub_app(Path(tmp))
            inst.handle_settings({"cmd": "set", "key": "miniSkip", "value": {"claude": ["gpt"], "gpt": [], "x": "坏的"}})
            self.assertEqual(inst.mini_skip, {"claude": ["gpt"]})
            self.assertEqual(inst.js_calls, [f"setMiniSkip({json.dumps({'claude': ['gpt']})})"])

    def test_solo_pet_stays_and_manual_switch_refixes(self):
        with tempfile.TemporaryDirectory() as tmp:
            inst = self._make_stub_app(Path(tmp))
            del inst.set_companion_setting  # 用真的
            inst.notebook_owner = None
            inst.dock = None
            inst.react_to = {}
            inst.last_pose = {}
            inst.docked_at = 0
            self.assertEqual(inst.solo_pet, "")
            self.assertTrue(inst.set_companion_setting("soloPet", "gpt"))
            self.assertEqual((inst.solo_pet, inst.current_id), ("gpt", "gpt"))
            self.assertEqual(inst.settings_state()["soloPet"], "gpt")
            self.assertTrue(any('"soloPet": "gpt"' in c for c in inst.js_calls))
            # 固定着：别的 AI 干活不换（还没问网页就返回了）
            inst.pause_real_events = False
            inst.follow_event_gen = 0
            inst.js_calls.clear()
            inst.follow_event("claude")
            self.assertEqual(inst.js_calls, [])
            # 自己换人：改成固定新选的；不认得的角色不收
            inst.switch_to("claude", why="manual", via="menu")
            self.assertEqual(inst.solo_pet, "claude")
            inst.set_companion_setting("soloPet", "nobody")
            self.assertEqual(inst.solo_pet, "claude")
            # 几个 AI 各显示一只：不生效、不改；关掉后换回她
            inst.start_forwarding = lambda: None
            inst.set_companion_setting("multiPets", True)
            self.assertEqual(inst.solo_pet, "")
            inst.switch_to("gpt", why="manual", via="menu")
            inst.set_companion_setting("multiPets", False)
            self.assertEqual((inst.solo_pet, inst.current_id), ("claude", "claude"))
            # 那个角色没了：当没固定
            inst.character_ids = ["gpt"]
            self.assertEqual(inst.solo_pet, "")

    def test_app_click_modes_settings_and_companion_wiring(self):
        with tempfile.TemporaryDirectory() as tmp:
            inst = self._make_stub_app(Path(tmp))
            self.assertEqual(inst.app_click_mode, "double")
            self.assertEqual(inst.settings_state()["appClick"], "double")

            # double mode: 1st click pats, 2nd click triggers appClick, 3rd click pats again
            inst._on_pet_click(10.0, 20.0)
            inst._on_pet_click(11.0, 21.0)
            inst._on_pet_click(11.0, 21.0)
            self.assertEqual(
                inst.js_calls,
                [
                    "handleClick('pat', 10.0, 20.0)",
                    "appClick(11.0, 21.0)",
                    "handleClick('pat', 11.0, 21.0)",
                ],
            )

            # single & off via handle_settings
            inst.handle_settings({"cmd": "set", "key": "appClick", "value": "single"})
            self.assertEqual(inst.app_click_mode, "single")
            inst.js_calls.clear()
            inst._on_pet_click(5.0, 6.0)
            self.assertEqual(inst.js_calls, ["appClick(5.0, 6.0)"])

            inst.handle_settings({"cmd": "set", "key": "appClick", "value": "off"})
            self.assertEqual(inst.app_click_mode, "off")
            inst.js_calls.clear()
            inst._on_pet_click(5.0, 6.0)
            inst._on_pet_click(5.0, 6.0)
            self.assertEqual(
                inst.js_calls,
                ["handleClick('pat', 5.0, 6.0)", "handleClick('pat', 5.0, 6.0)"],
            )

            # handle_pet openApp dispatch
            with mock.patch.object(inst, "open_desktop_app") as open_mock:
                inst.handle_pet({"openApp": True, "client": "cursor"})
                open_mock.assert_called_once_with("claude", "cursor", inst.js)

            # Companion click & openApp dispatch
            comp = object.__new__(linux_companion.Companion)
            comp.app = inst
            comp.character = "gpt"
            comp.client = "codex"
            comp.comp_js = []
            comp.js = lambda code: comp.comp_js.append(code)
            inst.handle_settings({"cmd": "set", "key": "appClick", "value": "double"})
            comp._on_click(30.0, 40.0)
            comp._on_click(31.0, 41.0)
            self.assertEqual(comp.comp_js, ["handleClick('pat', 30.0, 40.0)", "appClick(31.0, 41.0)"])

            with mock.patch.object(inst, "open_desktop_app") as open_mock:
                comp.handle_message({"openApp": True})
                open_mock.assert_called_once_with("gpt", "codex", comp.js)

    def test_open_desktop_app_speaks_on_missing_or_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            inst = self._make_stub_app(Path(tmp))
            spoken: list[str] = []

            class _ImmediateThread:
                def __init__(self, target=None, name=None, daemon=None):
                    self._target = target

                def start(self):
                    self._target()

            def run_idle(fn):
                fn()
                return 1

            with (
                mock.patch.object(threading, "Thread", _ImmediateThread),
                mock.patch.object(linux_app.GLib, "idle_add", side_effect=run_idle),
                mock.patch(
                    "app.linux.app.open_linux_desktop_app",
                    return_value=desktop_apps.OpenAppResult(ok=False, found=False, method="", target=""),
                ),
            ):
                inst.open_desktop_app("claude", None, spoken.append)
            self.assertEqual(spoken, ["say('没找到对应的桌面应用')"])

            spoken.clear()
            with (
                mock.patch.object(threading, "Thread", _ImmediateThread),
                mock.patch.object(linux_app.GLib, "idle_add", side_effect=run_idle),
                mock.patch(
                    "app.linux.app.open_linux_desktop_app",
                    return_value=desktop_apps.OpenAppResult(ok=False, found=True, method="desktop", target="cursor", error="boom"),
                ),
            ):
                inst.open_desktop_app("claude", "cursor", spoken.append)
            self.assertEqual(spoken, ["say('桌面应用没能打开')"])

    def test_linux_update_ux_and_en_translation(self):
        with tempfile.TemporaryDirectory() as tmp:
            inst = self._make_stub_app(Path(tmp))
            inst._got_latest("v9.9.9", "https://github.com/lokicorvus/crosspet/releases/tag/v9.9.9", manual=False)
            self.assertEqual(len(inst.js_calls), 1)
            self.assertIn("notifyUpdate", inst.js_calls[0])
            self.assertIn("./update.sh", inst.js_calls[0])

            st = inst.settings_state()
            self.assertEqual(st["update"], "v9.9.9")
            self.assertTrue(st["updateManual"])
            self.assertIn("./update.sh", st["updateNote"])

            # Verify menu item text matches en.js pattern
            fake_items: list[str] = []

            class _FakeItem:
                def __init__(self, label=""):
                    self._label = label
                    fake_items.append(label)

                def connect(self, *_args):
                    pass

                def set_sensitive(self, *_args):
                    pass

                def set_submenu(self, *_args):
                    pass

                def set_active(self, *_args):
                    pass

                def get_label(self):
                    return self._label

                def set_label(self, label):
                    self._label = label

                def get_submenu(self):
                    return None

            class _FakeMenu:
                def __init__(self):
                    self._items = []

                def append(self, it):
                    self._items.append(it)

                def get_children(self):
                    return self._items

            with (
                mock.patch.object(linux_app.Gtk, "Menu", _FakeMenu),
                mock.patch.object(linux_app.Gtk, "MenuItem", _FakeItem),
                mock.patch.object(linux_app.Gtk, "CheckMenuItem", _FakeItem),
                mock.patch.object(linux_app.Gtk, "SeparatorMenuItem", lambda: _FakeItem("")),
            ):
                lang.setup(REPO / "app" / "web", "en")
                try:
                    m = inst.build_menu()
                    labels = [it.get_label() for it in m.get_children() if it.get_label()]
                    self.assertTrue(any("Version v9.9.9 is available, click to download" in lb for lb in labels), labels)
                finally:
                    lang.setup(REPO / "app" / "web", "auto")

    def test_follow_system_language(self):
        for line in (REPO / "tests/fixtures/system-language.txt").read_text(encoding="utf-8").splitlines():
            if line and not line.startswith("#"):
                tag, want = line.split()
                self.assertEqual(lang.for_system(tag), want, tag)
        lang.setup(REPO / "app" / "web", "auto")
        for env, want in (
            ({"LANG": "en_US.UTF-8"}, "en"),
            ({"LANG": "zh_CN.UTF-8"}, "zh-Hans"),
            ({"LANG": "zh_TW.UTF-8"}, "zh-Hant"),
            ({"LANG": "de_DE@euro"}, "en"),
            ({"LANG": "ja_JP.UTF-8"}, "ja"),
            ({"LANG": "en_US.UTF-8", "LANGUAGE": "zh_CN:en"}, "zh-Hans"),
            ({"LANG": "C.UTF-8"}, "zh-Hans"),
            ({"LANG": "POSIX"}, "zh-Hans"),
        ):
            with mock.patch.dict(os.environ, env, clear=True):
                self.assertEqual(lang.current(), want, env)

    def test_antigravity_turn_end_debounce_cancels_prior_timers(self):
        with tempfile.TemporaryDirectory() as tmp:
            inst = self._make_stub_app(Path(tmp))
            next_id = [100]
            removed: list[int] = []

            def fake_timeout(delay, fn):
                next_id[0] += 1
                return next_id[0]

            with (
                mock.patch.object(linux_app.GLib, "timeout_add", side_effect=fake_timeout) as to_mock,
                mock.patch.object(linux_app.GLib, "source_remove", side_effect=lambda sid: removed.append(sid)),
            ):
                inst._schedule_agy_turn_end()
                self.assertEqual([c.args[0] for c in to_mock.call_args_list], [800, 3000])
                self.assertEqual(removed, [])

                inst._schedule_agy_turn_end()
                self.assertEqual(removed, [101, 102])
                self.assertEqual(inst._agy_turn_end_timers, [103, 104])

    def test_language_switch_updates_dev_win_and_tray_tooltip(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            web_dir = tmp_path / "web"
            web_dir.mkdir(parents=True, exist_ok=True)
            for fname in ("en.js", "zh-hant.js"):
                (web_dir / fname).write_text((REPO / "app" / "web" / fname).read_text(encoding="utf-8"), encoding="utf-8")

            inst = self._make_stub_app(tmp_path)
            inst.settings_win = mock.MagicMock()
            inst.dev_win = mock.MagicMock()

            t = object.__new__(tray.TrayIcon)
            t._indicator = None
            t._status_icon = mock.MagicMock()
            t._menu = None
            inst.tray = t
            lang.setup(web_dir, "zh-Hans")
            try:
                inst.handle_settings({"cmd": "set", "key": "language", "value": "en"})
                inst.settings_win.set_title.assert_called_with("CrossPet Settings")
                inst.dev_win.set_title.assert_called_with("CrossPet Developer Console")
                t._status_icon.set_tooltip_text.assert_called_with(
                    "CrossPet: click to bring her to the front, right-click for the menu"
                )
            finally:
                lang.setup(REPO / "app" / "web", "auto")


if __name__ == "__main__":
    unittest.main()

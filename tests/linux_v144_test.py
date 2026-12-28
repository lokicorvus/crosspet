"""Unit tests for CrossPet Linux v1.4.4 follow-up features (cards, packs, sounds, standby, Hermes fallback)."""

from __future__ import annotations

import hashlib
import http.server
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import types
import unittest
import zipfile
from pathlib import Path
from unittest import mock

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))
sys.path.insert(0, str(REPO / "tools"))

from app.linux import app as linux_app  # noqa: E402
from app.linux import companion as linux_companion  # noqa: E402
from app.linux import lang, packs, paths, quota, sounds  # noqa: E402
import packs as tools_packs  # noqa: E402


def _make_card_zip(dest: Path, pack_id: str, files: dict[str, bytes]) -> tuple[str, int, str]:
    """Build a deterministic card pack zip and return (version, size, sha256)."""
    with tempfile.TemporaryDirectory() as src_tmp:
        folder = Path(src_tmp) / pack_id
        for rel, data in files.items():
            p = folder / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(data)
        version = tools_packs.version_of(folder)
        with zipfile.ZipFile(dest, "w", zipfile.ZIP_STORED) as zf:
            for rel, data in sorted(files.items(), key=lambda x: x[0].encode("utf-8")):
                info = zipfile.ZipInfo(f"{pack_id}/{rel}", (1980, 1, 1, 0, 0, 0))
                zf.writestr(info, data)
    raw = dest.read_bytes()
    return version, len(raw), hashlib.sha256(raw).hexdigest()


class PackStoreTests(unittest.TestCase):
    def test_valid_name_and_version_parity_with_tools_packs(self):
        self.assertTrue(packs.PackStore.valid_name("CP-01"))
        self.assertTrue(packs.PackStore.valid_name("v1.2_beta-3"))
        for bad in ("", ".", "..", "../x", "a/b", "a\\b", "bad name", "x\ny"):
            self.assertFalse(packs.PackStore.valid_name(bad), bad)

        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp) / "CP-01"
            d.mkdir()
            (d / "cards.json").write_text('{"弹":"CP-01"}', encoding="utf-8")
            (d / "idle-2.webp").write_bytes(b"two")
            (d / "idle.webp").write_bytes(b"one")
            (d / ".hidden").write_bytes(b"ignore")
            (d / "raw").mkdir()
            (d / "raw" / "src.png").write_bytes(b"ignore")
            (d / "Thumbs.db").write_bytes(b"ignore")

            expected = tools_packs.version_of(d)
            self.assertEqual(packs.PackStore.version_of(d), expected)
            self.assertEqual(packs.PackStore.installed_version(d), expected)
            self.assertEqual(packs.PackStore.stamped_version(d), expected)

    def test_install_multi_part_atomic_and_rejects_zip_slip_or_mismatch(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            z1 = root / "part1.zip"
            z2 = root / "part2.zip"
            files_all = {"cards.json": b'{"ok":true}', "a.webp": b"aaa", "b.webp": b"bbb"}
            with tempfile.TemporaryDirectory() as st:
                fd = Path(st) / "CP-01"
                for rel, data in files_all.items():
                    p = fd / rel
                    p.parent.mkdir(parents=True, exist_ok=True)
                    p.write_bytes(data)
                ver = packs.PackStore.version_of(fd)
            assert ver is not None
            with zipfile.ZipFile(z1, "w") as zf:
                zf.writestr("CP-01/cards.json", files_all["cards.json"])
                zf.writestr("CP-01/a.webp", files_all["a.webp"])
            with zipfile.ZipFile(z2, "w") as zf:
                zf.writestr("CP-01/b.webp", files_all["b.webp"])

            # Bad version fails cleanly without creating target
            with self.assertRaises(packs.PackError):
                packs.PackStore.install([z1, z2], "CP-01", "deadbeef", "cards", root)
            self.assertFalse((root / "cards" / "CP-01").exists())

            # Valid install creates target + stamp
            packs.PackStore.install([z1, z2], "CP-01", ver, "cards", root)
            target = root / "cards" / "CP-01"
            self.assertTrue((target / "cards.json").is_file())
            self.assertEqual(packs.PackStore.stamped_version(target), ver)

            # Zip-Slip archive rejected and existing install preserved
            evil = root / "evil.zip"
            with zipfile.ZipFile(evil, "w") as zf:
                zf.writestr("../escape.txt", b"boom")
            with self.assertRaises(packs.PackError):
                packs.PackStore.install([evil], "CP-01", ver, "cards", root)
            self.assertFalse((root / "escape.txt").exists())
            self.assertTrue((target / "cards.json").is_file())


class PackDownloaderTests(unittest.TestCase):
    def _start_server(self, files: dict[str, bytes], support_range: bool = True):
        reqs: list[tuple[str, str | None]] = []

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                rng = self.headers.get("Range")
                reqs.append((self.path, rng))
                data = files.get(self.path)
                if data is None:
                    self.send_response(404)
                    self.end_headers()
                    return
                if support_range and rng and rng.startswith("bytes="):
                    start_s = rng[len("bytes=") :].split("-", 1)[0]
                    start = int(start_s) if start_s.isdigit() else 0
                    if start >= len(data):
                        self.send_response(416)
                        self.end_headers()
                        return
                    chunk = data[start:]
                    self.send_response(206)
                    self.send_header("Content-Range", f"bytes {start}-{len(data) - 1}/{len(data)}")
                    self.send_header("Content-Length", str(len(chunk)))
                    self.end_headers()
                    self.wfile.write(chunk)
                    return
                self.send_response(200)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def log_message(self, *_args):
                pass

        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        port = srv.server_address[1]
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        return srv, f"http://127.0.0.1:{port}", reqs

    def test_cards_index_name_and_base_url_guard(self):
        self.assertEqual(packs.PackDownloader.cards_index_name("1.4.4-beta.1"), "cards-index-test.json")
        self.assertEqual(packs.PackDownloader.cards_index_name("1.4.4"), "cards-index.json")
        with mock.patch.dict(os.environ, {"CROSSPET_PACK_BASE": "https://evil.example.com/packs"}):
            self.assertEqual(
                packs.PackDownloader.base_url("lokicorvus/crosspet"),
                "https://github.com/lokicorvus/crosspet/releases/download",
            )
        with mock.patch.dict(os.environ, {"CROSSPET_PACK_BASE": "http://127.0.0.1:9999"}):
            self.assertEqual(packs.PackDownloader.base_url("lokicorvus/crosspet"), "http://127.0.0.1:9999")

    def test_resume_part_download_and_checksum_failure_and_space_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            zp = root / "CP-01-v1-1.zip"
            ver, size, sha = _make_card_zip(zp, "CP-01", {"cards.json": b'{"cards":[]}', "c1.webp": b"X" * 2048})
            raw = zp.read_bytes()
            srv, base, reqs = self._start_server({"/packs/CP-01-v1-1.zip": raw})
            try:
                events: list[dict] = []
                done_ev = threading.Event()

                def report(m: dict) -> None:
                    events.append(m)
                    if m.get("state") in ("done", "failed", "cancelled"):
                        done_ev.set()

                dl = packs.PackDownloader(root, "lokicorvus/crosspet", report)
                with mock.patch.dict(os.environ, {"CROSSPET_PACK_BASE": base}):
                    # 1. Pre-seed partial file to verify HTTP 206 resume
                    part_file = root / "downloads" / "cards" / "CP-01-v1-1.zip.part"
                    part_file.parent.mkdir(parents=True, exist_ok=True)
                    part_file.write_bytes(raw[:512])

                    dl.get(
                        {
                            "kind": "cards",
                            "id": "CP-01",
                            "version": ver,
                            "tag": "packs",
                            "parts": [{"file": "CP-01-v1-1.zip", "size": size, "sha256": sha}],
                        }
                    )
                    self.assertTrue(done_ev.wait(timeout=5.0))
                    self.assertEqual(events[-1]["state"], "done")
                    self.assertEqual(reqs[0], ("/packs/CP-01-v1-1.zip", "bytes=512-"))
                    self.assertEqual(packs.PackStore.stamped_version(root / "cards" / "CP-01"), ver)
                    self.assertTrue(any(e["state"] == "installing" for e in events))

                    # 2. Checksum mismatch deletes .part and reports checksum error
                    events.clear()
                    done_ev.clear()
                    dl.get(
                        {
                            "kind": "cards",
                            "id": "CP-01",
                            "version": ver,
                            "tag": "packs",
                            "parts": [{"file": "CP-01-v1-1.zip", "size": size, "sha256": "0" * 64}],
                        }
                    )
                    self.assertTrue(done_ev.wait(timeout=5.0))
                    self.assertEqual(events[-1]["state"], "failed")
                    self.assertEqual(events[-1]["error"], "checksum")
                    self.assertFalse(part_file.exists())

                    # 3. Insufficient disk space reports error="space" with need bytes
                    events.clear()
                    done_ev.clear()
                    with mock.patch.object(packs.PackDownloader, "_free_space", return_value=100):
                        dl.get(
                            {
                                "kind": "cards",
                                "id": "CP-01",
                                "version": ver,
                                "tag": "packs",
                                "parts": [{"file": "CP-01-v1-1.zip", "size": size, "sha256": sha}],
                            }
                        )
                        self.assertTrue(done_ev.wait(timeout=5.0))
                    self.assertEqual(events[-1]["state"], "failed")
                    self.assertEqual(events[-1]["error"], "space")
                    self.assertGreater(events[-1]["need"], 0)
            finally:
                srv.shutdown()
                srv.server_close()


class PetSoundsTests(unittest.TestCase):
    def test_priority_arbitration_and_preview_and_stop(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            snd_dir = root / "web" / "sounds"
            snd_dir.mkdir(parents=True)
            for name in ("ask", "done", "ssr", "flip"):
                (snd_dir / f"{name}.wav").write_bytes(b"RIFF")

            cfg = {"cardSounds": True, "taskSound": True, "askSound": True}
            ps = sounds.PetSounds(lambda k, d: cfg.get(k, d))

            spawned: list[tuple[list[str], mock.MagicMock]] = []

            def fake_popen(cmd, **_kw):
                p = mock.MagicMock()
                p.poll.return_value = None  # still playing
                spawned.append((cmd, p))
                return p

            with (
                mock.patch("shutil.which", side_effect=lambda name: f"/usr/bin/{name}" if name == "pw-play" else None),
                mock.patch("subprocess.Popen", side_effect=fake_popen),
            ):
                # Card sound plays
                self.assertTrue(ps.card("ssr", root))
                self.assertEqual(len(spawned), 1)

                # Task done preempts card sound
                self.assertTrue(ps.play("done", root))
                spawned[0][1].terminate.assert_called_once()
                self.assertEqual(len(spawned), 2)

                # Card sound does NOT interrupt playing done sound
                self.assertFalse(ps.card("flip", root))
                self.assertEqual(len(spawned), 2)

                # Ask sound preempts done sound
                self.assertTrue(ps.play("ask", root))
                spawned[1][1].terminate.assert_called_once()
                self.assertEqual(len(spawned), 3)

                # Neither done nor card interrupts ask sound
                self.assertFalse(ps.play("done", root))
                self.assertFalse(ps.card("ssr", root))
                self.assertEqual(len(spawned), 3)

                # Preview bypasses both disabled setting and priority
                cfg["cardSounds"] = False
                self.assertFalse(ps.card("ssr", root, preview=False))
                self.assertTrue(ps.card("ssr", root, preview=True))
                spawned[2][1].terminate.assert_called_once()
                self.assertEqual(len(spawned), 4)

                # Stop only halts matching setting group
                ps.stop("taskSound")
                spawned[3][1].terminate.assert_not_called()
                ps.card("stop", root)
                spawned[3][1].terminate.assert_called_once()


class AppV144IntegrationTests(unittest.TestCase):
    def _make_stub_app(self, tmp: Path) -> linux_app.CrossPetApp:
        inst = object.__new__(linux_app.CrossPetApp)
        inst.root = tmp
        inst.src_root = REPO
        inst.state_dir = tmp / "state"
        inst.state_dir.mkdir(parents=True, exist_ok=True)
        inst.config = paths.ConfigStore(tmp / "config.json")
        inst.version = "1.4.4-beta.1"
        inst.ready = True
        inst.current_id = "claude"
        inst.character_ids = ["claude", "gpt", "gemini"]
        inst.skin_choices = {}
        inst.base_outfit = {}
        inst.display_names = {"claude": "Claude", "gpt": "GPT", "gemini": "Gemini"}
        inst.default_names = dict(inst.display_names)
        inst.accents = {"claude": "#d97757"}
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
        inst.fullscreen_override = False
        inst.screens_asleep = False
        inst.was_away = False
        inst.agent_standby = False
        inst.egg_allowed = True
        inst.page_gathering = False
        inst.gather_label = ""
        inst.pause_real_events = False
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
        inst.sounds = mock.MagicMock()
        inst.card_packs = mock.MagicMock()
        inst._present_clients = None
        inst.tray = mock.MagicMock()
        inst.wm = types.SimpleNamespace(name="wayland")
        inst.surface = mock.MagicMock()
        inst.js_calls = []
        inst.js = lambda code, cb=None: inst.js_calls.append(code)
        inst.companions_js = lambda code: None
        inst.push_settings = lambda: None
        inst.set_companion_setting = lambda _k, _v: False
        inst.companions_setting_changed = lambda _k: None
        inst.sync_companion_windows = lambda: None
        inst.apply_layer = lambda: None
        inst.close_notebook = lambda: None
        inst.refresh_codex_quota = lambda _w="tick": None
        inst.refresh_antigravity_quota = lambda _w="wake": None
        inst.break_every = lambda _k, d: d
        inst.is_login_autostart = lambda: False
        return inst

    def test_import_save_replaces_everything(self):
        """导入存档：先备份、换文件和名字、重载；重载完之前旧页面写不进来，载入时带上编号"""
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            inst = self._make_stub_app(root)
            inst.surface = mock.MagicMock()
            inst.settings_web = object()  # type: ignore[assignment]
            inst.close_notebook = mock.MagicMock()  # type: ignore[method-assign]
            inst.config.set("names", {"gpt": "旧"})
            inst.save_cards_file({"dust": 1})
            self.assertEqual(inst.adopt_save_code(), "")
            save = {"notebook": {"n": 2}, "cards": {"dust": 2}, "friendship": {}, "names": {"gpt": "新"}, "skins": {}}
            said: list[str] = []
            with mock.patch("app.linux.app.eval_js", side_effect=lambda _wv, code: said.append(code)):
                inst.import_save(save)
            inst.surface.reload.assert_called_once()
            self.assertIn('"ok": true', said[-1])
            self.assertEqual(inst.config.get_dict("names"), {"gpt": "新"})
            inst.save_cards_file({"dust": 99})   # 旧页面还在记账
            self.assertEqual(json.loads(inst.cards_file.read_text(encoding="utf-8")), {"dust": 2})
            self.assertIn('cards: {"dust": 2}', inst.adopt_save_code())
            backup = next((root / "backups").iterdir())
            self.assertEqual(json.loads(backup.read_text(encoding="utf-8"))["cards"], {"dust": 1})
            inst.importing_save = False
            inst.save_cards_file({"dust": 3})
            self.assertEqual(json.loads(inst.cards_file.read_text(encoding="utf-8")), {"dust": 3})

            # 备份写不成：什么都不动
            shutil.rmtree(root / "backups")
            (root / "backups").write_text("", encoding="utf-8")
            with mock.patch("app.linux.app.eval_js", side_effect=lambda _wv, code: said.append(code)):
                inst.import_save(save)
            self.assertIn("没能备份", said[-1])
            self.assertEqual(json.loads(inst.cards_file.read_text(encoding="utf-8")), {"dust": 3})

    def test_cards_bridge_menu_layer_and_companion_call(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            inst = self._make_stub_app(root)
            inst.cards_web = object()  # type: ignore[assignment]
            inst.cards_win = mock.MagicMock()
            inst.cards_win.get_mapped.return_value = True

            # Effective layer stays overlay while cards_win is mapped
            inst.config.set("layer", "normal")
            self.assertEqual(inst.effective_layer(), "overlay")

            # cardsReady returns restoreCards + setCards + pending packState
            inst.cards_pack_states["CP-01"] = {"kind": "cards", "id": "CP-01", "state": "downloading", "pct": 42}
            inst.save_cards_file({"dust": 500})
            js_evals: list[str] = []
            with mock.patch("app.linux.app.eval_js", side_effect=lambda _wv, code: js_evals.append(code)):
                inst.handle_cards({"cardsReady": True})
                self.assertEqual(len(js_evals), 1)
                self.assertIn('restoreCards({"dust": 500})', js_evals[0])
                self.assertIn("setCards(", js_evals[0])
                self.assertIn('"pct": 42', js_evals[0])

                # cardsStore saves in normal mode, ignored in test mode
                inst.handle_cards({"cardsStore": {"dust": 777}})
                self.assertEqual(json.loads(inst.cards_file.read_text(encoding="utf-8")), {"dust": 777})
                inst.cards_test = True
                inst.handle_cards({"cardsStore": {"dust": 999}})
                self.assertEqual(json.loads(inst.cards_file.read_text(encoding="utf-8")), {"dust": 777})

                # packGet/packCancel only forward kind == "cards"
                inst.handle_cards({"packGet": {"kind": "skin", "id": "gpt-astra"}})
                inst.card_packs.get.assert_not_called()
                inst.handle_cards({"packGet": {"kind": "cards", "id": "CP-01"}})
                inst.card_packs.get.assert_called_once()
                inst.handle_cards({"packCancel": {"kind": "cards", "id": "CP-01"}})
                inst.card_packs.cancel.assert_called_once_with("cards", "CP-01")

                # cardSound forwards to PetSounds
                inst.handle_cards({"cardSound": "tear"})
                inst.sounds.card.assert_called_once_with("tear", root)

                # cards_pack_changed sends setCards before packState on done
                js_evals.clear()
                inst.cards_pack_changed({"kind": "cards", "id": "CP-01", "state": "done"})
                self.assertEqual(len(js_evals), 2)
                self.assertTrue(js_evals[0].startswith("setCards("))
                self.assertTrue(js_evals[1].startswith("packState("))

            # companion_call allows showPackGift
            comp = mock.MagicMock()
            inst.companions["c1"] = comp
            inst.companion_call({"id": "c1", "fn": "showPackGift", "args": ["work"]})
            comp.js.assert_called_once_with('showPackGift.apply(null, ["work"])')

            # Main + Companion openCards triggers open_cards()
            with mock.patch.object(inst, "open_cards") as open_mock:
                inst.handle_pet({"openCards": True})
                open_mock.assert_called_once()

            c_obj = object.__new__(linux_companion.Companion)
            c_obj.app = inst
            with mock.patch.object(inst, "open_cards") as open_mock:
                c_obj.handle_message({"openCards": True})
                open_mock.assert_called_once()

            # Menu displays 卡册 / 卡册 ● and test mode under Shift
            class _FakeItem:
                def __init__(self, label=""):
                    self._label = label
                    self._sub = None

                def connect(self, *_a):
                    pass

                def set_sensitive(self, *_a):
                    pass

                def set_active(self, *_a):
                    pass

                def set_submenu(self, s):
                    self._sub = s

                def get_label(self):
                    return self._label

                def set_label(self, lb):
                    self._label = lb

                def get_submenu(self):
                    return self._sub

            class _FakeMenu:
                def __init__(self):
                    self.items = []

                def append(self, it):
                    self.items.append(it)

                def get_children(self):
                    return self.items

            with (
                mock.patch.object(linux_app.Gtk, "Menu", _FakeMenu),
                mock.patch.object(linux_app.Gtk, "MenuItem", _FakeItem),
                mock.patch.object(linux_app.Gtk, "CheckMenuItem", _FakeItem),
                mock.patch.object(linux_app.Gtk, "SeparatorMenuItem", lambda: _FakeItem("")),
                mock.patch.object(lang, "current", return_value="zh-Hans"),
            ):
                inst.cards_badge = True
                m = inst.build_menu(show_dev=True)
                labels = [it.get_label() for it in m.get_children() if it.get_label()]
                self.assertIn("卡册 ●", labels)
                self.assertIn("卡册（测试模式）", labels)

    def test_agent_standby_hermes_fallback_and_sound_settings(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            inst = self._make_stub_app(root)

            # Default settings_state values
            st = inst.settings_state()
            self.assertTrue(st["cardSounds"])
            self.assertFalse(st["followAgentVisibility"])
            self.assertEqual(st["hermesFallback"], "")

            # Hermes fallback persistence & validation
            inst.handle_settings({"cmd": "set", "key": "hermesFallback", "value": "gpt"})
            self.assertEqual(json.loads(inst.hermes_file.read_text(encoding="utf-8")), {"character": "gpt"})
            self.assertEqual(inst.hermes_fallback, "gpt")
            inst.handle_settings({"cmd": "set", "key": "hermesFallback", "value": "nonexistent"})
            self.assertEqual(inst.hermes_fallback, "gpt")

            # Sound settings stop playback when disabled + previewCardSound passes cue
            inst.handle_settings({"cmd": "set", "key": "cardSounds", "value": False})
            inst.sounds.stop.assert_called_with("cardSounds")
            inst.handle_settings({"cmd": "action", "name": "previewCardSound", "cue": "ur"})
            inst.sounds.card.assert_called_with("ur", root, preview=True)

            # followAgentVisibility & manual user_hidden precedence
            with mock.patch.object(inst, "running_clients", return_value=set()):
                inst.handle_settings({"cmd": "set", "key": "followAgentVisibility", "value": True})
                self.assertIn("setAgentPresence(true, false)", inst.js_calls)
                inst.handle_pet({"agentStandby": True})
                self.assertTrue(inst.agent_standby)
                self.assertTrue(inst.concealed)

                # Manual hide overrides standby and prevents auto-show
                inst.set_user_hidden(True)
                self.assertTrue(inst.user_hidden)
                self.assertFalse(inst.agent_standby)
                inst.handle_pet({"agentStandby": False})
                self.assertTrue(inst.user_hidden)

                # Turning off followAgentVisibility clears standby
                inst.set_user_hidden(False)
                inst.handle_pet({"agentStandby": True})
                self.assertTrue(inst.agent_standby)
                inst.handle_settings({"cmd": "set", "key": "followAgentVisibility", "value": False})
                self.assertFalse(inst.agent_standby)
                self.assertIn("setAgentPresence(false, false)", inst.js_calls)

    def test_agy_cli_disables_auto_update(self):
        fake_proc = mock.MagicMock()
        fake_proc.communicate.return_value = (json.dumps({"status": "SUCCESS", "models": []}), "")
        fake_proc.returncode = 0
        fake_proc.stdout = None
        fake_proc.stderr = None
        with mock.patch("app.linux.quota.subprocess.Popen", return_value=fake_proc) as popen_mock:
            quota.AntigravityQuota.query_cli("/usr/bin/agy")
        popen_mock.assert_called_once()
        passed_env = popen_mock.call_args.kwargs.get("env")
        self.assertIsInstance(passed_env, dict)
        self.assertEqual(passed_env["AGY_CLI_DISABLE_AUTO_UPDATE"], "true")

    def test_pack_store_recover_rollback_and_prune_stale(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            now = 2_000_000_000.0

            # 1) Rollback downloads/old/cards/cp01 when target is missing
            old_pack = root / "downloads" / "old" / "cards" / "cp01"
            old_pack.mkdir(parents=True)
            (old_pack / "cards.json").write_text("{}", encoding="utf-8")

            # 2) Non-keep temp entry should be removed
            tmp_part = root / "downloads" / "cards" / "cp02.zip.part"
            tmp_part.parent.mkdir(parents=True)
            tmp_part.write_bytes(b"partial")

            # 3) Fresh keep dir (< 7 days) should survive; stale (>= 7 days) should be pruned
            fresh_dir = root / "downloads" / "keep" / "cards" / "fresh"
            fresh_dir.mkdir(parents=True)
            fresh_file = fresh_dir / "part1.zip"
            fresh_file.write_bytes(b"fresh")
            os.utime(fresh_file, (now - 3 * 24 * 3600, now - 3 * 24 * 3600))

            stale_dir = root / "downloads" / "keep" / "skin" / "stale"
            stale_dir.mkdir(parents=True)
            stale_file = stale_dir / "part1.zip"
            stale_file.write_bytes(b"stale")
            os.utime(stale_file, (now - 8 * 24 * 3600, now - 8 * 24 * 3600))

            packs.PackStore.recover(root, now=now)

            self.assertTrue((root / "cards" / "cp01" / "cards.json").is_file())
            self.assertFalse((root / "downloads" / "old").exists())
            self.assertFalse((root / "downloads" / "cards").exists())
            self.assertTrue(fresh_file.is_file())
            self.assertFalse(stale_dir.exists())
            self.assertFalse((root / "downloads" / "keep" / "skin").exists())

            # When all keep entries become stale, keep and downloads are also removed
            os.utime(fresh_file, (now - 8 * 24 * 3600, now - 8 * 24 * 3600))
            packs.PackStore.recover(root, now=now)
            self.assertFalse((root / "downloads").exists())

    def test_companion_standby_own_window_and_quota_skip(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            inst = self._make_stub_app(root)
            inst.config.set("layer", "normal")
            inst.user_hidden = False
            inst.hidden_for_fullscreen = False
            inst.screens_asleep = False
            inst.agent_standby = True
            inst.settings_win = None
            inst.cards_win = None

            class _FakeWin:
                def __init__(self, mapped: bool = True, active: bool = True):
                    self._mapped = mapped
                    self._active = active

                def get_mapped(self) -> bool:
                    return self._mapped

                def is_active(self) -> bool:
                    return self._active

            # Companion follows agent_standby
            comp = object.__new__(linux_companion.Companion)
            comp.app = inst
            comp.closed = False
            comp.ready = True
            comp.surface = mock.MagicMock()
            comp.js_calls = []
            comp.js = lambda code: comp.js_calls.append(code)
            comp._set_yield = mock.MagicMock()

            comp.sync_with_main()
            comp.surface.set_hidden.assert_called_with(True)
            comp.surface.set_layer.assert_not_called()
            self.assertIn("setPageHidden(true)", comp.js_calls)

            comp.surface.set_hidden.reset_mock()
            comp.update_click_through((0.0, 0.0), False)
            comp.surface.set_hidden.assert_called_with(True)
            comp._set_yield.assert_called_with(False)

            # Standby pauses tick quota refreshes
            inst.config.set("gptQuota", True)
            inst.config.set("agyQuota", True)
            inst.codex_in_flight = False
            inst.codex_live_at = 0.0
            inst.agy_in_flight = False
            inst.agy_live_at = 0.0
            with (
                mock.patch.object(linux_app.CodexQuotaSource, "codex_tick_due") as codex_due,
                mock.patch.object(linux_app.AntigravityQuota, "antigravity_tick_due") as agy_due,
            ):
                inst.refresh_codex_quota("tick")
                inst.refresh_antigravity_quota("tick")
                codex_due.assert_not_called()
                agy_due.assert_not_called()

            # Opening settings temporarily reveals standby pet & overlays it
            inst.settings_win = _FakeWin(mapped=True)
            self.assertFalse(inst.concealed)
            self.assertEqual(inst.effective_layer(), "overlay")
            inst.settings_win = None
            self.assertTrue(inst.concealed)

            # Foreground cards window reveals standby pet & overlays; background does not
            inst.cards_win = _FakeWin(mapped=True, active=True)
            self.assertFalse(inst.concealed)
            self.assertEqual(inst.effective_layer(), "overlay")
            inst.cards_win = _FakeWin(mapped=True, active=False)
            self.assertTrue(inst.concealed)
            self.assertEqual(inst.effective_layer(), "bottom")

            # Manual user_hidden overrides own windows
            inst.user_hidden = True
            inst.cards_win = _FakeWin(mapped=True, active=True)
            self.assertTrue(inst.concealed)

            # Feedback diagnostics include 等待 AI
            inst.user_hidden = False
            inst.fullscreen_override = False
            inst.wm = types.SimpleNamespace(name="x11")
            inst.integrated = []
            inst.launched_at = 0.0
            inst.surface = mock.MagicMock()
            inst.surface.rect = mock.MagicMock()
            inst.config.set("gptQuota", False)
            inst.config.set("agyQuota", False)
            inst.agent_standby = True
            collected: dict[str, str] = {}
            inst.collect_feedback(["hidden"], lambda out: collected.update(out))
            self.assertIn("等待 AI 是", collected["hidden"])
            inst.agent_standby = False
            collected.clear()
            inst.collect_feedback(["hidden"], lambda out: collected.update(out))
            self.assertIn("等待 AI 否", collected["hidden"])

    def test_fetch_cards_index_bypasses_proxy_and_close_refreshes_badge(self):
        payload = {"sets": [{"id": "cp01", "version": "12345678"}]}

        class _IndexHandler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                body = json.dumps(payload).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, _fmt, *_args):
                pass

        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _IndexHandler)
        port = srv.server_address[1]
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            with tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                inst = self._make_stub_app(root)
                inst.cards_web = object()
                delivered: list[str] = []
                done_ev = threading.Event()

                def fake_eval(_wv, code):
                    delivered.append(code)
                    done_ev.set()

                def fake_idle_add(fn):
                    fn()
                    return 0

                with (
                    mock.patch.dict(
                        os.environ,
                        {
                            "CROSSPET_PACK_BASE": f"http://127.0.0.1:{port}",
                            "http_proxy": "http://127.0.0.1:1",
                            "HTTP_PROXY": "http://127.0.0.1:1",
                        },
                        clear=False,
                    ),
                    mock.patch.object(linux_app, "eval_js", side_effect=fake_eval),
                    mock.patch.object(linux_app.GLib, "idle_add", side_effect=fake_idle_add),
                ):
                    inst.fetch_cards_index()
                    self.assertTrue(done_ev.wait(timeout=5.0))
                self.assertEqual(len(delivered), 1)
                self.assertIn("setCardsIndex(", delivered[0])
                self.assertIn('"cp01"', delivered[0])

                # show_cards on_close calls refresh_cards_badge
                inst.cards_win = None
                inst.cards_web = None
                inst.cards_test = False
                captured_close = {}

                def fake_open_secondary(_title, _cls, _w, _h, _html, _chan, _msg, _on_load, on_close):
                    captured_close["fn"] = on_close
                    fake_win = mock.MagicMock()
                    fake_wv = mock.MagicMock()
                    return fake_win, fake_wv

                with (
                    mock.patch.object(inst, "_open_secondary", side_effect=fake_open_secondary),
                    mock.patch.object(inst, "_fit_height", return_value=700),
                    mock.patch.object(inst, "apply_hidden_state"),
                    mock.patch.object(inst, "apply_layer"),
                    mock.patch.object(inst, "refresh_cards_badge") as refresh_mock,
                ):
                    inst.show_cards(test=False)
                    captured_close["fn"]()
                    refresh_mock.assert_called_once()
        finally:
            srv.shutdown()
            srv.server_close()


class ResetPositionTests(unittest.TestCase):
    def test_reset_forgets_gathered_spots_only(self):
        """「回到右下角」清掉集合来的那几只的位置和贴边，干活那几只的留着（#111）"""
        with tempfile.TemporaryDirectory() as tmp:
            config = paths.ConfigStore(Path(tmp) / "config.json")
            for key in ("origin", "origin-kimi@gather", "dock-kimi@gather", "origin-claude@claude-desktop", "dock-gpt@codex"):
                config.set(key, "left" if key.startswith("dock") else [1, 2])
            inst = linux_app.CrossPetApp.__new__(linux_app.CrossPetApp)
            inst.config = config
            inst.undock = mock.MagicMock()
            inst.surface = mock.MagicMock()
            inst.surface.rect = linux_app.Rect(0, 0, 260, 362)
            inst._primary_work_area = lambda: linux_app.Rect(0, 0, 1920, 1040)
            inst.reset_position()
            self.assertEqual(sorted(paths.ConfigStore(config.path).keys()), ["dock-gpt@codex", "origin-claude@claude-desktop"])


class LinuxScriptsTests(unittest.TestCase):
    """Tests for update.sh / install.sh / uninstall.sh / tools/build-linux.sh."""

    def _make_git_fixture(self, root: Path) -> tuple[Path, Path, Path]:
        origin = root / "origin.git"
        work = root / "work"
        clone = root / "clone"
        subprocess.run(["git", "init", "--bare", "-b", "main", str(origin)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.run(["git", "clone", str(origin), str(work)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for rel in ("update.sh", "install.sh", "uninstall.sh", "app/linux/update.sh", "app/linux/install.sh", "app/linux/uninstall.sh", "app/linux/crosspet"):
            dst = work / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(REPO / rel, dst)
        (work / "app" / "icon").mkdir(parents=True, exist_ok=True)
        shutil.copy2(REPO / "app" / "icon" / "AppIcon.png", work / "app" / "icon" / "AppIcon.png")
        (work / "tools").mkdir(parents=True, exist_ok=True)
        (work / "tools" / "integrate.py").write_text(
            "def installed():\n    return []\n",
            encoding="utf-8",
        )
        (work / "VERSION").write_text("1.4.4-beta.1\n", encoding="utf-8")
        git_env = {**os.environ, "GIT_AUTHOR_NAME": "T", "GIT_AUTHOR_EMAIL": "t@e", "GIT_COMMITTER_NAME": "T", "GIT_COMMITTER_EMAIL": "t@e"}
        subprocess.run(["git", "-C", str(work), "add", "-A"], check=True, env=git_env)
        subprocess.run(["git", "-C", str(work), "commit", "-m", "init"], check=True, env=git_env, stdout=subprocess.DEVNULL)
        subprocess.run(["git", "-C", str(work), "push", "-u", "origin", "main"], check=True, env=git_env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.run(["git", "clone", str(origin), str(clone)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return origin, work, clone

    @staticmethod
    def _isolated_env(home: Path, state_dir: Path, *, headless: bool = False) -> dict[str, str]:
        env = dict(os.environ)
        env["HOME"] = str(home)
        env["XDG_DATA_HOME"] = str(home / ".local" / "share")
        env["XDG_CONFIG_HOME"] = str(home / ".config")
        env["CROSSPET_STATE_DIR"] = str(state_dir)
        env["CROSSPET_CONNECT"] = "none"
        if headless:
            env.pop("DISPLAY", None)
            env.pop("WAYLAND_DISPLAY", None)
            env.pop("CROSSPET_NO_OPEN", None)
        else:
            env["CROSSPET_NO_OPEN"] = "1"
        return env

    def test_shell_scripts_syntax_and_bundle_excludes_update(self):
        for rel in ("update.sh", "install.sh", "uninstall.sh"):
            res = subprocess.run(["sh", "-n", str(REPO / rel)], capture_output=True, text=True)
            self.assertEqual(res.returncode, 0, msg=f"{rel}: {res.stderr}")
        for rel in ("app/linux/update.sh", "app/linux/install.sh", "app/linux/uninstall.sh", "app/linux/crosspet", "tools/build-linux.sh"):
            res = subprocess.run(["bash", "-n", str(REPO / rel)], capture_output=True, text=True)
            self.assertEqual(res.returncode, 0, msg=f"{rel}: {res.stderr}")
        build_txt = (REPO / "tools" / "build-linux.sh").read_text(encoding="utf-8")
        inst_txt = (REPO / "app" / "linux" / "install.sh").read_text(encoding="utf-8")
        self.assertIn('"$OUT/app/linux/update.sh"', build_txt)
        self.assertIn('</dev/null >/dev/null 2>&1 &', inst_txt)
        self.assertIn('</dev/null >/dev/null 2>&1 &', build_txt)

    def test_update_via_symlink_pulls_and_prints_version(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _origin, work, clone = self._make_git_fixture(root)
            (work / "VERSION").write_text("1.4.4-test.9\n", encoding="utf-8")
            git_env = {**os.environ, "GIT_AUTHOR_NAME": "T", "GIT_AUTHOR_EMAIL": "t@e", "GIT_COMMITTER_NAME": "T", "GIT_COMMITTER_EMAIL": "t@e"}
            subprocess.run(["git", "-C", str(work), "add", "VERSION"], check=True, env=git_env)
            subprocess.run(["git", "-C", str(work), "commit", "-m", "bump"], check=True, env=git_env, stdout=subprocess.DEVNULL)
            subprocess.run(["git", "-C", str(work), "push", "origin", "main"], check=True, env=git_env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

            sym = root / "update-link.sh"
            sym.symlink_to(clone / "update.sh")
            home = root / "home"
            state_dir = root / "state"
            res = subprocess.run([str(sym)], env=self._isolated_env(home, state_dir), capture_output=True, text=True)
            self.assertEqual(res.returncode, 0, msg=res.stdout + res.stderr)
            self.assertEqual((clone / "VERSION").read_text(encoding="utf-8").strip(), "1.4.4-test.9")
            self.assertIn("已更新到 1.4.4-test.9", res.stdout)
            self.assertEqual(os.readlink(home / ".local" / "bin" / "crosspet"), str(clone / "app" / "linux" / "crosspet"))

    def test_update_dirty_tree_and_non_git_fail_gracefully(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _origin, _work, clone = self._make_git_fixture(root)
            home = root / "home"
            state_dir = root / "state"
            (clone / "VERSION").write_text("dirty\n", encoding="utf-8")
            dirty_res = subprocess.run([str(clone / "update.sh")], env=self._isolated_env(home, state_dir), capture_output=True, text=True)
            self.assertNotEqual(dirty_res.returncode, 0)
            self.assertIn("未提交的修改", dirty_res.stderr)

            nongit = root / "nongit"
            (nongit / "app" / "linux").mkdir(parents=True)
            shutil.copy2(REPO / "app" / "linux" / "update.sh", nongit / "app" / "linux" / "update.sh")
            ng_res = subprocess.run(["bash", str(nongit / "app" / "linux" / "update.sh")], env=self._isolated_env(home, state_dir), capture_output=True, text=True)
            self.assertNotEqual(ng_res.returncode, 0)
            self.assertIn("不是 git 仓库", ng_res.stderr)

    def test_update_headless_skips_launch_and_preserves_stdin(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _origin, _work, clone = self._make_git_fixture(root)
            home = root / "home"
            state_dir = root / "state"
            script = f'"{clone / "update.sh"}" && read -r leftover && echo "LEFTOVER=$leftover"'
            res = subprocess.run(
                ["bash", "-c", script],
                input="SHOULD_NOT_BE_CONSUMED\n",
                env=self._isolated_env(home, state_dir, headless=True),
                capture_output=True,
                text=True,
            )
            self.assertEqual(res.returncode, 0, msg=res.stdout + res.stderr)
            self.assertIn("未检测到图形界面", res.stdout)
            self.assertIn("LEFTOVER=SHOULD_NOT_BE_CONSUMED", res.stdout)

    def test_install_stops_pid_with_sigterm_without_user_quit(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _origin, _work, clone = self._make_git_fixture(root)
            home = root / "home"
            state_dir = root / "state"
            state_dir.mkdir(parents=True)
            marker = root / "got_sigterm"
            fake_code = (
                "import signal, time, pathlib\n"
                f"signal.signal(signal.SIGTERM, lambda *_: (pathlib.Path({str(marker)!r}).write_text('ok'), raise_exit()))\n"
                "def raise_exit():\n"
                "    raise SystemExit(0)\n"
                "while True:\n"
                "    time.sleep(0.1)\n"
            )
            proc = subprocess.Popen([sys.executable, "-c", fake_code, "app.linux.main"])
            try:
                (state_dir / "pet.pid").write_text(str(proc.pid), encoding="utf-8")
                res = subprocess.run(
                    ["bash", str(clone / "app" / "linux" / "install.sh")],
                    env=self._isolated_env(home, state_dir),
                    capture_output=True,
                    text=True,
                )
                self.assertEqual(res.returncode, 0, msg=res.stdout + res.stderr)
                self.assertIsNotNone(proc.wait(timeout=3.0))
                self.assertTrue(marker.is_file())
                self.assertFalse((home / ".local" / "share" / "crosspet" / "user-quit").exists())
            finally:
                if proc.poll() is None:
                    proc.kill()
                    proc.wait(timeout=2.0)


if __name__ == "__main__":
    unittest.main()

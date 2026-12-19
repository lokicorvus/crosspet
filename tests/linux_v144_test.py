"""Unit tests for CrossPet Linux v1.4.4 follow-up features (cards, packs, sounds, standby, Hermes fallback)."""

from __future__ import annotations

import hashlib
import http.server
import json
import os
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
from app.linux import lang, packs, paths, sounds  # noqa: E402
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


if __name__ == "__main__":
    unittest.main()

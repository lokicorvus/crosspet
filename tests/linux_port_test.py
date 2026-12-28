"""Comprehensive test suite for CrossPet Linux port."""

from __future__ import annotations

import hashlib
import json
import os
import shlex
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))

from app.linux import notebook_scan, paths, placement, quota, wm  # noqa: E402
import tools.integrate as integrate  # noqa: E402


class PathsAndStoreTests(unittest.TestCase):
    def test_xdg_paths_and_override(self):
        with tempfile.TemporaryDirectory() as tmp:
            with mock.patch.dict(os.environ, {"XDG_DATA_HOME": tmp}, clear=False):
                os.environ.pop("CROSSPET_DATA_DIR", None)
                self.assertEqual(paths.data_dir(), Path(tmp) / "crosspet")
            with mock.patch.dict(os.environ, {"CROSSPET_DATA_DIR": tmp + "/custom"}, clear=False):
                self.assertEqual(paths.data_dir(), Path(tmp + "/custom"))

    def test_plugin_list(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "plugins"
            self.assertEqual(paths.plugin_list(root), [])
            for name in ["b", "a", ".hidden", "empty"]:
                (root / name).mkdir(parents=True)
            for name in ["b", "a", ".hidden"]:
                (root / name / "plugin.js").write_text("", encoding="utf-8")
            (root / "stray.js").write_text("", encoding="utf-8")
            got = paths.plugin_list(root)
            self.assertEqual([p["id"] for p in got], ["a", "b"])
            script = root / "a" / "plugin.js"
            self.assertTrue(got[0]["src"].startswith(script.as_uri() + "?v="))
            self.assertEqual(paths.plugin_list(root), got)
            self.assertEqual(got[0]["hash"], hashlib.sha256(b"").hexdigest())
            # 认内容：只动时间不算变，时间和大小一样、内容不同要算变
            info = script.stat()
            script.write_text("aa", encoding="utf-8")
            first = paths.plugin_list(root)
            script.write_text("bb", encoding="utf-8")
            os.utime(script, ns=(info.st_atime_ns, info.st_mtime_ns))
            changed = paths.plugin_list(root)
            self.assertNotEqual(changed[0]["hash"], first[0]["hash"])
            os.utime(script)
            self.assertEqual(paths.plugin_list(root), changed)
            self.assertNotEqual(changed[0]["src"], got[0]["src"])
            self.assertEqual(changed[1], got[1])
            script.unlink()
            self.assertEqual(paths.plugin_list(root), [got[1]])

    def test_config_store_and_ledger(self):
        with tempfile.TemporaryDirectory() as tmp:
            cfg = paths.ConfigStore(Path(tmp) / "config.json")
            cfg.set("size", 1.2)
            cfg.set("multiPets", True)
            cfg.set("names", {"claude": "小克"})
            cfg2 = paths.ConfigStore(Path(tmp) / "config.json")
            self.assertAlmostEqual(cfg2.get_float("size"), 1.2)
            self.assertTrue(cfg2.get_bool("multiPets"))
            self.assertEqual(cfg2.get_dict("names"), {"claude": "小克"})
            cfg2.remove("multiPets")
            self.assertFalse(cfg2.get_bool("multiPets", False))

            ledger_file = Path(tmp) / "events.jsonl"
            for i in range(241):
                paths.Ledger.append(ledger_file, {"i": i}, keep=200)
            lines = ledger_file.read_text(encoding="utf-8").splitlines()
            self.assertEqual(len(lines), 200)
            self.assertEqual(json.loads(lines[-1])["i"], 240)


class PlacementTests(unittest.TestCase):
    def test_place_window_anchors_top_down(self):
        # Corner preserves top-left
        r = placement.place_window(placement.Rect(100, 200, 156, 217.2), 252, 265.8, 37.2, 61.8, "corner", 1000)
        self.assertEqual((r.x, r.y, r.w, r.h), (100, 200, 252, 265.8))

        # Bottom keeps bottom-center fixed
        r = placement.place_window(placement.Rect(100, 200, 260, 362), 156, 217.2, 62, 37.2, "bottom", 1000)
        self.assertAlmostEqual(r.mid_x, 230.0)
        self.assertAlmostEqual(r.max_y, 562.0)

        # Feet keeps character foot line fixed and clamps downward overflow
        r = placement.place_window(placement.Rect(100, 200, 156, 217.2), 252, 265.8, 37.2, 61.8, "feet", 1000)
        self.assertAlmostEqual(r.mid_x, 178.0)
        self.assertAlmostEqual(r.max_y - 61.8, (200 + 217.2) - 37.2)

        r_clamp = placement.place_window(placement.Rect(100, 770, 156, 217.2), 252, 265.8, 37.2, 61.8, "feet", 1000)
        self.assertAlmostEqual(r_clamp.max_y, 1000.0)

    def test_dock_and_notebook_and_yield_and_semver(self):
        vf = placement.Rect(0, 30, 1920, 1050)
        self.assertEqual(placement.dock_side(placement.Rect(-60, 400, 260, 362), vf, 78, False, False), "left")
        self.assertIsNone(placement.dock_side(placement.Rect(-60, 400, 260, 362), vf, 78, True, False))
        self.assertEqual(placement.dock_side(placement.Rect(1720, 400, 260, 362), vf, 78, False, False), "right")

        # #77：同一边叠住的挪开，错开着的、另一边的不动
        right, main = placement.Rect(0, 0, 1920, 1040), placement.Rect(1582, 469, 338, 471)
        self.assertEqual(placement.companion_dock_spot(placement.Rect(1600, 219, 338, 471), [main], "right", right).y, 219)
        self.assertEqual(placement.companion_dock_spot(placement.Rect(-20, 469, 338, 471), [main], "left", right).y, 469)
        self.assertGreaterEqual(abs(placement.companion_dock_spot(main, [main], "right", right).y - 469), 394)
        clamped = placement.dock_clamp_y(placement.Rect(0, -100, 260, 362), vf)
        self.assertEqual(clamped.y, 30)

        self.assertTrue(placement.dock_busy([("thinking", 100)], since=90, now=150))
        self.assertFalse(placement.dock_busy([("thinking", 80)], since=90, now=150))
        self.assertFalse(placement.dock_busy([("idle", 100)], since=90, now=150))

        nb = placement.notebook_frame(placement.Rect(1600, 300, 260, 362), 408, 560, vf)
        self.assertLessEqual(nb.max_x, vf.max_x)
        self.assertEqual(nb.y, 300)

        self.assertTrue(placement.yield_next(False, True, True))
        self.assertFalse(placement.yield_next(True, False, True))
        self.assertTrue(placement.is_newer("1.3.0", "1.3.0-beta.1"))
        self.assertTrue(placement.is_newer("1.3.0-beta.2", "1.3.0-beta.1"))
        self.assertFalse(placement.is_newer("1.3.0-beta.1", "1.3.0"))

    def test_companion_slots_non_overlapping_and_in_bounds(self):
        vf = placement.Rect(0, 30, 1920, 1050)
        main = placement.Rect(1620, 600, 260, 362)
        slots = placement.companion_slots(main, 10, 260, 362, vf)
        self.assertEqual(len(slots), 10)
        for s in slots:
            self.assertGreaterEqual(s.min_x, vf.min_x - 0.01)
            self.assertLessEqual(s.max_x, vf.max_x + 0.01)
            self.assertGreaterEqual(s.min_y, vf.min_y - 0.01)
            self.assertLessEqual(s.max_y, vf.max_y + 0.01)
            self.assertFalse(placement.core_rect(s).intersects(placement.core_rect(main), inset=0.5))
        for i in range(len(slots)):
            for j in range(i):
                self.assertFalse(placement.core_rect(slots[i]).intersects(placement.core_rect(slots[j]), inset=0.5))

        picked = placement.companion_pick(main, [slots[0]], slots[1], 6, 260, 362, vf)
        self.assertEqual(picked, slots[1])


class QuotaAndNotebookTests(unittest.TestCase):
    def test_antigravity_fixtures(self):
        fdir = REPO / "tests/fixtures/antigravity"

        def load(name: str) -> dict:
            obj = json.loads((fdir / f"{name}.json").read_text(encoding="utf-8"))
            return quota.AntigravityQuota.antigravity_parse(obj) or {}

        q = load("ultra-only-model")
        self.assertTrue(q["text"].split(" ｜ ")[0].startswith("Gemini 剩余 100%"))
        self.assertEqual(q["text"].split(" ｜ ")[1], "Claude/GPT 剩余 100%")
        self.assertFalse(q["low"])

        q = load("gemini-used-up")
        self.assertTrue(q["text"].startswith("Gemini 剩余 0%"))
        self.assertTrue(q["low"])

        q = load("summary-multi-pool")
        self.assertEqual(
            [b["label"] for b in q["bars"]],
            ["Gemini 5小时", "Gemini 本周", "Argon 本周", "Claude/GPT 5小时", "Claude/GPT 本周"],
        )
        self.assertEqual([b["left"] for b in q["bars"]], [1, 0.99, 0.46, 1, 1])

        q = load("summary-argon-merged")
        self.assertEqual(len(q["text"].split(" ｜ ")), 2)
        self.assertNotIn("Argon", q["text"])
        self.assertEqual([b["group"] for b in q["bars"]], ["Gemini", "Gemini", "Claude/GPT", "Claude/GPT"])

        q = load("summary-no-reset")
        self.assertEqual(q["bars"], [{"label": "Gemini 本周", "left": 0.7, "group": "Gemini"}])
        self.assertEqual(load("summary-empty"), {})

        cq = load("cli-usage")
        self.assertIn("Gemini 5小时 剩余 70%", cq["text"])
        self.assertIn("Claude/GPT 本周 剩余 50%", cq["text"])
        self.assertEqual([b["label"] for b in cq["bars"]], ["Gemini 5小时", "Gemini 本周", "Claude/GPT 5小时", "Claude/GPT 本周"])
        cg_5h = next(b for b in cq["bars"] if b["label"] == "Claude/GPT 5小时")
        self.assertNotIn("reset", cg_5h)

    def test_antigravity_hub_selection(self):
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            d2 = d / "cli"
            d2.mkdir()
            self.assertIsNone(quota.AntigravityQuota.antigravity_hub([d, d2]))
            pid = os.getpid()
            (d / "hub_51881.json").write_text(
                json.dumps({"pid": pid, "httpsPort": 51880, "csrfToken": "tok-live"}),
                encoding="utf-8",
            )
            (d / "hub_40001.json").write_text(
                json.dumps({"pid": 9999999, "httpsPort": 40000, "csrfToken": "tok-dead"}),
                encoding="utf-8",
            )
            res = quota.AntigravityQuota.antigravity_hub([d, d2])
            self.assertEqual((res.pid, res.token, res.https, res.http), (pid, "tok-live", 51880, None))

            (d2 / "hub_61881.json").write_text(
                json.dumps({"pid": pid, "httpsPort": 61880, "csrfToken": "tok-cli"}),
                encoding="utf-8",
            )
            os.utime(d2 / "hub_61881.json", (time.time() + 10, time.time() + 10))
            res2 = quota.AntigravityQuota.antigravity_hub([d, d2])
            self.assertEqual((res2.pid, res2.token, res2.https), (pid, "tok-cli", 61880))

            # 2.42 起：httpsPort 写 0 = 没开
            (d / "hub_60808.json").write_text(
                json.dumps({"pid": pid, "httpsPort": 0, "httpPort": 60808, "lsVersion": "2.42.0", "csrfToken": "tok-http"}),
                encoding="utf-8",
            )
            os.utime(d / "hub_60808.json", (time.time() + 20, time.time() + 20))
            res3 = quota.AntigravityQuota.antigravity_hub([d, d2])
            self.assertEqual((res3.https, res3.http, res3.version), (None, 60808, "2.42.0"))

    def test_antigravity_routes_order(self):
        r = quota.AntigravityQuota.routes
        self.assertEqual(r(None, 51880, 51881, []), [("https", 51880), ("http", 51881)])
        self.assertEqual(r(("http", 7), None, 7, []), [("http", 7)])
        self.assertEqual(r(None, None, 8, [8, 9]), [("http", 8), ("https", 8), ("https", 9), ("http", 9)])

    def test_antigravity_live_connection(self):
        def ask(mode, cached=None):
            with tempfile.TemporaryDirectory() as tmp:
                srv = subprocess.Popen([sys.executable, str(REPO / "tests/fake_antigravity.py"), mode, tmp],
                                       stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
                try:
                    ports = json.loads(srv.stdout.readline())["ports"]
                    svc = quota.AntigravityQuota.antigravity_hub(Path(tmp))
                    with mock.patch.object(quota.AntigravityQuota, "listening_ports", return_value=ports) as lp:
                        res = quota.AntigravityQuota.ask_service(svc, cached)
                    return (*res, lp.called, (Path(tmp) / "leaked").exists())
                finally:
                    srv.communicate("")

        for mode, scheme in (("http", "http"), ("https", "https")):
            q, route, tried, looked, _ = ask(mode)
            self.assertTrue(q and q["text"].startswith("Gemini"), mode)
            self.assertEqual((route[0], tried, looked), (scheme, [], False))
        for mode in ("moved", "nofields"):
            q, route, _tried, looked, _ = ask(mode)
            self.assertTrue(q, mode)
            self.assertEqual((route[0], looked), ("http", True))
        q, route, tried, _, _ = ask("http", cached=("https", 1))   # 记住的连法失效了：重新找
        self.assertTrue(q)
        self.assertEqual(len(tried), 1)
        q, route, tried, _, _ = ask("denied")
        self.assertIsNone(q)
        self.assertTrue(any("HTTP 401" in t for t in tried), tried)
        self.assertNotIn("tok-fake", " ".join(tried))
        q, _, tried, _, leaked = ask("redirect")
        self.assertIsNone(q)
        self.assertFalse(leaked)
        self.assertTrue(any("HTTP 302" in t for t in tried), tried)

    def test_antigravity_unread_after_a_minute(self):
        f = quota.AntigravityQuota.unread_due
        self.assertFalse(f(None, 100.0))
        self.assertFalse(f(100.0, 130.0))
        self.assertTrue(f(100.0, 160.0))

    def test_antigravity_cli_query_and_cooldown(self):
        fake = str(REPO / "tests/fake_agy.py")
        with mock.patch.dict(os.environ, {"FAKE_AGY_MODE": "ok"}):
            q, err, _ms = quota.AntigravityQuota.query_cli(fake, timeout=3.0)
        self.assertIsNone(err)
        self.assertIsNotNone(q)
        self.assertIn("Gemini 5小时 剩余 70%", q["text"])

        with mock.patch.dict(os.environ, {"FAKE_AGY_MODE": "noisy"}):
            q_noisy, err_noisy, _ms = quota.AntigravityQuota.query_cli(fake, timeout=3.0)
        self.assertIsNone(err_noisy)
        self.assertEqual(q_noisy, q)

        with mock.patch.dict(os.environ, {"FAKE_AGY_MODE": "auth"}):
            q_auth, err_auth, _ms = quota.AntigravityQuota.query_cli(fake, timeout=3.0)
        self.assertIsNone(q_auth)
        self.assertIn("not logged into Antigravity", err_auth or "")

        with mock.patch.dict(os.environ, {"FAKE_AGY_MODE": "stderr"}):
            q_stderr, err_stderr, _ms = quota.AntigravityQuota.query_cli(fake, timeout=3.0)
        self.assertIsNone(q_stderr)
        self.assertIn("connection refused", err_stderr or "")

        with mock.patch.dict(os.environ, {"FAKE_AGY_MODE": "garbage"}):
            q_bad, err_bad, _ms = quota.AntigravityQuota.query_cli(fake, timeout=3.0)
        self.assertIsNone(q_bad)
        self.assertIn("JSON", err_bad or "")

        with mock.patch.dict(os.environ, {"FAKE_AGY_MODE": "hang"}):
            q_hang, err_hang, _ms = quota.AntigravityQuota.query_cli(fake, timeout=0.2)
        self.assertIsNone(q_hang)
        self.assertIn("超时", err_hang or "")

        self.assertTrue(quota.AntigravityQuota.agy_cli_tick_due(120, 30))
        self.assertFalse(quota.AntigravityQuota.agy_cli_tick_due(60, 30))
        self.assertFalse(quota.AntigravityQuota.agy_cli_tick_due(200, None))
        self.assertTrue(quota.AntigravityQuota.agy_cli_tick_due(300, None))
        self.assertTrue(quota.AntigravityQuota.agy_cli_due("now", 0, None))
        self.assertTrue(quota.AntigravityQuota.agy_cli_due("turnEnd", 25, None))
        self.assertFalse(quota.AntigravityQuota.agy_cli_due("turnEnd", 10, None))
        self.assertFalse(quota.AntigravityQuota.agy_cli_due("front", 999, None))
        self.assertFalse(quota.AntigravityQuota.agy_cli_due("event", 999, None))

    def test_codex_quota_live_and_tick(self):
        fake = str(REPO / "tests/fake_codex.py")
        with mock.patch.dict(os.environ, {"FAKE_CODEX_MODE": "ok"}):
            rl, err, _ms = quota.CodexQuotaSource.query_live(fake, timeout=3.0)
        self.assertIsNone(err)
        self.assertIsNotNone(rl)
        self.assertIn("已用", quota.CodexQuotaSource.brief(rl))

        with mock.patch.dict(os.environ, {"FAKE_CODEX_MODE": "auth"}):
            rl2, err2, _ms2 = quota.CodexQuotaSource.query_live(fake, timeout=3.0)
        self.assertIsNone(rl2)
        self.assertIn("authentication", err2 or "")

        self.assertTrue(quota.CodexQuotaSource.codex_tick_due(58, 30))
        self.assertFalse(quota.CodexQuotaSource.codex_tick_due(40, 30))
        self.assertFalse(quota.CodexQuotaSource.codex_tick_due(58, None))
        self.assertTrue(quota.CodexQuotaSource.codex_tick_due(118, None))

    def test_notebook_scan_fixture(self):
        home = REPO / "tests/fixtures/notebook/home"
        want = json.loads((REPO / "tests/fixtures/notebook/expected.json").read_text(encoding="utf-8"))
        got = notebook_scan.scan_all(home, {})
        self.assertEqual(got, want)


class HyprlandAndIPCTests(unittest.TestCase):
    def test_hyprland_backend_with_mock_sockets(self):
        with tempfile.TemporaryDirectory() as tmp:
            sock_path = Path(tmp) / ".socket.sock"
            ev_path = Path(tmp) / ".socket2.sock"

            monitors_json = [
                {
                    "id": 0,
                    "name": "eDP-1",
                    "x": 0,
                    "y": 0,
                    "width": 2560,
                    "height": 1600,
                    "scale": 2.0,
                    "transform": 0,
                    "reserved": [0, 32, 0, 0],
                    "focused": True,
                    "activeWorkspace": {"id": 1, "name": "1"},
                },
                {
                    "id": 1,
                    "name": "DP-1",
                    "x": 1280,
                    "y": 0,
                    "width": 1920,
                    "height": 1080,
                    "scale": 1.0,
                    "transform": 1,
                    "reserved": [0, 0, 0, 0],
                    "focused": False,
                    "activeWorkspace": {"id": 2, "name": "2"},
                },
            ]
            workspaces_json = [
                {"id": 1, "name": "1", "monitor": "eDP-1", "hasfullscreen": False},
                {"id": 2, "name": "2", "monitor": "DP-1", "hasfullscreen": True},
            ]
            active_json = {
                "class": "kitty",
                "initialClass": "kitty",
                "title": "nvim",
                "pid": os.getpid(),
                "fullscreen": 0,
                "monitor": 0,
            }
            clients_json = [
                active_json,
                {"class": "Cursor", "initialClass": "cursor", "pid": 0},
            ]

            stop = threading.Event()
            srv = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            srv.bind(str(sock_path))
            srv.listen(8)
            srv.settimeout(0.2)

            def serve_queries():
                while not stop.is_set():
                    try:
                        conn, _ = srv.accept()
                    except socket.timeout:
                        continue
                    except OSError:
                        break
                    with conn:
                        cmd = conn.recv(4096).decode("utf-8", errors="ignore").strip()
                        if cmd == "j/monitors":
                            conn.sendall(json.dumps(monitors_json).encode("utf-8"))
                        elif cmd == "j/workspaces":
                            conn.sendall(json.dumps(workspaces_json).encode("utf-8"))
                        elif cmd == "j/activewindow":
                            conn.sendall(json.dumps(active_json).encode("utf-8"))
                        elif cmd == "j/clients":
                            conn.sendall(json.dumps(clients_json).encode("utf-8"))
                        elif cmd == "cursorpos":
                            conn.sendall(b"420, 315")

            t = threading.Thread(target=serve_queries, daemon=True)
            t.start()

            ev_srv = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            ev_srv.bind(str(ev_path))
            ev_srv.listen(4)
            received_events: list[str] = []
            ev_done = threading.Event()

            def serve_events():
                conn, _ = ev_srv.accept()
                with conn:
                    conn.sendall(b"activewindow>>kitty,nvim\nfullscreen>>1\n")
                    time.sleep(0.2)

            te = threading.Thread(target=serve_events, daemon=True)
            te.start()

            try:
                backend = wm.HyprlandBackend(
                    signature="test",
                    socket_path=sock_path,
                    event_socket_path=ev_path,
                    dispatcher=lambda fn: fn(),
                )
                mons = backend.monitors()
                self.assertEqual(len(mons), 2)
                self.assertEqual((mons[0].w, mons[0].h, mons[0].work_y, mons[0].work_h), (1280.0, 800.0, 32.0, 768.0))
                # transform=1 swaps width & height
                self.assertEqual((mons[1].w, mons[1].h), (1080.0, 1920.0))

                aw = backend.active_window()
                self.assertIsNotNone(aw)
                self.assertEqual(aw.win_class, "kitty")
                self.assertEqual(aw.monitor_name, "eDP-1")

                self.assertFalse(backend.is_fullscreen_on("eDP-1"))
                self.assertTrue(backend.is_fullscreen_on("DP-1"))
                self.assertEqual(backend.cursor_pos(), (420.0, 315.0))
                classes = backend.running_classes()
                self.assertIn("kitty", classes)
                self.assertIn("cursor", classes)

                def on_ev(ev_name: str):
                    received_events.append(ev_name)
                    if len(received_events) >= 2:
                        ev_done.set()

                backend.start_events(on_ev)
                self.assertTrue(ev_done.wait(timeout=2.0))
                self.assertEqual(received_events, ["activewindow", "fullscreen"])
                backend.stop()
            finally:
                stop.set()
                srv.close()
                ev_srv.close()

    def test_control_ipc_roundtrip(self):
        with tempfile.TemporaryDirectory() as tmp:
            sock = Path(tmp) / "crosspet.sock"
            seen: list[str] = []
            srv = wm.ControlServer(
                handler=lambda cmd: (seen.append(cmd), {"ok": True, "cmd": cmd})[1],
                sock_path=sock,
                dispatcher=lambda fn: fn(),
            )
            srv.start()
            try:
                resp = wm.send_control_command("toggle", sock_path=sock)
                self.assertEqual(resp, {"ok": True, "cmd": "toggle"})
                self.assertEqual(seen, ["toggle"])
            finally:
                srv.stop()


class LinuxIntegrateAndProbeTests(unittest.TestCase):
    def test_linux_integrate_rewrites_commands(self):
        with tempfile.TemporaryDirectory() as tmp:
            sup = Path(tmp) / "data"
            with mock.patch.object(integrate, "SUPPORT", sup):
                tpl = integrate.load_template(REPO / "integrations/qwen/hooks.json")
                entries = [c for gs in tpl["hooks"].values() for g in gs for c in g["hooks"]]
                expected_prefix = f"{shlex.quote(sys.executable)} {shlex.quote(str(sup / 'crosspet-hook.py'))}"
                for e in entries:
                    self.assertTrue(e["command"].startswith(expected_prefix), e["command"])
                    self.assertTrue(e["command"].endswith(" qwen"))
                self.assertTrue((sup / "crosspet-hook.py").exists())

                kcmd = integrate.kimi_command()
                self.assertEqual(kcmd, f"{expected_prefix} kimi")

                ctpl = integrate.load_cursor_template()
                centries = [e for arr in ctpl["hooks"].values() for e in arr]
                cprefix = f"{shlex.quote(sys.executable)} {shlex.quote(str(sup / 'crosspet-cursor-bridge.py'))}"
                for e in centries:
                    self.assertTrue(e["command"].startswith(cprefix), e["command"])
                self.assertTrue((sup / "crosspet-cursor-bridge.py").exists())

    def test_cli_probes_smoke(self):
        def run_probe(*args: str) -> str:
            res = subprocess.run(
                [sys.executable, "-m", "app.linux.main", *args],
                cwd=str(REPO),
                capture_output=True,
                text=True,
                timeout=8,
            )
            self.assertEqual(res.returncode, 0, res.stderr)
            return res.stdout.strip()

        out = run_probe("--window-place-probe", "corner", "100", "200", "156", "217.2", "252", "265.8", "37.2", "61.8", "1000")
        self.assertEqual(out, "100 200 252 265.8")

        self.assertEqual(run_probe("--codex-tick-probe", "58", "30"), "yes")
        self.assertEqual(run_probe("--codex-tick-probe", "58", "-1"), "no")

        agy_out = json.loads(run_probe("--agy-quota-probe", str(REPO / "tests/fixtures/antigravity/summary-live.json")))
        self.assertIn("Gemini", agy_out["text"])

        wm_out = json.loads(run_probe("--wm-info"))
        self.assertIn("backend", wm_out)

    def test_input_region_reset_when_unhidden_without_hit_rects(self):
        from app.linux import window

        class _StubWin:
            def __init__(self):
                self.regions = []
                self.draws = 0

            def input_shape_combine_region(self, reg):
                self.regions.append(reg)

            def queue_draw(self):
                self.draws += 1

        surf = object.__new__(window.PetSurface)
        surf.win = _StubWin()
        surf.hidden = True
        surf.yielding = False
        surf._has_hit_rects = False
        surf._hit_rects = []
        surf.zoom = 1.5
        surf.use_layer_shell = False

        # Hidden -> empty cairo.Region()
        window.PetSurface._apply_input_region(surf)
        self.assertEqual(len(surf.win.regions), 1)
        self.assertIsNotNone(surf.win.regions[-1])
        self.assertEqual(surf.win.regions[-1].num_rectangles(), 0)

        # Unhidden without hitRects (notebook window) -> None resets to full-window input
        surf.hidden = False
        window.PetSurface._apply_input_region(surf)
        self.assertIsNone(surf.win.regions[-1])

        # With hitRects -> scaled non-empty region
        surf._has_hit_rects = True
        surf._hit_rects = [placement.Rect(10, 20, 30, 40)]
        window.PetSurface._apply_input_region(surf)
        reg = surf.win.regions[-1]
        self.assertEqual(reg.num_rectangles(), 1)
        rect = reg.get_rectangle(0)
        self.assertEqual((rect.x, rect.y, rect.width, rect.height), (15, 30, 45, 60))

    def test_no_undefined_self_attributes_in_linux_shell(self):
        import ast

        all_classes: dict[str, tuple[Path, ast.ClassDef, set[str], set[str]]] = {}
        mixin_names: set[str] = set()
        for py_path in sorted((REPO / "app" / "linux").glob("*.py")):
            tree = ast.parse(py_path.read_text(encoding="utf-8"), str(py_path))
            for node in ast.walk(tree):
                if not isinstance(node, ast.ClassDef):
                    continue
                defined: set[str] = set()
                for item in node.body:
                    if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)):
                        defined.add(item.name)
                    elif isinstance(item, ast.Assign):
                        for t in item.targets:
                            if isinstance(t, ast.Name):
                                defined.add(t.id)
                    elif isinstance(item, ast.AnnAssign) and isinstance(item.target, ast.Name):
                        defined.add(item.target.id)
                for sub in ast.walk(node):
                    if isinstance(sub, ast.Assign):
                        for t in sub.targets:
                            if isinstance(t, ast.Attribute) and isinstance(t.value, ast.Name) and t.value.id == "self":
                                defined.add(t.attr)
                    elif isinstance(sub, ast.AnnAssign):
                        if (
                            isinstance(sub.target, ast.Attribute)
                            and isinstance(sub.target.value, ast.Name)
                            and sub.target.value.id == "self"
                        ):
                            defined.add(sub.target.attr)
                used = {
                    sub.attr
                    for sub in ast.walk(node)
                    if isinstance(sub, ast.Attribute) and isinstance(sub.value, ast.Name) and sub.value.id == "self"
                }
                all_classes[node.name] = (py_path, node, defined, used)
                for base in node.bases:
                    if isinstance(base, ast.Name):
                        mixin_names.add(base.id)

        for name, (py_path, node, defined, used) in all_classes.items():
            if name in mixin_names:
                continue
            combined_defined = set(defined)
            combined_used = set(used)
            for base in node.bases:
                if isinstance(base, ast.Name) and base.id in all_classes:
                    _, _, b_def, b_use = all_classes[base.id]
                    combined_defined |= b_def
                    combined_used |= b_use
            self.assertEqual(sorted(combined_used - combined_defined), [], f"{py_path.name}:{node.name}")

    def test_poll_states_and_timer_resilience(self):
        from app.linux import app as linux_app

        class _StubWM:
            name = "wayland"

            def active_window(self):
                return None

            def is_fullscreen_on(self, _mon_name):
                return False

        class _StubSurface:
            layer_mode = "overlay"

            def current_monitor(self):
                return None

            def set_layer(self, mode):
                self.layer_mode = mode

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            data = tmp_path / "data"
            st = tmp_path / "state"
            data.mkdir()
            st.mkdir()

            inst = object.__new__(linux_app.CrossPetApp)
            inst.root = data
            inst.src_root = REPO
            inst.state_dir = st
            inst.config = paths.ConfigStore(data / "config.json")
            inst.ready = True
            inst.character_ids = ["gemini", "claude"]
            inst.current_id = "gemini"
            inst.stamps = {}
            inst.last_pose = {}
            inst.pause_real_events = False
            inst.follow_event_gen = 0
            inst.user_hidden = False
            inst.hidden_for_fullscreen = False
            inst.fullscreen_override = False
            inst.fullscreen_checked_at = time.monotonic()
            inst.dock = None
            inst.companions = {}
            inst.leaving_companions = []
            inst.page_gathering = False
            inst.client_state_seen = set()
            inst.char_states = {}
            inst.sessions_text = {}
            inst.quota_code = {}
            inst.quota_seq = 0
            inst.agy_route = None
            inst.agy_unread_since = None
            inst.agy_last = None
            inst.agy_live = False
            inst.agy_live_at = 0.0
            inst.agy_busy_at = None
            inst.agy_in_flight = False
            inst.agy_pending_force = False
            inst._agy_hub_sig = None
            inst.app_to_character = {}
            inst.wm = _StubWM()
            inst.surface = _StubSurface()

            js_calls: list[str] = []
            dev_calls: list[str] = []
            inst.js = lambda code, cb=None: js_calls.append(code)
            inst.dev_js = lambda code: dev_calls.append(code)
            inst.events_dir.mkdir(parents=True, exist_ok=True)

            # 1. Fresh state + sessions triggers applyCharState, setSessions, last_pose, and pet.jsonl played
            now = time.time()
            (st / "gemini-state.json").write_text(
                json.dumps({"pose": "thinking", "event": "PreInvocation", "tool": "", "ts": now}),
                encoding="utf-8",
            )
            (st / "gemini-sessions.json").write_text(
                json.dumps({"s1": {"pose": "running", "event": "PreToolUse", "ts": now, "client": "antigravity"}}),
                encoding="utf-8",
            )
            inst.poll_states()

            self.assertTrue(any(c.startswith('applyCharState("gemini",') for c in js_calls), js_calls)
            self.assertTrue(any(c.startswith('setSessions("gemini",') for c in js_calls), js_calls)
            self.assertEqual(inst.last_pose["gemini"][0], "thinking")
            rows = [json.loads(line) for line in inst.pet_events_url.read_text(encoding="utf-8").splitlines()]
            self.assertEqual(rows[-1]["char"], "gemini")
            self.assertEqual(rows[-1]["ev"], "PreInvocation")
            self.assertEqual(rows[-1]["result"], "played")

            # 2. Stale (>600s) state is skipped without calling applyCharState
            js_calls.clear()
            stale_file = st / "claude-state.json"
            stale_file.write_text(
                json.dumps({"pose": "running", "event": "PreToolUse", "ts": now - 700}),
                encoding="utf-8",
            )
            os.utime(stale_file, (now - 700, now - 700))
            inst.poll_states()

            self.assertFalse(any("applyCharState" in c for c in js_calls), js_calls)
            rows = [json.loads(line) for line in inst.pet_events_url.read_text(encoding="utf-8").splitlines()]
            self.assertEqual((rows[-1]["char"], rows[-1]["result"], rows[-1]["detail"]), ("claude", "skipped", "stale"))

            # 3. pause_real_events logs skipped/paused without calling applyCharState
            js_calls.clear()
            inst.pause_real_events = True
            (st / "gemini-state.json").write_text(
                json.dumps({"pose": "happy", "event": "Stop", "ts": now + 1}),
                encoding="utf-8",
            )
            os.utime(st / "gemini-state.json", (now + 1, now + 1))
            inst.poll_states()

            self.assertFalse(any("applyCharState" in c for c in js_calls), js_calls)
            rows = [json.loads(line) for line in inst.pet_events_url.read_text(encoding="utf-8").splitlines()]
            self.assertEqual((rows[-1]["char"], rows[-1]["result"], rows[-1]["detail"]), ("gemini", "skipped", "paused"))

            # 4. _timer_poll_states returns True even when poll_states raises
            inst.poll_states = mock.Mock(side_effect=RuntimeError("boom"))
            with mock.patch.object(linux_app, "app_log"):
                self.assertTrue(inst._timer_poll_states())

            # 5. _mark_launched registers launcher symlink when missing
            src_bundle = tmp_path / "bundle"
            src_bundle.mkdir()
            wrapper = src_bundle / "crosspet"
            wrapper.write_text("#!/bin/sh\n", encoding="utf-8")
            wrapper.chmod(0o755)
            inst.src_root = src_bundle
            inst._mark_launched()
            self.assertEqual((data / "launcher").resolve(), wrapper.resolve())

    def test_antigravity_quota_daemon_and_turn_triggers(self):
        from app.linux import app as linux_app

        class _StubWM:
            name = "wayland"

            def active_window(self):
                return None

            def is_fullscreen_on(self, _mon_name):
                return False

        class _StubSurface:
            layer_mode = "overlay"

            def current_monitor(self):
                return None

            def set_layer(self, mode):
                self.layer_mode = mode

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            data = tmp_path / "data"
            st = tmp_path / "state"
            daemon = tmp_path / "daemon"
            data.mkdir()
            st.mkdir()
            daemon.mkdir()

            inst = object.__new__(linux_app.CrossPetApp)
            inst.root = data
            inst.src_root = REPO
            inst.state_dir = st
            inst.config = paths.ConfigStore(data / "config.json")
            inst.config.set("agyQuota", True)
            inst.ready = True
            inst.character_ids = ["gemini", "claude"]
            inst.current_id = "gemini"
            inst.stamps = {}
            inst.last_pose = {}
            inst.pause_real_events = False
            inst.follow_event_gen = 0
            inst.user_hidden = False
            inst.hidden_for_fullscreen = False
            inst.fullscreen_override = False
            inst.fullscreen_checked_at = time.monotonic()
            inst.dock = None
            inst.companions = {}
            inst.leaving_companions = []
            inst.page_gathering = False
            inst.client_state_seen = set()
            inst.char_states = {}
            inst.sessions_text = {}
            inst.quota_code = {}
            inst.quota_seq = 0
            inst.agy_route = None
            inst.agy_unread_since = None
            inst.agy_last = None
            inst.agy_live = False
            inst.agy_live_at = 0.0
            inst.agy_busy_at = None
            inst.agy_in_flight = False
            inst.agy_pending_force = False
            inst._agy_hub_sig = None
            inst.app_to_character = {}
            inst.wm = _StubWM()
            inst.surface = _StubSurface()

            js_calls: list[str] = []
            dev_calls: list[str] = []
            inst.js = lambda code, cb=None: js_calls.append(code)
            inst.dev_js = lambda code: dev_calls.append(code)
            inst.events_dir.mkdir(parents=True, exist_ok=True)

            # 1. Tick cadence thresholds
            self.assertFalse(quota.AntigravityQuota.antigravity_tick_due(9.0, None, has_live=False))
            self.assertTrue(quota.AntigravityQuota.antigravity_tick_due(10.0, None, has_live=False))
            self.assertFalse(quota.AntigravityQuota.antigravity_tick_due(13.0, 30.0, has_live=True))
            self.assertTrue(quota.AntigravityQuota.antigravity_tick_due(14.0, 30.0, has_live=True))
            self.assertFalse(quota.AntigravityQuota.antigravity_tick_due(27.0, None, has_live=True))
            self.assertTrue(quota.AntigravityQuota.antigravity_tick_due(28.0, None, has_live=True))

            # 2. In-memory stale fallback (no disk cache file written, matching baseline)
            inst._push_agy_stale()
            self.assertTrue(any("setQuota('gemini', null)" in c for c in js_calls), js_calls)
            self.assertFalse((data / "agy-quota-cache.json").exists())
            sample = {"text": "Gemini 5小时 剩余 98%", "low": False, "bars": []}
            inst.agy_last = (sample, 1700000000.0)
            js_calls.clear()
            inst._push_agy_stale()
            self.assertTrue(any('"source": "stale"' in c and "setQuota('gemini'" in c for c in js_calls), js_calls)

            # 3. Daemon hub watcher triggers immediate query on appear and marks stale on disappear
            refresh_calls: list[str] = []
            with (
                mock.patch.object(quota.AntigravityQuota, "daemon_dir", return_value=daemon),
                mock.patch.object(inst, "refresh_antigravity_quota", side_effect=lambda why="now": refresh_calls.append(why)),
            ):
                inst._check_antigravity_daemon()
                self.assertEqual(refresh_calls, [])

                hub_file = daemon / "hub_42399.json"
                hub_file.write_text(
                    json.dumps({"pid": os.getpid(), "httpsPort": 42399, "csrfToken": "tok-live"}),
                    encoding="utf-8",
                )
                inst.agy_live = True
                inst._check_antigravity_daemon()
                self.assertEqual(refresh_calls, ["daemon"])

                hub_file.unlink()
                js_calls.clear()
                inst._check_antigravity_daemon()
                self.assertFalse(inst.agy_live)
                self.assertTrue(any('"source": "stale"' in c for c in js_calls), js_calls)

            # 4. Gemini state transitions trigger event & turnEnd quota refreshes
            refresh_calls.clear()
            now = time.time()
            with mock.patch.object(inst, "refresh_antigravity_quota", side_effect=lambda why="now": refresh_calls.append(why)):
                (st / "gemini-state.json").write_text(
                    json.dumps({"pose": "thinking", "event": "PreInvocation", "tool": "", "ts": now}),
                    encoding="utf-8",
                )
                inst.poll_states()
                self.assertIsNotNone(inst.agy_busy_at)
                self.assertEqual(refresh_calls, ["event"])

                with mock.patch.object(linux_app.GLib, "timeout_add") as mock_to:
                    (st / "gemini-state.json").write_text(
                        json.dumps({"pose": "happy", "event": "Stop", "tool": "", "ts": now + 1}),
                        encoding="utf-8",
                    )
                    os.utime(st / "gemini-state.json", (now + 1, now + 1))
                    inst.poll_states()
                    self.assertIsNone(inst.agy_busy_at)
                    delays = [c.args[0] for c in mock_to.call_args_list]
                    self.assertIn(800, delays)
                    self.assertIn(3000, delays)

                # Non-Antigravity gemini-state.json events (Gemini CLI / multi-model host) must not trigger Antigravity quota
                refresh_calls.clear()
                (st / "gemini-state.json").write_text(
                    json.dumps({"pose": "happy", "event": "AfterAgent", "host": "gemini", "ts": now + 2}),
                    encoding="utf-8",
                )
                os.utime(st / "gemini-state.json", (now + 2, now + 2))
                inst.poll_states()
                self.assertEqual(refresh_calls, [])
                self.assertIsNone(inst.agy_busy_at)

                (st / "gemini-state.json").write_text(
                    json.dumps({"pose": "happy", "event": "Stop", "host": "cursor", "ts": now + 3}),
                    encoding="utf-8",
                )
                os.utime(st / "gemini-state.json", (now + 3, now + 3))
                inst.poll_states()
                self.assertEqual(refresh_calls, [])
                self.assertIsNone(inst.agy_busy_at)

            # 5. CLI fallback runs on "now" / due ticks and preserves live CLI quota during cooldown
            inst.agy_route = None
            inst.agy_unread_since = None
            inst.agy_last = None
            inst.agy_live = False
            inst.agy_source = None
            inst.agy_cli_at = -1e9
            inst.agy_live_at = 0.0
            inst.screens_asleep = False
            inst.user_hidden = False
            quota_calls: list[str] = []
            inst.quota_js = lambda _cid, code: quota_calls.append(code)
            fake_agy = str(REPO / "tests/fake_agy.py")

            class _SyncThread:
                def __init__(self, target=None, **_kwargs):
                    self._target = target

                def start(self):
                    if self._target:
                        self._target()

            with (
                mock.patch.dict(os.environ, {"CROSSPET_AGY_BIN": fake_agy, "FAKE_AGY_MODE": "ok"}),
                mock.patch.object(quota.AntigravityQuota, "daemon_dir", return_value=daemon),
                mock.patch.object(quota.AntigravityQuota, "antigravity_server", return_value=None),
                mock.patch("app.linux.app.threading.Thread", _SyncThread),
                mock.patch.object(linux_app.GLib, "idle_add", side_effect=lambda fn: fn()),
            ):
                inst.refresh_antigravity_quota("now")
                self.assertEqual(inst.agy_source, "cli")
                self.assertTrue(inst.agy_live)
                self.assertEqual(len(quota_calls), 1)
                self.assertIn("Gemini 5小时 剩余 70%", quota_calls[0])
                self.assertNotIn('"source": "stale"', quota_calls[0])

                # During cooldown (15s after CLI run), tick without daemon must NOT re-spawn CLI, mark live quota stale, or overwrite last_agy_note
                saved_note = inst.last_agy_note
                inst.agy_live_at = time.monotonic() - 100.0
                quota_calls.clear()
                with mock.patch.object(quota.AntigravityQuota, "query_cli") as mock_cli:
                    inst.refresh_antigravity_quota("tick")
                    mock_cli.assert_not_called()
                self.assertEqual(quota_calls, [])
                self.assertEqual(inst.last_agy_note, saved_note)

                # When CLI becomes due again but agy binary disappears, mark stale and reset agy_source
                inst.agy_cli_at = time.monotonic() - 400.0
                inst.agy_live_at = time.monotonic() - 400.0
                with mock.patch.dict(os.environ, {"CROSSPET_AGY_BIN": "/nonexistent/agy"}):
                    inst.refresh_antigravity_quota("tick")
                self.assertFalse(inst.agy_live)
                self.assertIsNone(inst.agy_source)
                self.assertEqual(len(quota_calls), 1)
                self.assertIn('"source": "stale"', quota_calls[0])
                self.assertIn("没找到 agy 命令", inst.last_agy_note)

            # 6. 服务开着却一直读不到、也从没读到过：满一分钟才说「暂时读不到」；Antigravity 关了就收起
            inst.agy_last = None
            inst.agy_unread_since = None
            svc = quota.AgyService(pid=os.getpid(), token="tok", http=1, version="9.9.9")
            with (
                mock.patch.dict(os.environ, {"CROSSPET_AGY_BIN": "/nonexistent/agy"}),
                mock.patch.object(quota.AntigravityQuota, "antigravity_hub", return_value=svc),
                mock.patch.object(quota.AntigravityQuota, "ask_service", return_value=(None, None, ["http 1 HTTP 401"])),
                mock.patch("app.linux.app.threading.Thread", _SyncThread),
                mock.patch.object(linux_app.GLib, "idle_add", side_effect=lambda fn: fn()),
                mock.patch.object(linux_app.GLib, "timeout_add"),
            ):
                quota_calls.clear()
                inst.refresh_antigravity_quota("now")
                self.assertIn("null", quota_calls[-1])
                self.assertIn("9.9.9", inst.last_agy_note)
                self.assertIn("http 1 HTTP 401", inst.last_agy_note)
                inst.agy_unread_since -= 61
                inst.refresh_antigravity_quota("now")
                self.assertIn('"unread": true', quota_calls[-1])

    def test_secondary_webview_select_stylesheet(self):
        import gi

        gi.require_version("WebKit2", "4.1")
        from gi.repository import WebKit2
        from app.linux import window

        css = window.SECONDARY_WEBVIEW_CSS
        self.assertIn("appearance: none", css)
        self.assertIn("var(--field", css)
        self.assertIn("var(--ink", css)
        self.assertIn("select option", css)
        ss = WebKit2.UserStyleSheet(
            css,
            WebKit2.UserContentInjectedFrames.ALL_FRAMES,
            WebKit2.UserStyleLevel.USER,
            None,
            None,
        )
        self.assertIsNotNone(ss)

    def test_transparent_webview_dirty_bounds_stylesheet(self):
        import gi

        gi.require_version("WebKit2", "4.1")
        from gi.repository import WebKit2
        from app.linux import window

        css = window.TRANSPARENT_WEBVIEW_CSS
        self.assertIn("#fit", css)
        self.assertIn("crosspet_dirty_bounds", css)
        ss = WebKit2.UserStyleSheet(
            css,
            WebKit2.UserContentInjectedFrames.ALL_FRAMES,
            WebKit2.UserStyleLevel.USER,
            None,
            None,
        )
        self.assertIsNotNone(ss)


class X11AndNonTilingWMTests(unittest.TestCase):
    def test_wm_cursor_pos_and_backend_detection(self):
        self.assertIsNone(wm.WMBackend().cursor_pos())
        self.assertIsNot(wm.X11Backend.cursor_pos, wm.WMBackend.cursor_pos)
        self.assertIn("qterminal", wm.TERMINAL_CLASSES)
        self.assertIn("lxterminal", wm.TERMINAL_CLASSES)

        with mock.patch.dict(
            os.environ,
            {
                "GDK_BACKEND": "x11",
                "HYPRLAND_INSTANCE_SIGNATURE": "fake-sig",
                "WAYLAND_DISPLAY": "wayland-1",
            },
            clear=False,
        ):
            self.assertIsInstance(wm.detect_wm_backend(), wm.X11Backend)

    def test_x11_running_classes_asks_each_window_once(self):
        with mock.patch("app.linux.wm.shutil.which", return_value="/usr/bin/xprop"):
            backend = wm.X11Backend()
        wins = {"0x1": "Cursor", "0x2": "kitty"}
        calls = []

        def fake(args):
            calls.append(args)
            if "-root" in args:
                return "" if wins is None else "_NET_CLIENT_LIST(WINDOW): window id # " + ", ".join(wins)
            return f'WM_CLASS(STRING) = "x", "{wins[args[1]]}"'

        with mock.patch.object(backend, "_run_xprop", side_effect=fake), mock.patch("app.linux.wm.scan_proc_names", side_effect=set):
            self.assertEqual(backend.running_classes(), {"x", "cursor", "kitty"})
            self.assertEqual(len(calls), 3)
            backend.running_classes()
            self.assertEqual(len(calls), 4)  # 窗口没变：只问一次列表
            keep, wins = wins, None
            self.assertEqual(backend.running_classes(), {"x", "cursor", "kitty"})  # 没问到列表：不当成都关了
            wins = keep
            del wins["0x1"]
            self.assertEqual(backend.running_classes(), {"x", "kitty"})

    def test_x11_active_window_wm_name_fallback(self):
        with mock.patch("app.linux.wm.shutil.which", return_value="/usr/bin/xprop"):
            backend = wm.X11Backend()

        def make_run(id_stdout: str):
            def _fake_run(cmd, **_kwargs):
                res = mock.Mock(returncode=0)
                if "-root" in cmd:
                    res.stdout = "_NET_ACTIVE_WINDOW(WINDOW): window id # 0x1a00007\n"
                else:
                    res.stdout = id_stdout
                return res

            return _fake_run

        net_wm_out = (
            'WM_CLASS(STRING) = "xfce4-terminal", "Xfce4-terminal"\n'
            "_NET_WM_PID(CARDINAL) = 1234\n"
            "_NET_WM_STATE(ATOM) = _NET_WM_STATE_FULLSCREEN\n"
            '_NET_WM_NAME(UTF8_STRING) = "CrossPet-Term"\n'
            'WM_NAME(STRING) = "Fallback-Ignored"\n'
        )
        with mock.patch("app.linux.wm.subprocess.run", side_effect=make_run(net_wm_out)):
            aw = backend.active_window()
        self.assertIsNotNone(aw)
        self.assertEqual(aw.win_class, "Xfce4-terminal")
        self.assertEqual(aw.initial_class, "xfce4-terminal")
        self.assertEqual(aw.title, "CrossPet-Term")
        self.assertEqual(aw.pid, 1234)
        self.assertTrue(aw.fullscreen)

        wm_name_only_out = (
            'WM_CLASS(STRING) = "xterm", "XTerm"\n'
            "_NET_WM_PID(CARDINAL) = 5678\n"
            "_NET_WM_STATE(ATOM) = \n"
            "_NET_WM_NAME:  not found.\n"
            'WM_NAME(STRING) = "CrossPet-Test-Term"\n'
        )
        with mock.patch("app.linux.wm.subprocess.run", side_effect=make_run(wm_name_only_out)):
            aw2 = backend.active_window()
        self.assertIsNotNone(aw2)
        self.assertEqual(aw2.win_class, "XTerm")
        self.assertEqual(aw2.title, "CrossPet-Test-Term")
        self.assertFalse(aw2.fullscreen)

    def test_x11_window_state_and_noncomposited_hide_show(self):
        from app.linux import window

        class _StubScreen:
            def __init__(self, composited: bool):
                self._composited = composited

            def is_composited(self):
                return self._composited

        class _StubWin:
            def __init__(self, composited: bool):
                self.screen = _StubScreen(composited)
                self.calls = []
                self.above = None
                self.below = None

            def get_screen(self):
                return self.screen

            def set_skip_taskbar_hint(self, val):
                self.calls.append(("taskbar", val))

            def set_skip_pager_hint(self, val):
                self.calls.append(("pager", val))

            def stick(self):
                self.calls.append(("stick",))

            def set_keep_above(self, val):
                self.above = val
                self.calls.append(("above", val))

            def set_keep_below(self, val):
                self.below = val
                self.calls.append(("below", val))

            def hide(self):
                self.calls.append(("hide",))

            def show_all(self):
                self.calls.append(("show_all",))

            def set_opacity(self, val):
                self.calls.append(("opacity", val))

            def set_size_request(self, w, h):
                self.calls.append(("size_req", w, h))

            def resize(self, w, h):
                self.calls.append(("resize", w, h))

            def move(self, x, y):
                self.calls.append(("move", x, y))

            def input_shape_combine_region(self, reg):
                self.calls.append(("input_region", reg is not None))

            def queue_draw(self):
                self.calls.append(("queue_draw",))

        surf = object.__new__(window.PetSurface)
        surf.win = _StubWin(composited=False)
        surf.use_layer_shell = False
        surf.hidden = False
        surf.yielding = False
        surf._has_hit_rects = False
        surf._hit_rects = []
        surf.zoom = 1.0
        surf.rect = placement.Rect(10, 20, 260, 362)
        surf.layer_mode = "overlay"

        window.PetSurface._apply_x11_window_state(surf)
        self.assertIn(("taskbar", True), surf.win.calls)
        self.assertIn(("pager", True), surf.win.calls)
        self.assertIn(("stick",), surf.win.calls)
        self.assertTrue(surf.win.above)
        self.assertFalse(surf.win.below)

        surf.layer_mode = "bottom"
        window.PetSurface._apply_x11_window_state(surf)
        self.assertFalse(surf.win.above)
        self.assertTrue(surf.win.below)

        surf.layer_mode = "top"
        window.PetSurface._apply_x11_window_state(surf)
        self.assertFalse(surf.win.above)
        self.assertFalse(surf.win.below)

        surf.win.calls.clear()
        window.PetSurface.set_hidden(surf, True)
        self.assertIn(("hide",), surf.win.calls)
        self.assertFalse(any(c[0] == "opacity" for c in surf.win.calls))

        surf.win.calls.clear()
        window.PetSurface.set_hidden(surf, False)
        self.assertIn(("show_all",), surf.win.calls)
        self.assertIn(("move", 10, 20), surf.win.calls)
        self.assertIn(("stick",), surf.win.calls)
        self.assertIn(("queue_draw",), surf.win.calls)
        self.assertFalse(any(c[0] == "opacity" for c in surf.win.calls))


class V142SyncTests(unittest.TestCase):
    def test_dock_counts_and_app_dock_busy_filter(self):
        from app.linux import app as linux_app

        # Single pet: everyone's work pops out main pet
        self.assertTrue(placement.dock_counts("claude", "deepseek", multi=False, react_to=None))
        # Multi-pet: own character, current, and reactTo match; unrelated character does not
        self.assertTrue(placement.dock_counts("deepseek", "deepseek", multi=True, react_to="glm"))
        self.assertTrue(placement.dock_counts("current", "deepseek", multi=True, react_to="glm"))
        self.assertTrue(placement.dock_counts("glm", "deepseek", multi=True, react_to="glm"))
        self.assertTrue(placement.dock_counts("gpt", "deepseek", multi=True, react_to="*"))
        self.assertTrue(placement.dock_counts("kimi", "deepseek", multi=True, react_to=["glm", "kimi"]))
        self.assertFalse(placement.dock_counts("gpt", "deepseek", multi=True, react_to=["glm", "kimi"]))
        self.assertFalse(placement.dock_counts("claude", "deepseek", multi=True, react_to=None))

        inst = object.__new__(linux_app.CrossPetApp)
        now = time.time()
        inst.docked_at = now - 60.0
        inst.current_id = "deepseek"
        inst.react_to = {"deepseek": "glm"}
        inst.character_ids = ["deepseek", "glm", "gpt"]
        inst.companions = {}
        inst.page_gathering = False
        inst.config = mock.Mock()
        inst.config.get_bool = mock.Mock(return_value=True)
        inst.last_pose = {"gpt": ("thinking", now - 5.0)}
        with mock.patch("app.linux.app.time.time", return_value=now):
            self.assertFalse(inst._dock_busy())
            inst.last_pose["glm"] = ("thinking", now - 5.0)
            self.assertTrue(inst._dock_busy())
            inst.last_pose = {"gpt": ("thinking", now - 5.0)}
            inst.config.get_bool = mock.Mock(return_value=False)
            self.assertTrue(inst._dock_busy())

    def test_qoder_minimax_integrations_and_host_matching(self):
        from app.linux import app as linux_app

        ids = [t[0] for t in linux_app.CrossPetApp.INTEGRATION_TARGETS]
        self.assertIn("qoder", ids)
        self.assertIn("minimax", ids)
        self.assertEqual(linux_app.CrossPetApp.SEEN_KEYS.get("qoder"), "qoder")
        self.assertEqual(linux_app.CrossPetApp.SEEN_KEYS.get("minimax"), "minimax")
        self.assertEqual(linux_app.CrossPetApp.HOST_DEFAULTS.get("qoder"), "qwen")
        self.assertEqual(linux_app.CrossPetApp.HOST_DEFAULTS.get("workbuddy"), "hunyuan")
        self.assertEqual(linux_app.CrossPetApp.HOST_DEFAULTS.get("minimax"), "minimax")
        self.assertIn("agy", linux_app.CrossPetApp.AGY_CLASSES)

        self.assertTrue(linux_app.CrossPetApp.is_qoder("qoder"))
        self.assertTrue(linux_app.CrossPetApp.is_qoder("com.qoder.app"))
        self.assertTrue(linux_app.CrossPetApp.is_qoder("com.qodercn.app"))
        self.assertFalse(linux_app.CrossPetApp.is_qoder("qoderwork"))
        self.assertFalse(linux_app.CrossPetApp.is_qoder("qoder-helper"))
        self.assertFalse(linux_app.CrossPetApp.is_qoder("qoder-installer"))
        self.assertFalse(linux_app.CrossPetApp.is_qoder("qoder-dock"))

        inst = object.__new__(linux_app.CrossPetApp)
        self.assertEqual(inst.host_app("com.qodercn.app"), "qoder")
        self.assertIsNone(inst.host_app("qoderwork"))
        self.assertEqual(inst.host_app("com.minimax.agent"), "minimax")
        self.assertEqual(inst.host_app("minimax-code"), "minimax")

        apps_map = json.loads((REPO / "app/linux/apps.json").read_text(encoding="utf-8"))
        self.assertEqual(apps_map.get("qoder"), "qoder")
        self.assertEqual(apps_map.get("qoder-cn"), "qoder")
        self.assertEqual(apps_map.get("minimax"), "minimax")
        self.assertEqual(apps_map.get("agy"), "gemini")

        for rel in ("app/linux/install.sh", "app/linux/uninstall.sh", "tools/build-linux.sh"):
            text = (REPO / rel).read_text(encoding="utf-8")
            self.assertIn("qoder", text, rel)
            self.assertIn("minimax", text, rel)

    def test_fullscreen_toggle_hidden_and_tray_label(self):
        from app.linux import app as linux_app

        class _StubWM:
            name = "wayland"

        class _StubSurface:
            def __init__(self):
                self.hidden = None

            def set_hidden(self, val):
                self.hidden = val

        class _StubTray:
            def __init__(self):
                self.refreshed = 0

            def refresh_menu(self):
                self.refreshed += 1

        class _StubItem:
            def __init__(self, label=""):
                self.label = label
                self.submenu = None
                self.callbacks = []

            def connect(self, _sig, cb):
                self.callbacks.append(cb)

            def set_sensitive(self, _v):
                pass

            def set_active(self, _v):
                pass

            def get_label(self):
                return self.label

            def set_label(self, label):
                self.label = label

            def set_submenu(self, menu):
                self.submenu = menu

            def get_submenu(self):
                return self.submenu

        class _StubMenu:
            def __init__(self):
                self.items = []

            def append(self, item):
                self.items.append(item)

            def get_children(self):
                return self.items

        class _StubGtk:
            Menu = _StubMenu
            MenuItem = _StubItem
            CheckMenuItem = _StubItem
            SeparatorMenuItem = lambda: _StubItem("---")

        inst = object.__new__(linux_app.CrossPetApp)
        inst.ready = True
        inst.wm = _StubWM()
        inst.surface = _StubSurface()
        inst.tray = _StubTray()
        inst.user_hidden = False
        inst.hidden_for_fullscreen = True
        inst.fullscreen_override = False
        inst.screens_asleep = False
        inst.was_away = False
        inst.companions = {}
        inst.latest_release = None
        inst.egg_allowed = True
        inst.page_gathering = False
        inst.gather_label = ""
        inst.character_ids = ["claude"]
        inst.current_id = "claude"
        inst.config = mock.Mock()
        inst.config.get_bool = mock.Mock(return_value=False)
        inst.config.get_str = mock.Mock(return_value="p")
        inst.config.get_dict = mock.Mock(return_value={})
        inst.js = lambda _c, _cb=None: None
        inst.sync_companion_windows = lambda: None
        inst.apply_layer = lambda: None
        inst.close_notebook = lambda: None
        inst.refresh_codex_quota = lambda _w="tick": None
        inst.refresh_antigravity_quota = lambda _w="wake": None

        with (
            mock.patch.object(linux_app, "Gtk", _StubGtk),
            mock.patch.object(linux_app.lang, "current", return_value="zh-Hans"),
        ):
            menu_hidden = inst.build_menu()
            labels_hidden = [i.label for i in menu_hidden.items]
            self.assertIn("取消隐藏", labels_hidden)
            self.assertNotIn("显示桌宠", labels_hidden)

            inst.toggle_hidden()
            self.assertFalse(inst.user_hidden)
            self.assertFalse(inst.hidden_for_fullscreen)
            self.assertTrue(inst.fullscreen_override)
            self.assertFalse(inst.surface.hidden)

            menu_shown = inst.build_menu()
            labels_shown = [i.label for i in menu_shown.items]
            self.assertIn("暂时隐藏", labels_shown)

    def test_switch_character_menu_groups_outfits_into_submenus(self):
        from app.linux import app as linux_app

        class _StubItem:
            def __init__(self, label=""):
                self.label = label
                self.callbacks = []
                self.submenu = None
                self.active = False
                self.sensitive = True

            def connect(self, _sig, cb):
                self.callbacks.append(cb)

            def set_sensitive(self, v):
                self.sensitive = bool(v)

            def set_active(self, v):
                self.active = bool(v)

            def get_label(self):
                return self.label

            def set_label(self, label):
                self.label = label

            def set_submenu(self, menu):
                self.submenu = menu

            def get_submenu(self):
                return self.submenu

        class _StubMenu:
            def __init__(self):
                self.items = []

            def append(self, item):
                self.items.append(item)

            def get_children(self):
                return self.items

        class _StubGtk:
            Menu = _StubMenu
            MenuItem = _StubItem
            CheckMenuItem = _StubItem
            SeparatorMenuItem = lambda: _StubItem("---")

        inst = object.__new__(linux_app.CrossPetApp)
        inst.ready = True
        inst.wm = type("W", (), {"name": "wayland"})()
        inst.surface = type("S", (), {"hidden": False})()
        inst.tray = None
        inst.user_hidden = False
        inst.hidden_for_fullscreen = False
        inst.fullscreen_override = False
        inst.screens_asleep = False
        inst.was_away = False
        inst.companions = {}
        inst.latest_release = None
        inst.egg_allowed = True
        inst.page_gathering = False
        inst.gather_label = ""
        inst.character_ids = ["gpt", "deepseek"]
        inst.current_id = "deepseek"
        inst.display_names = {"gpt": "GPT", "deepseek": "DeepSeek"}
        inst.skin_choices = {"deepseek": [("deepseek-hoodie", "卫衣")]}
        inst.base_outfit = {"deepseek": "女仆装"}
        inst.config = mock.Mock()
        inst.config.get_bool = mock.Mock(return_value=False)
        inst.config.get_str = mock.Mock(return_value="p")
        inst.config.get_dict = mock.Mock(return_value={"deepseek": "deepseek-hoodie"})
        inst.js = lambda _c, _cb=None: None

        with (
            mock.patch.object(linux_app, "Gtk", _StubGtk),
            mock.patch.object(linux_app.lang, "current", return_value="zh-Hans"),
        ):
            menu = inst.build_menu()
        sw_item = next(i for i in menu.items if i.label == "换角色")
        entries = sw_item.submenu.items
        gpt_item = next(i for i in entries if i.label == "GPT")
        ds_item = next(i for i in entries if i.label == "DeepSeek")
        self.assertIsNone(gpt_item.submenu)
        self.assertFalse(gpt_item.active)
        self.assertIsNotNone(ds_item.submenu)
        self.assertTrue(ds_item.active)
        self.assertEqual([i.label for i in ds_item.submenu.items], ["女仆装", "卫衣"])
        self.assertEqual([i.active for i in ds_item.submenu.items], [False, True])

    def test_companion_swap_passes_quiet_true(self):
        from app.linux import companion as linux_companion

        comp = object.__new__(linux_companion.Companion)
        comp.id = "c1"
        comp.key = "claude@codex"
        comp.character = "claude"
        comp.client = "codex"
        comp.quota = False
        comp.label = "Codex"
        comp.ready = True
        comp.closed = False
        comp.dock = None
        comp.app = mock.Mock()
        comp.surface = mock.Mock(rect=placement.Rect(0, 0, 260, 362))
        js_calls: list[str] = []
        comp.js = js_calls.append

        comp.update({"key": "gpt@codex", "character": "gpt", "client": "codex", "quota": False, "label": "Codex"})
        self.assertIn('setCharacter("gpt", true)', js_calls)

    def test_watch_client_quit_emits_only_on_disappear(self):
        from app.linux import app as linux_app

        class _StubWM:
            def __init__(self):
                self.classes = {"cursor", "com.qoder.app", "qoderwork"}

            def running_classes(self):
                return set(self.classes)

        inst = object.__new__(linux_app.CrossPetApp)
        inst.ready = True
        inst.wm = _StubWM()
        inst.app_to_character = {}
        inst.character_ids = ["claude", "qwen"]
        inst._present_clients = None
        main_js: list[str] = []
        comp_js: list[str] = []
        inst.js = main_js.append
        inst.companions_js = comp_js.append

        # First scan sets baseline without triggering clientQuit
        inst.watch_client_quit()
        self.assertEqual(inst._present_clients, {"cursor", "qoder"})
        self.assertEqual(main_js, [])

        # qoder disappears -> emits clientQuit('qoder') to main and companions
        inst.wm.classes = {"cursor"}
        with mock.patch.object(linux_app, "app_log"):
            inst.watch_client_quit()
        self.assertEqual(main_js, ['clientQuit("qoder")'])
        self.assertEqual(comp_js, ['clientQuit("qoder")'])

    def test_collect_feedback_diag_timeout_6s_without_caching_timeout_text(self):
        from app.linux import app as linux_app

        inst = object.__new__(linux_app.CrossPetApp)
        inst.diag_text = ""
        inst.src_root = REPO
        inst.run_integrate = lambda _args, _cb: None

        scheduled: list[tuple[int, object]] = []
        results: list[dict[str, str]] = []
        with mock.patch.object(linux_app.GLib, "timeout_add", side_effect=lambda ms, fn: scheduled.append((ms, fn)) or 1):
            inst.collect_feedback(["diag"], results.append)

        self.assertEqual(len(scheduled), 1)
        self.assertEqual(scheduled[0][0], 6000)
        scheduled[0][1]()
        self.assertEqual(results, [{"diag": "诊断超时（6 秒内没跑完）"}])
        self.assertEqual(inst.diag_text, "")

    def test_main_crash_rate_limit_three_per_minute(self):
        from app.linux import app as linux_app

        class _StubSurface:
            def __init__(self):
                self.reloads = 0

            def reload(self):
                self.reloads += 1

        inst = object.__new__(linux_app.CrossPetApp)
        inst._page_crashes = []
        inst.companions = {}
        inst.leaving_companions = []
        inst.page_gathering = False
        inst.egg_allowed = True
        inst.config = mock.Mock()
        inst.config.get_bool = mock.Mock(return_value=False)
        inst.surface = _StubSurface()

        times = iter([100.0, 110.0, 120.0, 130.0, 200.0])
        with (
            mock.patch("app.linux.app.time.monotonic", side_effect=lambda: next(times)),
            mock.patch.object(linux_app, "app_log"),
        ):
            for _ in range(4):
                inst._on_main_crash()
            self.assertEqual(inst.surface.reloads, 3)

            inst._on_main_crash()
            self.assertEqual(inst.surface.reloads, 4)

    def test_apps_map_merges_bundled_defaults_and_update_scripts_exist(self):
        from app.linux import app as linux_app

        with tempfile.TemporaryDirectory() as tmp:
            data = Path(tmp)
            (data / "linux-apps.json").write_text(
                json.dumps({"qoder": "custom-char", "my-custom-app": "kimi"}),
                encoding="utf-8",
            )
            inst = object.__new__(linux_app.CrossPetApp)
            inst.root = data
            inst.src_root = REPO
            merged = inst._load_linux_apps_map()
            self.assertEqual(merged.get("minimax"), "minimax")
            self.assertEqual(merged.get("qoder-cn"), "qoder")
            self.assertEqual(merged.get("qoder"), "custom-char")
            self.assertEqual(merged.get("my-custom-app"), "kimi")

        root_update = (REPO / "update.sh").read_text(encoding="utf-8")
        self.assertIn("app/linux/update.sh", root_update)
        linux_update = REPO / "app/linux/update.sh"
        self.assertTrue(linux_update.exists())
        self.assertTrue(os.access(linux_update, os.X_OK))


class LayerShellDragTests(unittest.TestCase):
    def _make_surface(self, monitors, *, spans: bool, on_drag_end=None, top_room=None, use_layer_shell: bool = True):
        from app.linux import window

        class _StubWin:
            def __init__(self):
                self.size_reqs = []

            def set_size_request(self, w, h):
                self.size_reqs.append((w, h))

            def resize(self, w, h):
                pass

            def move(self, x, y):
                pass

            def set_opacity(self, _v):
                pass

            def input_shape_combine_region(self, _r):
                pass

            def queue_draw(self):
                pass

        class _StubWM:
            def __init__(self):
                self.name = "kwin" if spans else "sway"
                self.layer_shell_spans_outputs = spans
                self._mons = monitors
                self.cursor = (0.0, 0.0)

            def monitors(self):
                return list(self._mons)

            def cursor_pos(self):
                return self.cursor

        class _StubGdkMon:
            def __init__(self, m):
                self.mon = m

            def get_geometry(self):
                return type("G", (), {"x": int(self.mon.x), "y": int(self.mon.y), "width": int(self.mon.w), "height": int(self.mon.h)})()

            def get_workarea(self):
                return type("WA", (), {"x": int(self.mon.work_x), "y": int(self.mon.work_y), "width": int(self.mon.work_w), "height": int(self.mon.work_h)})()

            def get_model(self):
                return self.mon.name

            def get_scale_factor(self):
                return int(self.mon.scale)

            def is_primary(self):
                return bool(self.mon.focused)

        gdk_mons = [_StubGdkMon(m) for m in monitors]

        class _StubDisplay:
            def get_n_monitors(self):
                return len(gdk_mons)

            def get_monitor(self, idx):
                return gdk_mons[idx]

        surf = object.__new__(window.PetSurface)
        surf.wm = _StubWM()
        surf.win = _StubWin()
        surf.rect = placement.Rect(monitors[0].x + 200.0, monitors[0].y + 200.0, 260.0, 362.0)
        surf.zoom = 1.0
        surf.hidden = False
        surf.yielding = False
        surf.layer_mode = "overlay"
        surf.use_layer_shell = use_layer_shell
        surf._has_hit_rects = False
        surf._hit_rects = []
        surf._slide_timer = None
        surf._current_monitor_name = None
        surf._current_gdk_monitor = None
        surf._mon_removed_sig = None
        surf._drag_monitor = None
        surf._drag_gdk_monitor = None
        surf._down_local = None
        surf._down_global = None
        surf._origin_at = (surf.rect.x, surf.rect.y)
        surf._dragged = False
        surf._shook = False
        surf._swing_x = 0.0
        surf._swing_dir = 0.0
        surf._swings = []
        surf._shake_said = 0.0
        surf._last_fallback_drag = 0.0
        surf._pointer_over = False
        surf._on_click = None
        surf._on_menu = None
        surf._on_drag_start = None
        surf._on_drag_end = on_drag_end
        surf._on_shake = None
        surf._top_room = top_room
        return surf, _StubDisplay(), gdk_mons

    def test_kwin_backend_detection(self):
        base_env = {
            "GDK_BACKEND": "",
            "HYPRLAND_INSTANCE_SIGNATURE": "",
            "SWAYSOCK": "",
            "I3SOCK": "",
            "NIRI_SOCKET": "",
            "XDG_SESSION_TYPE": "wayland",
            "WAYLAND_DISPLAY": "wayland-0",
            "KDE_FULL_SESSION": "",
            "XDG_CURRENT_DESKTOP": "",
        }
        with mock.patch.dict(os.environ, {**base_env, "XDG_CURRENT_DESKTOP": "KDE"}, clear=False):
            b = wm.detect_wm_backend()
            self.assertIsInstance(b, wm.KWinBackend)
            self.assertTrue(b.layer_shell_spans_outputs)

        with mock.patch.dict(os.environ, {**base_env, "XDG_CURRENT_DESKTOP": "plasma:KDE"}, clear=False):
            self.assertIsInstance(wm.detect_wm_backend(), wm.KWinBackend)

        with mock.patch.dict(os.environ, {**base_env, "KDE_FULL_SESSION": "true"}, clear=False):
            self.assertIsInstance(wm.detect_wm_backend(), wm.KWinBackend)

        with mock.patch.dict(os.environ, {**base_env, "KDE_FULL_SESSION": "true", "WAYLAND_DISPLAY": "", "DISPLAY": ":0", "XDG_SESSION_TYPE": "x11"}, clear=False):
            b = wm.detect_wm_backend()
            self.assertIsInstance(b, wm.X11Backend)
            self.assertFalse(b.layer_shell_spans_outputs)

        with mock.patch.dict(os.environ, {**base_env, "XDG_CURRENT_DESKTOP": "labwc:wlroots"}, clear=False):
            b = wm.detect_wm_backend()
            self.assertIsInstance(b, wm.GenericBackend)
            self.assertNotIsInstance(b, wm.KWinBackend)
            self.assertFalse(b.layer_shell_spans_outputs)

    def test_monitors_disambiguates_identical_gtk3_models(self):
        class _Mon:
            def __init__(self, x, model):
                self.x = x
                self.model = model

            def get_geometry(self):
                return type("G", (), {"x": self.x, "y": 0, "width": 1280, "height": 720})()

            def get_workarea(self):
                return type("WA", (), {"x": self.x, "y": 0, "width": 1280, "height": 720})()

            def get_model(self):
                return self.model

            def get_scale_factor(self):
                return 1

            def is_primary(self):
                return False

        mons = [_Mon(0, "Unknown"), _Mon(1280, "Unknown")]
        disp = type("D", (), {"get_n_monitors": lambda _s: len(mons), "get_monitor": lambda _s, i: mons[i]})()
        with mock.patch("gi.repository.Gdk.Display.get_default", return_value=disp):
            res = wm.WMBackend().monitors()
        self.assertEqual([m.name for m in res], ["Unknown", "Unknown#1"])

    def test_kwin_cross_monitor_drag_freezes_output_and_rebinds_on_release(self):
        from app.linux import window
        from gi.repository import Gdk

        m1 = wm.MonitorRect("Virtual-1", 0, 0, 1280, 720, 0, 0, 1280, 720, 1.0, False, 0)
        m2 = wm.MonitorRect("Virtual-2", 1280, 0, 1280, 720, 1280, 0, 1280, 720, 1.0, False, 1)
        surf, disp, gdk_mons = self._make_surface([m1, m2], spans=True)

        set_mons = []
        margins = []

        class _FakeLS:
            class Edge:
                LEFT = 0
                TOP = 1

            @staticmethod
            def set_monitor(_w, gm):
                set_mons.append(gm)

            @staticmethod
            def set_margin(_w, edge, val):
                margins.append((edge, val))

        with mock.patch("gi.repository.Gdk.Display.get_default", return_value=disp), mock.patch.object(window, "GtkLayerShell", _FakeLS):
            surf.set_geometry(500, 220, 260, 362)
            self.assertEqual(set_mons, [gdk_mons[0]])

            surf.wm.cursor = (630.0, 420.0)
            surf._on_button_press(None, type("Ev", (), {"button": 1, "x": 130.0, "y": 200.0, "state": 0})())
            surf.wm.cursor = (1850.0, 420.0)
            surf._on_motion(None, type("Ev", (), {"x": 130.0, "y": 200.0, "state": Gdk.ModifierType.BUTTON1_MASK})())

            # Output stayed frozen during drag (no set_monitor on Virtual-2 yet)
            self.assertEqual(set_mons, [gdk_mons[0]])
            self.assertEqual(round(surf.rect.x), 1720)
            self.assertIn((_FakeLS.Edge.LEFT, 1720), margins)

            surf._on_button_release(None, type("Ev", (), {"button": 1, "x": 130.0, "y": 200.0})())
            self.assertEqual(set_mons, [gdk_mons[0], gdk_mons[1]])
            self.assertEqual(margins[-2:], [(_FakeLS.Edge.LEFT, 440), (_FakeLS.Edge.TOP, 220)])

            # Drag back R -> L (negative LEFT margin during drag)
            surf.wm.cursor = (1850.0, 420.0)
            surf._on_button_press(None, type("Ev", (), {"button": 1, "x": 130.0, "y": 200.0, "state": 0})())
            surf.wm.cursor = (630.0, 420.0)
            surf._on_motion(None, type("Ev", (), {"x": 130.0, "y": 200.0, "state": Gdk.ModifierType.BUTTON1_MASK})())
            self.assertEqual(set_mons, [gdk_mons[0], gdk_mons[1]])
            self.assertIn((_FakeLS.Edge.LEFT, -780), margins)

            surf._on_button_release(None, type("Ev", (), {"button": 1, "x": 130.0, "y": 200.0})())
            self.assertEqual(set_mons, [gdk_mons[0], gdk_mons[1], gdk_mons[0]])
            self.assertEqual(margins[-2:], [(_FakeLS.Edge.LEFT, 500), (_FakeLS.Edge.TOP, 220)])

    def test_kwin_drag_starting_straddling_seam_uses_bound_monitor(self):
        from app.linux import window
        from gi.repository import Gdk

        m1 = wm.MonitorRect("Virtual-1", 0, 0, 1280, 720, 0, 0, 1280, 720, 1.0, False, 0)
        m2 = wm.MonitorRect("Virtual-2", 1280, 0, 1280, 720, 1280, 0, 1280, 720, 1.0, False, 1)
        surf, disp, gdk_mons = self._make_surface([m1, m2], spans=True)
        surf._current_gdk_monitor = gdk_mons[0]
        surf._current_monitor_name = "Virtual-1"
        # Majority already over m2 while surface is still bound to m1
        surf.rect = placement.Rect(1160.0, 220.0, 260.0, 362.0)

        margins = []

        class _FakeLS:
            class Edge:
                LEFT = 0
                TOP = 1

            @staticmethod
            def set_monitor(_w, _gm):
                raise AssertionError("set_monitor must not run mid-drag")

            @staticmethod
            def set_margin(_w, edge, val):
                margins.append((edge, val))

        with mock.patch("gi.repository.Gdk.Display.get_default", return_value=disp), mock.patch.object(window, "GtkLayerShell", _FakeLS):
            surf.wm.cursor = (1290.0, 420.0)
            surf._on_button_press(None, type("Ev", (), {"button": 1, "x": 130.0, "y": 200.0, "state": 0})())
            surf.wm.cursor = (1400.0, 420.0)
            surf._on_motion(None, type("Ev", (), {"x": 130.0, "y": 200.0, "state": Gdk.ModifierType.BUTTON1_MASK})())
            self.assertIs(surf._drag_gdk_monitor, gdk_mons[0])
            self.assertEqual(margins[-2], (_FakeLS.Edge.LEFT, 1270))

    def test_vertical_ceil_and_offset_monitor_selection(self):
        from app.linux import window
        from gi.repository import Gdk

        top = wm.MonitorRect("Top", 0, 0, 1280, 720, 0, 0, 1280, 720, 1.0, False, 0)
        bot = wm.MonitorRect("Bot", 0, 720, 1280, 720, 0, 720, 1280, 720, 1.0, False, 1)
        surf, disp, _ = self._make_surface([top, bot], spans=True)
        surf.rect = placement.Rect(500.0, 900.0, 260.0, 362.0)

        class _FakeLS:
            class Edge:
                LEFT = 0
                TOP = 1

            @staticmethod
            def set_monitor(_w, _gm):
                pass

            @staticmethod
            def set_margin(_w, _edge, _val):
                pass

        with mock.patch("gi.repository.Gdk.Display.get_default", return_value=disp), mock.patch.object(window, "GtkLayerShell", _FakeLS):
            surf.wm.cursor = (630.0, 1100.0)
            surf._on_button_press(None, type("Ev", (), {"button": 1, "x": 130.0, "y": 200.0, "state": 0})())
            surf.wm.cursor = (630.0, 350.0)
            surf._on_motion(None, type("Ev", (), {"x": 130.0, "y": 200.0, "state": Gdk.ModifierType.BUTTON1_MASK})())
            self.assertEqual(surf.rect.y, 150.0)

        # Mismatched offset dead-zone selects nearest / overlapping monitor
        left_m = wm.MonitorRect("L", 0, 0, 1280, 720, 0, 0, 1280, 720, 1.0, False, 0)
        right_m = wm.MonitorRect("R", 1280, 150, 1024, 768, 1280, 150, 1024, 768, 1.0, False, 1)
        picked = window.PetSurface._select_monitor(1320.0, 47.0, 260.0, 362.0, [left_m, right_m])
        self.assertEqual(picked.name, "R")

    def test_outer_edge_persists_clamped_origin_and_keeps_dock(self):
        from app.linux import app as linux_app, companion as linux_companion

        m1 = wm.MonitorRect("Virtual-1", 0, 0, 1280, 720, 0, 0, 1280, 720, 1.0, False, 0)

        # edgeDock=False -> clamped BEFORE saving origin
        saved_cfg = {}
        app_inst = object.__new__(linux_app.CrossPetApp)
        app_inst.config = mock.Mock()
        app_inst.config.set = lambda k, v: saved_cfg.__setitem__(k, v)
        app_inst.config.get_bool = lambda k, d=False: False if k == "edgeDock" else d
        app_inst.dock = None
        surf, disp, _ = self._make_surface([m1], spans=True, on_drag_end=app_inst._on_pet_drag_end, use_layer_shell=False)
        surf.rect = placement.Rect(-110.0, 220.0, 260.0, 362.0)
        surf._dragged = True
        app_inst.surface = surf
        app_inst.wm = surf.wm

        with mock.patch("gi.repository.Gdk.Display.get_default", return_value=disp):
            surf._end_drag(commit=True)
        self.assertEqual(surf.rect.x, 0.0)
        self.assertEqual(saved_cfg["origin"], [0.0, 220.0])

        # Companion._on_drag_end also clamps BEFORE saving origin
        comp = object.__new__(linux_companion.Companion)
        comp.key = "gpt@codex"
        comp.dock = None
        comp_cfg = {}
        comp.app = mock.Mock()
        comp.app.config = mock.Mock()
        comp.app.config.set = lambda k, v: comp_cfg.__setitem__(k, v)
        comp.app.edge_dock_enabled = False
        surf_c, disp_c, _ = self._make_surface([m1], spans=True, on_drag_end=comp._on_drag_end, use_layer_shell=False)
        surf_c.rect = placement.Rect(-90.0, 220.0, 260.0, 362.0)
        surf_c._dragged = True
        comp.surface = surf_c
        with mock.patch("gi.repository.Gdk.Display.get_default", return_value=disp_c):
            surf_c._end_drag(commit=True)
        self.assertEqual(surf_c.rect.x, 0.0)
        self.assertEqual(comp_cfg["origin-gpt@codex"], [0.0, 220.0])

        # edgeDock=True -> check_dock runs before horizontal clamp so docking triggers
        docked = []
        app_dock = object.__new__(linux_app.CrossPetApp)
        app_dock.config = mock.Mock()
        app_dock.config.set = lambda k, v: saved_cfg.__setitem__(k, v)
        app_dock.dock = None
        app_dock.check_dock = lambda: (docked.append(app_dock.surface.rect.x), setattr(app_dock, "dock", "left"))
        surf_d, disp_d, _ = self._make_surface([m1], spans=True, on_drag_end=app_dock._on_pet_drag_end, use_layer_shell=False)
        surf_d.rect = placement.Rect(-95.0, 220.0, 260.0, 362.0)
        surf_d._dragged = True
        app_dock.surface = surf_d
        app_dock.wm = surf_d.wm
        with mock.patch("gi.repository.Gdk.Display.get_default", return_value=disp_d):
            surf_d._end_drag(commit=True)
        self.assertEqual(docked, [-95.0])
        self.assertEqual(app_dock.dock, "left")

    def test_bottom_release_respects_hit_rects_bottom_room(self):
        m1 = wm.MonitorRect("Virtual-1", 0, 0, 1280, 720, 0, 0, 1280, 720, 1.0, False, 0)
        surf, disp, _ = self._make_surface([m1], spans=True, use_layer_shell=False)
        # Visual content ends at y=300 within a 362px canvas -> 62px bottom transparent padding
        surf._hit_rects = [placement.Rect(50.0, 90.0, 160.0, 210.0)]
        surf.rect = placement.Rect(500.0, 420.0, 260.0, 362.0)
        surf._dragged = True
        with mock.patch("gi.repository.Gdk.Display.get_default", return_value=disp):
            surf._end_drag(commit=True)
        # Should allow 62px overhang so visible bottom (y + 300) sits at 720 -> y = 420, no bounce to 358
        self.assertEqual(surf.rect.y, 420.0)

    def test_interrupt_paths_and_non_spanning_backend(self):
        from app.linux import window
        from gi.repository import Gdk

        m1 = wm.MonitorRect("Virtual-1", 0, 0, 1280, 720, 0, 0, 1280, 720, 1.0, False, 0)
        m2 = wm.MonitorRect("Virtual-2", 1280, 0, 1280, 720, 1280, 0, 1280, 720, 1.0, False, 1)

        # commit=False (e.g. right-click during drag) must not clamp coordinates
        surf, disp, _ = self._make_surface([m1, m2], spans=True, use_layer_shell=False)
        surf.rect = placement.Rect(-80.0, 450.0, 260.0, 362.0)
        surf._down_local = (100.0, 100.0)
        surf._dragged = True
        with mock.patch("gi.repository.Gdk.Display.get_default", return_value=disp):
            surf._on_button_press(None, type("Ev", (), {"button": 3, "state": 0})())
        self.assertFalse(surf.is_dragging)
        self.assertEqual((surf.rect.x, surf.rect.y), (-80.0, 450.0))

        # grab-broken & focus-out commit drag
        surf._down_local = (100.0, 100.0)
        surf._dragged = True
        surf.rect = placement.Rect(500.0, 220.0, 260.0, 362.0)
        with mock.patch("gi.repository.Gdk.Display.get_default", return_value=disp):
            surf._on_grab_broken(None, None)
        self.assertFalse(surf.is_dragging)

        surf._down_local = (100.0, 100.0)
        surf._dragged = True
        with mock.patch("gi.repository.Gdk.Display.get_default", return_value=disp):
            surf._on_focus_out(None, None)
        self.assertFalse(surf.is_dragging)

        # Non-spanning backend (Sway/Hyprland) still switches monitor mid-drag
        surf_s, disp_s, gdk_s = self._make_surface([m1, m2], spans=False, use_layer_shell=True)
        set_mons = []

        class _FakeLS:
            class Edge:
                LEFT = 0
                TOP = 1

            @staticmethod
            def set_monitor(_w, gm):
                set_mons.append(gm)

            @staticmethod
            def set_margin(_w, _e, _v):
                pass

        with mock.patch("gi.repository.Gdk.Display.get_default", return_value=disp_s), mock.patch.object(window, "GtkLayerShell", _FakeLS):
            surf_s.set_geometry(500, 220, 260, 362)
            surf_s.wm.cursor = (630.0, 420.0)
            surf_s._on_button_press(None, type("Ev", (), {"button": 1, "x": 130.0, "y": 200.0, "state": 0})())
            surf_s.wm.cursor = (1850.0, 420.0)
            surf_s._on_motion(None, type("Ev", (), {"x": 130.0, "y": 200.0, "state": Gdk.ModifierType.BUTTON1_MASK})())
            self.assertEqual(set_mons, [gdk_s[0], gdk_s[1]])


if __name__ == "__main__":
    unittest.main()

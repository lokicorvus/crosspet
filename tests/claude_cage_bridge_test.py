"""Claude Cage 兼容桥接测试（只使用临时目录，不打开桌宠，不碰真实配置或运行中的 VM）。

    python3 -m unittest tests.claude_cage_bridge_test
"""
from __future__ import annotations

import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
GUEST_HOOK = REPO / "integrations" / "claude-cage" / "guest-hook.py"
HOST_BRIDGE = REPO / "integrations" / "claude-cage" / "host-bridge.py"
INSTALLER = REPO / "integrations" / "claude-cage" / "install.py"
CROSSPET_HOOK = REPO / "integrations" / "crosspet-hook.py"


def _load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, str(path))
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


install_mod = _load_module("claude_cage_install", INSTALLER)


class ClaudeCageBridgeTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.queue = self.root / "queue"
        self.data = self.root / "data"
        self.state = self.root / "state"
        self.log = self.root / "bridge.log"
        self.queue.mkdir(parents=True, exist_ok=True)

    def tearDown(self):
        self.temp.cleanup()

    def _install_char(self, cid: str) -> None:
        d = self.data / "characters" / cid
        d.mkdir(parents=True, exist_ok=True)
        (d / "character.json").write_text("{}", encoding="utf-8")
        (d / "idle.webp").write_bytes(b"x")

    def _run_guest(self, payload: str, extra_env: dict[str, str] | None = None) -> subprocess.CompletedProcess:
        env = dict(os.environ)
        env.pop("CLAUDE_CODE_ENTRYPOINT", None)
        env.pop("ANTHROPIC_MODEL", None)
        env.pop("ANTHROPIC_BASE_URL", None)
        if extra_env:
            env.update(extra_env)
        return subprocess.run(
            [sys.executable, str(GUEST_HOOK), "--queue-dir", str(self.queue)],
            input=payload,
            text=True,
            capture_output=True,
            env=env,
            timeout=10,
        )

    def _run_host_once(self, extra_env: dict[str, str] | None = None) -> subprocess.CompletedProcess:
        env = dict(os.environ, CROSSPET_DATA_DIR=str(self.data), CROSSPET_STATE_DIR=str(self.state))
        if extra_env:
            env.update(extra_env)
        return subprocess.run(
            [
                sys.executable,
                str(HOST_BRIDGE),
                "--once",
                "--queue-dir",
                str(self.queue),
                "--data-dir",
                str(self.data),
                "--state-dir",
                str(self.state),
                "--hook",
                str(CROSSPET_HOOK),
                "--log",
                str(self.log),
            ],
            capture_output=True,
            text=True,
            env=env,
            timeout=15,
        )

    # ---- guest-hook.py 测试 ----
    def test_guest_hook_sanitizes_payload_and_env(self):
        event = {
            "hook_event_name": "PostToolUse",
            "session_id": "s-1",
            "tool_name": "Bash",
            "prompt": "SECRET_USER_PROMPT",
            "cwd": "/home/secret/repo",
            "transcript_path": "/home/secret/transcript.jsonl",
            "tool_input": {"command": "cat /etc/passwd", "note": "secret"},
            "tool_response": {"stdout": "SECRET_OUTPUT", "is_error": True},
        }
        res = self._run_guest(
            json.dumps(event),
            extra_env={
                "CLAUDE_CODE_ENTRYPOINT": "claude-desktop",
                "ANTHROPIC_BASE_URL": "https://user:secret@api.deepseek.com:8443/v1/messages?api_key=sk-123#frag",
                "ANTHROPIC_MODEL": "deepseek-chat",
            },
        )
        self.assertEqual((res.returncode, res.stdout, res.stderr), (0, "", ""))

        files = list(self.queue.glob("*.json"))
        self.assertEqual(len(files), 1)
        envelope = json.loads(files[0].read_text(encoding="utf-8"))
        serialized = json.dumps(envelope, ensure_ascii=False)
        for forbidden in ("SECRET_USER_PROMPT", "/home/secret", "cat /etc/passwd", "SECRET_OUTPUT", "sk-123", "user:secret"):
            self.assertNotIn(forbidden, serialized)

        self.assertEqual(envelope["event"]["hook_event_name"], "PostToolUse")
        self.assertEqual(envelope["event"]["tool_response"], {"is_error": True, "success": True, "error": False})
        self.assertEqual(envelope["env"]["CLAUDE_CODE_ENTRYPOINT"], "claude-desktop")
        self.assertEqual(envelope["env"]["ANTHROPIC_MODEL"], "deepseek-chat")
        self.assertEqual(envelope["env"]["ANTHROPIC_BASE_URL"], "https://api.deepseek.com")

    def test_guest_hook_preserves_image_gen_hint(self):
        event = {
            "hook_event_name": "PreToolUse",
            "session_id": "s-img",
            "tool_name": "Bash",
            "tool_input": {"command": "python3 image_gen.py --prompt 'a secret cat'"},
        }
        res = self._run_guest(json.dumps(event))
        self.assertEqual((res.returncode, res.stdout, res.stderr), (0, "", ""))
        envelope = json.loads(next(self.queue.glob("*.json")).read_text(encoding="utf-8"))
        self.assertEqual(envelope["event"]["tool_input"], {"_hint": "image_gen"})
        self.assertNotIn("secret cat", json.dumps(envelope))

    def test_guest_hook_handles_bad_and_empty_json_silently(self):
        for text in ("", "not json", "[1, 2, 3]"):
            with self.subTest(text=text):
                res = self._run_guest(text)
                self.assertEqual((res.returncode, res.stdout, res.stderr), (0, "", ""))
        self.assertEqual(list(self.queue.glob("*.json")), [])

    def test_guest_hook_prunes_stale_backlog(self):
        old_ts = time.time() - 120
        for i in range(42):
            p = self.queue / f"000-{i:03d}.json"
            p.write_text("{}", encoding="utf-8")
            os.utime(p, (old_ts, old_ts))

        res = self._run_guest(json.dumps({"hook_event_name": "SessionStart", "session_id": "s-prune"}))
        self.assertEqual(res.returncode, 0)
        remaining = list(self.queue.glob("*.json"))
        self.assertEqual(len(remaining), 1)

    # ---- host-bridge.py + crosspet-hook.py 端到端测试 ----
    def test_end_to_end_guest_to_host_claude_desktop_and_session_end(self):
        for payload in (
            {"hook_event_name": "PreToolUse", "tool_name": "Read", "session_id": "cage-e2e-1"},
            {"hook_event_name": "Stop", "session_id": "cage-e2e-1"},
            {"hook_event_name": "SessionEnd", "session_id": "cage-e2e-1"},
        ):
            self.assertEqual(self._run_guest(json.dumps(payload), {"CLAUDE_CODE_ENTRYPOINT": "claude-desktop"}).returncode, 0)
            time.sleep(0.01)

        res = self._run_host_once()
        self.assertEqual(res.returncode, 0, res.stderr)
        self.assertEqual(list(self.queue.glob("*.json")), [])

        main_state = json.loads((self.state / "claude-state.json").read_text(encoding="utf-8"))
        client_state = json.loads((self.state / "claude@claude-desktop-state.json").read_text(encoding="utf-8"))
        self.assertEqual(main_state["pose"], "sleeping")
        self.assertEqual(client_state["client"], "claude-desktop")
        self.assertTrue((self.state / "seen-claude").is_file())

        rows = [json.loads(line) for line in (self.data / "events" / "claude-hooks.jsonl").read_text(encoding="utf-8").splitlines()]
        self.assertEqual([(r["ev"], r["client"], r["result"]) for r in rows], [
            ("PreToolUse", "claude-desktop", "shown"),
            ("Stop", "claude-desktop", "shown"),
            ("SessionEnd", "claude-desktop", "shown"),
        ])

    def test_host_bridge_does_not_leak_parent_entrypoint_env(self):
        self.assertEqual(
            self._run_guest(json.dumps({"hook_event_name": "PreToolUse", "tool_name": "Bash", "session_id": "cage-cli-1"})).returncode,
            0,
        )
        res = self._run_host_once(extra_env={"CLAUDE_CODE_ENTRYPOINT": "claude-desktop"})
        self.assertEqual(res.returncode, 0, res.stderr)
        self.assertTrue((self.state / "claude@claude-cli-state.json").is_file())
        self.assertFalse((self.state / "claude@claude-desktop-state.json").exists())

    def test_host_bridge_routes_model_via_sanitized_base_url(self):
        self._install_char("deepseek")
        res_g = self._run_guest(
            json.dumps({"hook_event_name": "UserPromptSubmit", "session_id": "cage-ds-1"}),
            extra_env={"ANTHROPIC_BASE_URL": "https://key@api.deepseek.com/anthropic?token=abc"},
        )
        self.assertEqual(res_g.returncode, 0)
        res_h = self._run_host_once()
        self.assertEqual(res_h.returncode, 0, res_h.stderr)
        ds_state = json.loads((self.state / "deepseek-state.json").read_text(encoding="utf-8"))
        self.assertEqual((ds_state["pose"], ds_state["host"]), ("listening", "claude"))

    def test_host_bridge_skips_stale_and_malformed_envelopes(self):
        (self.queue / "001-stale.json").write_text(
            json.dumps({"ts": time.time() - 120, "event": {"hook_event_name": "PreToolUse", "tool_name": "Read"}, "env": {}}),
            encoding="utf-8",
        )
        (self.queue / "002-bad.json").write_text("{broken json", encoding="utf-8")

        res = self._run_host_once()
        self.assertEqual(res.returncode, 0)
        self.assertEqual(list(self.queue.glob("*.json")), [])
        self.assertFalse((self.state / "claude-state.json").exists())
        self.assertIn("dropped malformed envelope", self.log.read_text(encoding="utf-8"))

    # ---- install.py 配置修改契约测试 ----
    def test_merge_and_remove_preserve_user_hooks_in_shared_group(self):
        cfg = self.root / "settings.json"
        original = {
            "theme": "dark",
            "hooks": {
                "PreToolUse": [
                    {
                        "matcher": "*",
                        "hooks": [
                            {"type": "command", "command": "/usr/local/bin/user-before.sh"},
                            {"type": "command", "command": "/usr/bin/python3 -I /old/crosspet-cage-hook.py", "timeout": 5},
                            {"type": "command", "command": "/usr/local/bin/user-after.sh"},
                        ],
                    }
                ],
                "CustomEvent": [{"hooks": [{"type": "command", "command": "echo keep-me"}]}],
            },
        }
        cfg.write_text(json.dumps(original, indent=2), encoding="utf-8")

        cmd = install_mod.build_hook_command("/usr/bin/python3", "/home/alice/.local/bin/crosspet-cage-hook.py", "/c/Users/alice/.claude-cage-downloads/.crosspet-bridge/events")
        ok, status = install_mod.merge_settings_file(cfg, cmd)
        self.assertEqual((ok, status), (True, "ok"))

        # 重复安装幂等
        ok2, _ = install_mod.merge_settings_file(cfg, cmd)
        self.assertTrue(ok2)

        merged = json.loads(cfg.read_text(encoding="utf-8"))
        self.assertEqual(merged["theme"], "dark")
        self.assertEqual(merged["hooks"]["CustomEvent"], original["hooks"]["CustomEvent"])
        pre_groups = merged["hooks"]["PreToolUse"]
        self.assertEqual(len(pre_groups), 2)
        self.assertEqual(
            [h["command"] for h in pre_groups[0]["hooks"]],
            ["/usr/local/bin/user-before.sh", "/usr/local/bin/user-after.sh"],
        )
        self.assertEqual(pre_groups[1]["hooks"][0]["command"], cmd)

        # 卸载：仅移除 CrossPet Cage 条目，保留用户的条目
        ok3, rm_status = install_mod.remove_settings_file(cfg)
        self.assertEqual((ok3, rm_status), (True, "removed"))
        after_rm = json.loads(cfg.read_text(encoding="utf-8"))
        self.assertEqual(len(after_rm["hooks"]["PreToolUse"]), 1)
        self.assertEqual(
            [h["command"] for h in after_rm["hooks"]["PreToolUse"][0]["hooks"]],
            ["/usr/local/bin/user-before.sh", "/usr/local/bin/user-after.sh"],
        )
        self.assertEqual(after_rm["hooks"]["CustomEvent"], original["hooks"]["CustomEvent"])
        self.assertFalse(install_mod.has_cage_hooks(cfg))

    def test_merge_and_remove_skip_unrecognized_or_broken_json(self):
        bad = self.root / "bad.json"
        bad.write_text("{not valid json", encoding="utf-8")
        self.assertEqual(install_mod.merge_settings_file(bad, "cmd"), (False, "invalid-json"))
        self.assertEqual(bad.read_text(encoding="utf-8"), "{not valid json")

        arr = self.root / "arr.json"
        arr.write_text("[1, 2, 3]", encoding="utf-8")
        self.assertEqual(install_mod.merge_settings_file(arr, "cmd"), (False, "non-dict-root"))
        self.assertEqual(install_mod.remove_settings_file(arr), (False, "non-dict-root"))

    def test_backup_retains_at_most_three(self):
        cfg = self.root / "settings.json"
        cfg.write_text('{"theme": "dark"}\n', encoding="utf-8")
        for i in range(5):
            dst = cfg.with_name(f"settings.json.bak-crosspet-20260101-00000{i}")
            dst.write_text("{}", encoding="utf-8")
        install_mod.backup_file(cfg)
        baks = sorted(self.root.glob("settings.json.bak-crosspet-*"))
        self.assertEqual(len(baks), 3)

    def test_parse_downloads_mount(self):
        win_proc = ":C:/Users/alice/.claude-cage-downloads /c/Users/alice/.claude-cage-downloads fuse.sshfs rw 0 0\n"
        mac_proc = ":Users/alice/.claude-cage-downloads /Users/alice/.claude-cage-downloads fuse.sshfs rw 0 0\n"
        space_proc = ":C:/Users/My\\040User/.claude-cage-downloads /c/Users/My\\040User/.claude-cage-downloads fuse.sshfs rw 0 0\n"
        mount_cmd = ":C:/Users/alice/.claude-cage-downloads on /c/Users/alice/.claude-cage-downloads type fuse.sshfs (rw)\n"

        self.assertEqual(install_mod.parse_downloads_mount(win_proc), "/c/Users/alice/.claude-cage-downloads")
        self.assertEqual(install_mod.parse_downloads_mount(mac_proc), "/Users/alice/.claude-cage-downloads")
        self.assertEqual(install_mod.parse_downloads_mount(space_proc), "/c/Users/My User/.claude-cage-downloads")
        self.assertEqual(install_mod.parse_downloads_mount(mount_cmd), "/c/Users/alice/.claude-cage-downloads")

    def test_windows_apps_json_maps_cage(self):
        apps = json.loads((REPO / "app" / "windows" / "apps.json").read_text(encoding="utf-8"))
        self.assertEqual(apps.get("cage.exe"), "claude")


if __name__ == "__main__":
    unittest.main()

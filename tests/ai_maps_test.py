#!/usr/bin/env python3
"""认模型、认工具的对照表：python3 tests/ai_maps_test.py
表在 integrations/model-map.json、pose-map.json，由 tools/sync_ai_maps.py 写进 5 处代码"""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO / "tools"))
import sync_ai_maps as maps  # noqa: E402

HOOK = REPO / "integrations" / "crosspet-hook.py"
# 手写的文件写成什么样都不能影响接入
BROKEN = (None, "", "[]", '["gpt"]', "{", "3", '{"glm": 3, "": "gpt"}', "[" * 5000, '{"glm": "' + "x" * 300 + '"}',
          '{"glm": "gpt", "pad": "' + "x" * 70000 + '"}',
          *('{"glm": %s}' % json.dumps(cid) for cid in ("gpt/", "./gpt", "../characters/gpt", "GPT", "gpt.", "gpt\\", "current", "", "a\0b")))


class AiMapsTests(unittest.TestCase):
    def test_code_matches_tables(self):
        self.assertEqual(maps.sync(check=True), [], "表和代码对不上，跑 python3 tools/sync_ai_maps.py")

    def test_tables_are_well_formed(self):
        """写错字段名、用了大写（比的时候都是小写，永远中不了）、写了没有的角色，这里拦下"""
        places = {"hook", "cursor", "mod", "harness", "backfill"}
        for name, target in (("model-map.json", "character"), ("pose-map.json", "pose")):
            for rule in maps.load(name):
                self.assertLessEqual(set(rule), {target, "also", "only", "first", "note", *maps.KINDS}, rule)
                self.assertLessEqual({*rule.get("also", {}), *rule.get("only", []), *rule.get("first", [])}, places, rule)
                for words in (rule, *rule.get("also", {}).values()):
                    for kind in maps.KINDS:
                        for w in words.get(kind, []):
                            self.assertTrue(w and w == w.lower() and "'" not in w, w)
                if target == "character":
                    self.assertTrue((REPO / "characters" / rule[target] / "character.json").exists(), rule)

    def test_async_choice_tools_are_asking(self):
        """钩子另外记着哪些提问工具不等回答就返回，它们都得在表里算提问"""
        import ast
        tree = ast.parse(HOOK.read_text(encoding="utf-8"))
        node = next(n for n in tree.body if isinstance(n, ast.Assign) and getattr(n.targets[0], "id", "") == "ASYNC_ASKING_TOOLS")
        asking = {w for r in maps.load("pose-map.json") if r["pose"] == "asking" and "only" not in r for w in r["equals"]}
        self.assertLessEqual(set(ast.literal_eval(node.value)), asking)

    def fire(self, host, model, mine):
        with tempfile.TemporaryDirectory() as tmp:
            data, state = Path(tmp) / "data", Path(tmp) / "state"
            for cid in ("gpt", "claude", "glm", "qwen"):
                d = data / "characters" / cid
                d.mkdir(parents=True)
                (d / "character.json").write_text("{}", encoding="utf-8")
                (d / "idle.webp").write_bytes(b"x")
            if mine is not None:
                (data / "model-characters.json").write_text(mine, encoding="utf-8")
            state.mkdir()
            env = dict(os.environ, CROSSPET_DATA_DIR=str(data), CROSSPET_STATE_DIR=str(state))
            for k in ("ANTHROPIC_MODEL", "ANTHROPIC_BASE_URL"):
                env.pop(k, None)
            p = subprocess.run([sys.executable, str(HOOK), host], capture_output=True, env=env, input=json.dumps(
                {"session_id": "s", "hook_event_name": "SessionStart", "model": model}).encode())
            self.assertEqual((p.returncode, p.stderr), (0, b""))
            return json.loads((state / f"{host}-host.json").read_text())["character"]

    def test_user_choice(self):
        mine = '{"My-Gateway": "gpt", "glm-5": "claude", "qwen3": "nobody"}'
        self.assertEqual(self.fire("opencode", "my-gateway/x1", mine), "gpt")
        self.assertEqual(self.fire("opencode", "glm-5-air", mine), "claude")   # 比内置规则先算
        self.assertEqual(self.fire("opencode", "glm-4.6", mine), "glm")
        self.assertEqual(self.fire("opencode", "qwen3-max", mine), "qwen")     # 指定的角色没装：照内置规则
        # 中了好几条时字最长的算，和书写顺序无关；带 BOM 的也认
        self.assertEqual(self.fire("opencode", "glm-5", '\ufeff{"5": "claude", "glm": "gpt"}'), "gpt")
        for broken in BROKEN:
            with self.subTest(broken=(broken or "")[:40]):
                self.assertEqual(self.fire("opencode", "glm-4.0", broken), "glm")


if __name__ == "__main__":
    unittest.main()

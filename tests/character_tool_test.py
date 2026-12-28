"""tools/character.py：检查、交接说明、画师交接包。python3 tests/character_tool_test.py"""
import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import character  # noqa: E402

PROFILE = """# 测试
## 一句话
某公司的 AI
## 设定
- **性格**：安静
## 动作
无
## 新闻
无
## 不要写
  - 谐音梗
"""


# 已上线但还在等画师、等 Gemini 的（2026-12-07 补漏）。补完一项删一项，别往里加新角色
WAITING = {"doubao": {"idle-2", "idle-3", "starspin", "台词 starspin"}, "minimax": {"idle-2", "idle-3", "filming", "台词 filming"},
           "gpt-astra": {"character.json 的 greeting"} | {f"台词 {k}" for k in character.OUTFIT_LINES}}


class Check(unittest.TestCase):
    def test_new_character_misses_every_step(self):
        for title, miss in character.check("nobody-yet"):
            self.assertTrue(miss, title)

    def test_shipped_characters_are_complete(self):
        for cid in character.bases():
            for title, miss in character.check(cid):
                if cid in character.LEGACY:
                    miss = [m for m in miss if not (title.startswith("2") or "对外说明" in title or m.startswith("台词 "))]
                self.assertEqual(sorted(set(miss) - WAITING.get(cid, set())), [], f"{cid} {title}")

    def test_own_idle_action_is_required(self):
        real = character.config
        with mock.patch.object(character, "config", lambda cid: {**real(cid), "idleActions": []}):
            self.assertTrue(any("idleActions" in m for m in dict(character.check("minimax"))["2 整套立绘"]))

    def test_shipped_skins_are_complete(self):
        for cid in character.skins():
            for title, miss in character.check(cid):
                if "对外说明" in title or cid in character.LEGACY and (title.startswith("2") or title.startswith("4")):
                    miss = [m for m in miss if "pair-chat" in m or "pet-talk" in m]
                self.assertEqual(sorted(set(miss) - WAITING.get(cid, set())), [], f"{cid} {title}")

    def test_new_skin(self):
        with mock.patch.object(character, "base_of", lambda cid: "gemini"):
            steps = dict(character.check("gemini-new"))
            for m in ("pair-chat OUTFITS", "character.json 的 greeting", "台词 idle", "台词 float"):
                self.assertIn(m, steps["4 台词和对话（换装）"])
            self.assertEqual(steps["5 小本子（换装不用做）"], [])
            with mock.patch.object(character, "has_personality", lambda cid: True):
                steps = dict(character.check("gemini-new"))
        self.assertIn("和 grok 的对话", steps["4 台词和对话（性格皮肤）"])
        self.assertIn("留言 grok>gemini-new", steps["5 小本子"])
        self.assertIn("idle-2", steps["2 整套立绘"])
        self.assertIn("fest_spring", steps["2 整套立绘"])
        self.assertIn("float", steps["2 整套立绘"])      # Gemini 的专属动作
        self.assertNotIn("avatar", steps["2 整套立绘"])

    def test_numbered_images_share_one_required_line(self):
        with mock.patch.multiple(character,
                                 required_poses=lambda: ["idle-2", "idle-3", "pat-2", "pat-3"],
                                 sprites=lambda cid: {"idle", "idle-2", "idle-3", "pat"},
                                 config=lambda cid: {"lines": {"idle": ["x"]}},
                                 text_tables=lambda cid: {"对话": [], "小本子": []}):
            steps = dict(character.check("sample"))
        missing = steps["4 台词和对话"]
        self.assertFalse(any(m.startswith("台词 idle") for m in missing))
        self.assertEqual(missing.count("台词 pat"), 1)
        self.assertNotIn("台词 pat-2", missing)
        self.assertIn("pat-2", steps["2 整套立绘"])

    def test_missing_picture_fails(self):
        glob = Path.glob
        def without_pat(self, pattern):
            return [p for p in glob(self, pattern) if p.name != "pat.webp"]
        with mock.patch.object(Path, "glob", without_pat):
            self.assertIn("pat", dict(character.check("minimax"))["2 整套立绘"])


class Brief(unittest.TestCase):
    def briefs(self, profile=PROFILE, cid="minimax"):
        with tempfile.TemporaryDirectory() as d:
            talk = Path(d)
            for f in ("口吻表.md", "模板/台词.md", "模板/小本子.md", "模板/换装.md"):
                (talk / f).parent.mkdir(exist_ok=True)
                (talk / f).write_text((character.TALK / f).read_text(encoding="utf-8"), encoding="utf-8")
            (talk / "设定").mkdir()
            (talk / "设定" / f"{cid}.md").write_text(profile, encoding="utf-8")
            with mock.patch.object(character, "TALK", talk):
                return character.make_briefs(cid)

    def test_filled_and_covers_everyone(self):
        out, bad = self.briefs()
        self.assertEqual(bad, [])
        others = [c for c in character.bases() if c != "minimax"]
        for name, t in out.items():
            self.assertNotIn("{{", t, name)
            blocks = t.split("```json\n")[1].split("```")[0]
            for o in others:
                self.assertIn(f">{o}\"" if "小本子" in name else f'"{o}":', blocks, name)

    def test_no_leftovers_from_old_characters(self):
        # 她自己的设定只能来自设定文件：模板里不能留着 MiniMax 的海螺、场记板
        out, _ = self.briefs()
        for name, t in out.items():
            rest = "\n".join(line for line in t.splitlines() if not line.startswith("|"))
            for word in ("海螺", "场记板", "录音笔", "头套"):
                self.assertNotIn(word, rest, name)

    def test_unfinished_profile_is_refused(self):
        self.assertTrue(self.briefs(PROFILE.replace("安静", "<三五条>"))[1])
        self.assertTrue(self.briefs(PROFILE.replace("安静", "待确认"))[1])

    def test_outfit_skin_is_short(self):
        out, bad = self.briefs(cid="gpt-astra")
        self.assertEqual((bad, len(out)), ([], 1))
        t = next(iter(out.values()))
        self.assertIn("outfit", t)
        self.assertIn("| swamped | 同时干太多事、手忙脚乱 |", t)
        self.assertNotIn("{{", t)

    def test_personality_skin_gets_everything(self):
        for cid in ("claude-saint", "gpt-onesie"):
            base = character.base_of(cid)
            out, bad = self.briefs(cid=cid)
            self.assertEqual((bad, len(out)), ([], 2))
            for name, t in out.items():
                self.assertNotIn("{{", t)
                self.assertNotIn("<!--", t)
                self.assertNotIn("新角色", t)
                block = t.split("```json\n")[1].split("```")[0]
                self.assertNotIn(f'"{base}":', block)      # 不和自己的原角色对话
                self.assertNotIn(f">{base}\"", block)
                self.assertIn(f'"{cid}>grok"' if "小本子" in name else '"grok":', block)
        talk = next(t for n, t in out.items() if "小本子" not in n)
        self.assertIn("| resetDone |", talk)               # GPT 的专属台词也要换口吻

    def test_voice_table_has_every_character(self):
        self.assertEqual(sorted(r[0] for r in character.voices()[0]), character.bases())


class Pack(unittest.TestCase):
    def pack(self, attachments):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        b = root / "art" / "任务" / "b"
        (b / "提示词").mkdir(parents=True)
        (root / "art" / "交接-API生图").mkdir()
        (root / "art/交接-API生图/新角色与新皮肤.md").write_text("## 0. API\n参数\n\n## 1. 流程\n不要\n", encoding="utf-8")
        for c in "xy":
            (root / "ref" / c).mkdir(parents=True)
            (root / "ref" / c / "v1.png").write_bytes(c.encode())
        items = []
        for c in "xy":
            items.append({"char": c, "pose": "pat", "state": "待画"})
            lines = "\n".join(f"  {i}. `{a.format(c=c)}`（参考）" for i, a in enumerate(attachments, 1))
            (b / "提示词" / f"{c}__pat.md").write_text(f"{lines}\n\n## 提示词\n\n```text\nDRAW {c}\n```\n", encoding="utf-8")
        items.append({"char": "z", "pose": "pat", "state": "已导入"})
        (b / "状态.json").write_text(json.dumps({"items": items}), encoding="utf-8")
        with mock.patch.object(character, "ROOT", root), contextlib.redirect_stdout(io.StringIO()):
            character.cmd_pack("b")
        return root / "output" / "画师交接" / "b"

    def test_pack(self):
        out = self.pack(["ref/{c}/v1.png", "art/任务/b/成品/{c}__edge__vN.png"])
        t = (out / "说明.md").read_text(encoding="utf-8")
        self.assertIn("共 2 张", t)
        self.assertIn("参数", t)
        self.assertNotIn("不要", t)
        self.assertIn("先画它", t)
        self.assertEqual({p.read_bytes() for p in (out / "附件").iterdir()}, {b"x", b"y"})   # 同名附件不互相盖掉

    def test_missing_attachment_is_refused(self):
        with self.assertRaises(SystemExit):
            self.pack(["ref/{c}/v9.png"])


if __name__ == "__main__":
    unittest.main()

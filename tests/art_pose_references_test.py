"""出题时明确指定同动作参考图的批次必须保留原附件和顺序。"""
import importlib.util
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("art", ROOT / "tools/art.py")
art = importlib.util.module_from_spec(spec)
spec.loader.exec_module(art)


class PoseReferenceTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        art.ROOT = Path(tmp.name)
        art.ART = art.ROOT / "art"
        art.CHARACTERS = art.ROOT / "characters"
        self.batch = "test"
        self.folder = art.batch_dir("test") / "提示词"
        self.folder.mkdir(parents=True)
        self.prompt = self.folder / "claude-antlers__reading.md"
        self.item = {"char": "claude-antlers", "pose": "reading", "notes": [],
                     "references": [{"path": "characters/claude/reading-2.webp"},
                                    {"path": "characters/claude-antlers/idle.webp"}]}
        self.head = "# Reading\n\n- 保存到：`out.png`\n- 附件（按顺序附上）：\n" + "".join(
            f"  {n}. `{f['path']}`（参考）\n" for n, f in enumerate(self.item["references"], 1))
        self.body = "\n## 提示词\n\n```text\nKeep the eyes.\n```\n"
        self.prompt.write_text(self.head + self.body)

    def test_repeated_feedback_keeps_exact_base_and_drawing_instructions(self):
        self.item["notes"] = ["眼睛朝下"]
        art.write_prompt(self.batch, {}, self.item)
        self.item["notes"].append("发丝画细些")
        art.write_prompt(self.batch, {}, self.item)
        text = self.prompt.read_text()
        self.assertTrue(text.startswith(self.head))
        self.assertTrue(text.endswith(self.body))
        for note in self.item["notes"]:
            self.assertEqual(text.count(note), 1)

    def test_missing_or_changed_reference_cannot_fall_back_to_idle(self):
        self.prompt.write_text(self.prompt.read_text().replace("reading-2.webp", "idle.webp"))
        with self.assertRaises(ValueError):
            art.write_prompt(self.batch, {}, self.item)
        self.prompt.unlink()
        with self.assertRaises(ValueError):
            art.write_prompt(self.batch, {}, self.item)

    def test_original_pose_can_be_a_numbered_variant_or_a_later_reference(self):
        self.item["references"].insert(0, {"path": "art/任务/test/成品/claude-antlers__other__vN.png"})
        ref = art.CHARACTERS / "claude/reading-2.webp"
        ref.parent.mkdir(parents=True)
        ref.touch()
        self.assertEqual(art.original_pose_ref(self.item), ref)
        self.assertIsNone(art.original_pose_ref({"char": "claude-antlers", "pose": "reading"}))


if __name__ == "__main__":
    unittest.main()

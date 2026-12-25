"""导入存档的文件部分（Linux 外壳 save_file.py）：断电接着做、写失败恢复、备份。和 tests/SaveFileProbe.swift 对着"""
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.linux import save_file  # noqa: E402
from app.linux.save_file import PARTS, SaveFile, read, write  # noqa: E402

NEW = {**{p: {"n": 2} for p in PARTS}, "names": {"gpt": "小G"}, "skins": {}}


class SaveFileTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.f = SaveFile(Path(tmp.name))
        write(self.f.file("notebook"), {"n": 1})

    def n(self, part):
        return (read(self.f.file(part)) or {}).get("n")

    def test_pack(self):
        save = self.f.pack("1.4.6", {"gpt": "G"}, {})
        self.assertEqual((save["app"], save["kind"], save["v"], save["notebook"]), ("CrossPet", "save", 1, {"n": 1}))
        self.assertNotIn("cards", save)

    def test_resume_after_power_loss_and_never_twice(self):
        self.assertIsNone(self.f.apply())
        self.f.stage(NEW, "x")
        self.assertEqual(self.n("notebook"), 1)
        self.assertEqual(self.f.apply()["names"], {"gpt": "小G"})
        self.assertEqual(([self.n(p) for p in PARTS], self.f.stamp, self.f.pending.exists()), ([2, 2, 2], "x", False))
        write(self.f.file("notebook"), {"n": 3})
        self.f.stage(NEW, "x")
        self.assertIsNone(self.f.apply())
        self.assertEqual((self.n("notebook"), self.f.pending.exists()), (3, False))

    def test_bad_input_changes_nothing(self):
        with self.assertRaises(ValueError):
            self.f.stage({"notebook": {}}, "y")
        self.f.pending.write_text("{", encoding="utf-8")
        self.assertIsNone(self.f.apply())
        self.assertEqual((self.n("notebook"), self.f.pending.exists()), (1, False))

    def test_half_written_is_rolled_back(self):
        (self.f.file("friendship") / "x").mkdir(parents=True)
        self.f.stage(NEW, "x")
        with self.assertRaises(OSError):
            self.f.apply()
        self.assertEqual((self.n("notebook"), self.f.file("cards").exists(), self.f.stamp, self.f.pending.exists()), (1, False, None, False))

    def test_backups(self):
        self.f.backups.mkdir()
        (self.f.backups / "我的.json").write_text("{}", encoding="utf-8")
        for i in range(7):
            self.f.backup({"n": i}, datetime(2026, 12, 25, 10, 0, i))
        mine = sorted(self.f.backups.glob(f"{save_file.BACKUP_PREFIX}*"))
        self.assertEqual([read(p)["n"] for p in mine], [2, 3, 4, 5, 6])
        self.assertTrue((self.f.backups / "我的.json").exists())

    def test_backup_failure_raises(self):
        self.f.backups.write_text("", encoding="utf-8")
        with self.assertRaises(OSError):
            self.f.backup({})


if __name__ == "__main__":
    unittest.main()

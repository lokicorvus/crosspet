"""gacha.py install：把打好的弹包装进本机数据目录（下载做好之前试卡册用）。
   python3 tests/gacha_install_test.py"""
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class InstallTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        t = Path(self.temp.name)
        self.repo, self.data = t / "repo", t / "data"
        built = self.repo / "build" / "卡册" / "CP-T"
        (built / "img").mkdir(parents=True)
        (built / "cards.json").write_text('{"弹": "CP-T"}')
        (built / "img" / "a.webp").write_bytes(b"x")

    def run_install(self, dan="CP-T"):
        env = {**os.environ, "CROSSPET_ART_ROOT": str(self.repo)}
        return subprocess.run([sys.executable, str(ROOT / "tools" / "gacha.py"), "install", dan, str(self.data)],
                              env=env, capture_output=True, text=True)

    def test_copies_bundle_into_data_dir(self):
        self.assertEqual(self.run_install().returncode, 0)
        self.assertTrue((self.data / "cards" / "CP-T" / "img" / "a.webp").exists())
        self.assertTrue((self.data / "cards" / "CP-T" / "cards.json").exists())

    def test_reinstall_removes_old_files(self):
        self.run_install()
        stale = self.data / "cards" / "CP-T" / "img" / "old.webp"
        stale.write_bytes(b"y")
        self.assertEqual(self.run_install().returncode, 0)
        self.assertFalse(stale.exists())

    def test_unbuilt_set_fails(self):
        r = self.run_install("CP-99")
        self.assertEqual(r.returncode, 1)
        self.assertFalse((self.data / "cards" / "CP-99").exists())


if __name__ == "__main__":
    unittest.main()

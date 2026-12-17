"""python3 -m unittest tests.packs_test：皮肤包工具 tools/packs.py"""
import hashlib
import json
import os
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
import packs


class PacksTest(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        t = Path(t.name)
        self.sample, self.chars, self.out, self.app = t / "sample", t / "characters", t / "out", t / "app"
        # 三端（Python、Swift、C#）共用的样本，期望值 63ff95b4
        for d in (self.sample, self.chars / "gpt-x"):
            d.mkdir(parents=True)
            (d / "character.json").write_bytes(b'{"skinOf":"gpt"}\n')
            (d / "idle.webp").write_bytes(b"A")
            (d / "idle-2.webp").write_bytes(b"B")
            (d / ".DS_Store").write_bytes(b"x")
        (self.chars / "gpt-x" / "portrait.webp").write_bytes(b"P")
        (self.chars / "gpt-x" / "raw").mkdir()
        (self.chars / "gpt-x" / "raw" / "big.png").write_bytes(b"raw")
        for base in ("gpt", "egg-gpt"):
            (self.chars / base).mkdir()
            (self.chars / base / "character.json").write_text('{"name":"x"}')
        (self.chars / "LICENSE.md").write_text("l")

    def test_version_matches_shared_sample(self):
        self.assertEqual(packs.version_of(self.sample), "63ff95b4")

    def test_zip_is_byte_identical_and_repeatable(self):
        cat = packs.build(self.chars, self.out)
        s = cat["skins"][0]
        self.assertEqual((s["id"], s["skinOf"]), ("gpt-x", "gpt"))
        z = self.out / s["file"]
        first = z.read_bytes()
        self.assertEqual(s["file"], f"gpt-x-{s['version']}.zip")
        self.assertEqual((s["size"], s["sha256"]), (len(first), hashlib.sha256(first).hexdigest()))
        with zipfile.ZipFile(z) as zf:
            self.assertTrue(all(i.compress_type == zipfile.ZIP_STORED for i in zf.infolist()))
            self.assertEqual(sorted(zf.namelist()), [f"gpt-x/{n}" for n in ("character.json", "idle-2.webp", "idle.webp", "portrait.webp")])
            for n in zf.namelist():
                self.assertEqual(zf.read(n), (self.chars / n).read_bytes())
        for f in (self.chars / "gpt-x").iterdir():
            os.utime(f, (1, 1))
        packs.build(self.chars, self.out)
        self.assertEqual(z.read_bytes(), first)          # 和修改时间无关

    def test_stage_release_has_no_skins(self):
        packs.build(self.chars, self.out)
        packs.stage(self.chars, self.out, self.app, with_skins=False)
        self.assertEqual(sorted(p.name for p in (self.app / "characters").iterdir()), ["LICENSE.md", "egg-gpt", "gpt"])
        self.assertEqual((self.app / "web/skins/gpt-x/portrait.webp").read_bytes(), b"P")
        self.assertTrue((self.app / "web/skins/catalog.json").exists())

    def test_stage_local_has_stamped_skins(self):
        cat = packs.build(self.chars, self.out)
        packs.stage(self.chars, self.out, self.app, with_skins=True)
        d = self.app / "characters/gpt-x"
        self.assertEqual(json.loads((d / ".crosspet-pack.json").read_text()), {"id": "gpt-x", "version": cat["skins"][0]["version"]})
        self.assertFalse((d / "raw").exists())
        self.assertEqual(packs.version_of(d), cat["skins"][0]["version"])   # 记号不影响版本

    def test_compare(self):
        cat = {"tag": "packs", "skins": [{"id": "a", "file": "a-1.zip", "size": 3, "sha256": "ff"}]}
        good = {"name": "a-1.zip", "size": 3, "digest": "sha256:ff", "state": "uploaded"}
        self.assertEqual(packs.compare(cat, [good]), [])
        self.assertEqual(len(packs.compare(cat, [])), 1)                                 # 没上传
        self.assertEqual(len(packs.compare(cat, [{**good, "digest": "sha256:00"}])), 1)  # 内容不对
        self.assertEqual(len(packs.compare(cat, [{**good, "digest": None}])), 1)         # 查不到校验值也不放行

    def test_refuses_crlf_json(self):
        """Windows 上的旧克隆可能还是 CRLF：照它算出来的版本和传上去的包对不上，用户下载全是 404"""
        with tempfile.TemporaryDirectory() as t:
            t = Path(t)
            d = t / "characters/gpt-x"
            d.mkdir(parents=True)
            (d / "character.json").write_bytes(b'{"skinOf":"gpt"}\r\n')
            (d / "idle.webp").write_bytes(b"A\r\n")
            with self.assertRaises(SystemExit) as e:
                packs.build(t / "characters", t / "out")
            self.assertIn("character.json", str(e.exception))
            (d / "character.json").write_bytes(b'{"skinOf":"gpt"}\n')   # 图里碰巧有这两个字节不算
            packs.build(t / "characters", t / "out")


if __name__ == "__main__":
    unittest.main()

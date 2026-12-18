"""python3 -m unittest tests.gacha_pack_test：弹包里的大图必须和成品 PNG 像素一致（卡图要无损）"""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

from PIL import Image

TOOL = Path(__file__).resolve().parent.parent / "tools" / "gacha.py"
sys.path.insert(0, str(TOOL.parent))
import packs   # noqa: E402


class PackLossless(unittest.TestCase):
    def test_big_image_is_pixel_identical(self):
        with tempfile.TemporaryDirectory() as t:
            batch = Path(t) / "art" / "抽卡" / "CP-T-一"
            (batch / "成品").mkdir(parents=True)
            src = Image.frombytes("RGB", (64, 96), os.urandom(64 * 96 * 3))   # 噪点图：有损一定对不上
            src.save(batch / "成品" / "c1__v1.png")
            (batch / "卡单.json").write_text(json.dumps({"卡": [{"编号": "c1", "卡种": "R-日常", "角色": ["gpt"]}]}))
            r = subprocess.run([sys.executable, str(TOOL), "pack", "CP-T"], env={**os.environ, "CROSSPET_ART_ROOT": t},
                               capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            out = Path(t) / "build" / "卡册" / "CP-T"
            card = json.loads((out / "cards.json").read_text())["卡"][0]
            with Image.open(out / card["图"]) as got:
                self.assertEqual(got.size, src.size)
                self.assertEqual(got.convert("RGB").tobytes(), src.tobytes())


class PackParts(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.t = Path(self.temp.name)
        batch = self.t / "art" / "抽卡" / "CP-T-一"
        (batch / "成品").mkdir(parents=True)
        cards = []
        for i in range(6):
            Image.frombytes("RGB", (64, 96), os.urandom(64 * 96 * 3)).save(batch / "成品" / f"c{i}__v1.png")
            cards.append({"编号": f"c{i}", "卡种": "R-日常", "角色": ["gpt"]})
        (batch / "卡单.json").write_text(json.dumps({"卡": cards}))
        # N 卡：一张基础角色、一张皮肤
        (self.t / "characters" / "gpt").mkdir(parents=True)
        (self.t / "characters" / "gpt-x").mkdir(parents=True)
        (self.t / "characters" / "gpt" / "character.json").write_text("{}")
        (self.t / "characters" / "gpt-x" / "character.json").write_text('{"skinOf": "gpt"}')
        self.sprites = {}
        for cid in ("gpt", "gpt-x"):
            data = os.urandom(300)
            (self.t / "characters" / cid / "idle.webp").write_bytes(data)
            self.sprites[cid] = data
        nb = self.t / "art" / "抽卡" / "CP-T-N卡"
        nb.mkdir(parents=True)
        (nb / "N卡单.json").write_text(json.dumps({"卡": [
            {"编号": "N-gpt", "角色": "gpt", "立绘": "characters/gpt/idle.webp"},
            {"编号": "N-gpt-x", "角色": "gpt-x", "立绘": "characters/gpt-x/idle.webp"}]}))
        self.out = self.t / "build" / "卡册" / "CP-T"

    def pack(self, *extra, version=None, ok=True):
        env = {**os.environ, "CROSSPET_ART_ROOT": str(self.t), "CROSSPET_PACK_PART_MB": "0.05"}
        if version:
            env["CROSSPET_VERSION"] = version   # 测试用：假装仓库 VERSION 是这个值
        r = subprocess.run([sys.executable, str(TOOL), "pack", "CP-T", *extra], env=env, capture_output=True, text=True)
        if ok:
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        return r

    def index(self):
        return json.loads((self.out.parent / "cards-index.json").read_text())

    def test_parts_index_and_version(self):
        self.pack()
        out = self.out
        idx = self.index()
        s = idx["sets"][0]
        self.assertEqual((idx["v"], idx["tag"], s["id"]), (1, "packs", "CP-T"))
        self.assertGreater(len(s["parts"]), 1)
        self.assertEqual(s["size"], sum(p["size"] for p in s["parts"]))
        self.assertEqual(s["cards"], 6)
        self.assertEqual(s["minApp"], (TOOL.parent.parent / "VERSION").read_text().strip())   # 第一次打 = 仓库 VERSION
        self.assertEqual(s["version"], packs.version_of(out))
        stamp = json.loads((out / ".crosspet-pack.json").read_text())
        self.assertEqual(stamp, {"id": "CP-T", "version": s["version"]})
        got = []
        for n, p in enumerate(s["parts"], 1):
            self.assertEqual(p["file"], f"CP-T-{s['version']}-{n}.zip")
            f = out.parent / "release" / p["file"]
            self.assertEqual(f.stat().st_size, p["size"])
            self.assertEqual(hashlib.sha256(f.read_bytes()).hexdigest(), p["sha256"])
            with zipfile.ZipFile(f) as z:
                self.assertTrue(all(n.startswith("CP-T/") for n in z.namelist()))
                self.assertTrue(all(i.compress_type == zipfile.ZIP_STORED and i.date_time == (2020, 1, 1, 0, 0, 0)
                                    for i in z.infolist()))
                got += [n[len("CP-T/"):] for n in z.namelist()]
        self.assertEqual(sorted(got), sorted(rel for rel, _ in packs.files_of(out)))
        self.assertFalse((out.parent / "索引.json").exists())
        self.assertFalse((out.parent / "CP-T.zip").exists())

    def test_min_app_first_pack_is_full_version(self):
        self.pack(version="1.5.0-beta.2")
        self.assertEqual(self.index()["sets"][0]["minApp"], "1.5.0-beta.2")

    def test_min_app_kept_when_repacked_after_version_change(self):
        self.pack(version="1.5.0")
        self.pack(version="1.7.0")
        self.assertEqual(self.index()["sets"][0]["minApp"], "1.5.0")

    def test_min_app_option_changes_it(self):
        self.pack(version="1.5.0")
        self.pack("--min-app", "1.6.0", version="1.7.0")
        self.assertEqual(self.index()["sets"][0]["minApp"], "1.6.0")
        self.pack(version="1.8.0")
        self.assertEqual(self.index()["sets"][0]["minApp"], "1.6.0")

    def test_min_app_rejects_non_version(self):
        r = self.pack("--min-app", "latest", ok=False)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("--min-app", r.stdout + r.stderr)
        self.assertFalse((self.out.parent / "cards-index.json").exists())

    def test_same_input_same_parts(self):
        self.pack()
        first = [(p["file"], p["sha256"]) for p in self.index()["sets"][0]["parts"]]
        self.pack()
        again = self.index()["sets"][0]["parts"]
        self.assertEqual(first, [(p["file"], p["sha256"]) for p in again])
        self.assertEqual(sorted(f.name for f in (self.out.parent / "release").iterdir()), sorted(n for n, _ in first))

    def test_old_parts_of_this_set_are_cleared(self):
        rel = self.out.parent / "release"
        rel.mkdir(parents=True)
        (rel / "CP-T-00000000-1.zip").write_bytes(b"old")
        (rel / "CP-U-00000000-1.zip").write_bytes(b"other set")
        self.pack()
        self.assertFalse((rel / "CP-T-00000000-1.zip").exists())
        self.assertTrue((rel / "CP-U-00000000-1.zip").exists())

    def test_index_keeps_other_sets(self):
        self.pack()
        idx = self.index()
        idx["sets"].insert(0, {"id": "CP-00", "name": "第 0 弹"})
        (self.out.parent / "cards-index.json").write_text(json.dumps(idx))
        self.pack()
        self.assertEqual([x["id"] for x in self.index()["sets"]], ["CP-00", "CP-T"])

    def test_no_background_by_default(self):
        self.pack()
        self.assertNotIn("背景", json.loads((self.out / "cards.json").read_text()))

    def test_set_background_goes_into_pack(self):
        self.pack()
        v1 = self.index()["sets"][0]["version"]
        bg = self.t / "art" / "抽卡" / "CP-T-背景" / "成品"   # 只有成品，没有卡单.json：不报错、不算卡
        bg.mkdir(parents=True)
        src = Image.frombytes("RGB", (96, 64), os.urandom(96 * 64 * 3))
        src.save(bg / "背景.png")
        self.pack()
        data = json.loads((self.out / "cards.json").read_text())
        self.assertEqual(len(data["卡"]), 6)
        self.assertRegex(data["背景"], r"^img/[0-9a-f]{12}\.webp$")
        got = Image.open(self.out / data["背景"]).convert("RGB")
        self.assertEqual(list(got.getdata()), list(src.getdata()))
        names = set()
        for p in self.index()["sets"][0]["parts"]:
            with zipfile.ZipFile(self.out.parent / "release" / p["file"]) as z:
                names |= set(z.namelist())
        self.assertIn("CP-T/" + data["背景"], names)
        self.assertNotEqual(self.index()["sets"][0]["version"], v1)

    def test_skin_n_card_sprite_goes_into_pack(self):
        self.pack()
        n = {c["卡号"]: c for c in json.loads((self.out / "cards.json").read_text())["N卡"]}
        self.assertNotIn("图", n["N-gpt"])
        img = n["N-gpt-x"]["图"]
        self.assertRegex(img, r"^img/[0-9a-f]{12}\.webp$")
        self.assertEqual((self.out / img).read_bytes(), self.sprites["gpt-x"])

    def test_install_carries_stamp(self):
        self.pack()
        data = self.t / "data"
        env = {**os.environ, "CROSSPET_ART_ROOT": str(self.t)}
        r = subprocess.run([sys.executable, str(TOOL), "install", "CP-T", str(data)], env=env, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual((data / "cards" / "CP-T" / ".crosspet-pack.json").read_bytes(),
                         (self.out / ".crosspet-pack.json").read_bytes())


if __name__ == "__main__":
    unittest.main()

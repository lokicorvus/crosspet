import importlib.util
import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("art", ROOT / "tools/art.py")
art = importlib.util.module_from_spec(spec)
spec.loader.exec_module(art)


class CardChecksTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "candidate.png"

    def check(self, image, kind):
        image.save(self.path)
        return art.check_image(self.path, "kimi", kind)

    def passes(self, checks):
        return not any(c["level"] == "fail" for c in checks)

    def avatar(self):
        im = Image.new("RGBA", (1024, 1024))
        d = ImageDraw.Draw(im)
        d.ellipse((20, 410, 540, 940), fill=(100, 100, 180, 255))
        d.rectangle((80, 880, 500, 1023), fill=(50, 50, 100, 255))
        return im

    def test_scene_keeps_opaque_background(self):
        self.assertTrue(self.passes(self.check(Image.new("RGB", (1024, 1536), "navy"), "portrait")))

    def test_scene_rejects_transparent_holes(self):
        im = Image.new("RGBA", (1024, 1536), "navy")
        im.putpixel((10, 10), (0, 0, 0, 0))
        self.assertFalse(self.passes(self.check(im, "portrait")))

    def test_scene_rejects_wrong_aspect(self):
        self.assertFalse(self.passes(self.check(Image.new("RGB", (1536, 1024), "navy"), "portrait")))

    def test_avatar_allows_intentional_bottom_cut(self):
        self.assertTrue(self.passes(self.check(self.avatar(), "avatar")))

    def test_avatar_rejects_opaque_background(self):
        self.assertFalse(self.passes(self.check(Image.new("RGB", (1024, 1024), "white"), "avatar")))

    def test_avatar_rejects_empty_image(self):
        self.assertFalse(self.passes(self.check(Image.new("RGBA", (1024, 1024)), "avatar")))

    def test_avatar_rejects_floating_cutout(self):
        im = self.avatar()
        ImageDraw.Draw(im).rectangle((0, 900, 1023, 1023), fill=(0, 0, 0, 0))
        self.assertFalse(self.passes(self.check(im, "avatar")))


if __name__ == "__main__":
    unittest.main()

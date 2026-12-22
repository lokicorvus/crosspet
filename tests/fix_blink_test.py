#!/usr/bin/env python3
"""眨眼帧修正（tools/fix_blink.py）：闭眼图整张偏了，也只换眼睛，头发和身体一个像素都不动。
    python3 tests/fix_blink_test.py
"""
import sys
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import fix_blink  # noqa: E402

SKINS = ("claude-antlers", "gpt-miracle", "gemini-antigravity")


def load(cid, pose):
    return np.array(Image.open(ROOT / "characters" / cid / f"{pose}.webp").convert("RGBA"))


def moved(idle, blink):
    """变了的地方的外框（上、下、左、右）和占全图的比例"""
    d = np.abs(fix_blink.flat(idle) - fix_blink.flat(blink)).mean(axis=2) > 25
    ys, xs = np.nonzero(d)
    return (ys.min(), ys.max(), xs.min(), xs.max()), d.mean()


class FixBlink(unittest.TestCase):
    def test_shipped(self):
        for cid in SKINS:
            with self.subTest(cid):
                idle = load(cid, "idle")
                (y0, y1, _, _), part = moved(idle, load(cid, "idle-blink"))
                self.assertLess(part, .02)
                self.assertLess(y1 - y0, idle.shape[0] * .15)

    def test_redrawn_whole_picture(self):
        cid = "gpt-miracle"
        idle, blink = load(cid, "idle"), load(cid, "idle-blink")
        off = np.clip(fix_blink.warp(blink.astype(float), (1.012, .99, 4, -3)), 0, 255).astype("uint8")
        self.assertGreater(moved(idle, off)[1], .05)
        out, note = fix_blink.fix(idle, off)
        self.assertIsNotNone(out, note)
        self.assertLess(moved(idle, out)[1], .02)
        same = (out == idle).all(axis=2)
        self.assertTrue(same[int(idle.shape[0] * .5):].all() and same[:int(idle.shape[0] * .2)].all())

    def test_not_a_blink(self):
        idle = load("gpt-miracle", "idle")
        self.assertIsNone(fix_blink.fix(idle, idle)[0])
        # 照另一张比例不同的 idle 画的，不能硬拉过来用
        tall = fix_blink.warp(load("gpt-miracle", "idle-blink").astype(float), (.86, 1, -20, 0))
        self.assertIsNone(fix_blink.fix(idle, np.clip(tall, 0, 255).astype("uint8"))[0])


if __name__ == "__main__":
    unittest.main()

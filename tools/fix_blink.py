#!/usr/bin/env python3
"""眨眼帧修正。生图模型给的 idle-blink 往往整张重画，和 idle 有细微错位、大小也差一点，直接用会让人眨眼时抖一下。
先把 idle-blink 对齐到 idle（整张算缩放和位移，再每只眼睛各微调一次），然后只把两只眼睛贴回 idle，其余像素和 idle 一样。
    python3 tools/fix_blink.py <角色id>
只能对刚导入的 idle-blink 跑一次；已经修过的再跑，出来也不会更好，要重来就从 art/原图 重新导入。
找不准两只眼睛时报错退出、不写文件，要人来看，不拿整张重画的图凑数。
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage, optimize
from scipy.spatial import ConvexHull


def flat(rgba):
    """垫一层灰底，透明的地方才好比"""
    a = rgba[..., 3:] / 255
    return rgba[..., :3] * a + 235 * (1 - a)


def warp(img, p):
    """p = 横竖缩放、上下左右位移，绕图中心"""
    sy, sx, ty, tx = p
    cy, cx = img.shape[0] / 2, img.shape[1] / 2
    m = np.diag([1 / sy, 1 / sx])
    off = np.array([cy, cx]) - m @ np.array([cy + ty, cx + tx])
    if img.ndim == 2:
        return ndimage.affine_transform(img, m, off, order=1, mode="nearest")
    return np.dstack([ndimage.affine_transform(img[..., k], m, off, order=3, mode="nearest") for k in range(img.shape[2])])


def align(base, other, weight, start, steps, scale=True):
    """让 other 贴合 base。差得太多的像素（眼睛本来就不一样）封顶，不让它们带偏"""
    p = np.array(start, float)
    for sigma, cap in steps:
        b, o = ndimage.gaussian_filter(base, sigma), ndimage.gaussian_filter(other, sigma)

        def cost(q):
            full = q if scale else np.r_[p[:2], q]
            return float((np.minimum(np.abs(warp(o, full) - b), cap) * weight).sum() / weight.sum())
        x0 = p if scale else p[2:]
        jump = np.array([.01, .01, 3, 3]) if scale else np.array([1.5, 1.5])
        simplex = np.vstack([x0, x0 + np.diag(jump * min(1, sigma / 2 + .3))])
        q = optimize.minimize(cost, x0, method="Nelder-Mead", options={"initial_simplex": simplex, "xatol": 1e-4, "fatol": 1e-4, "maxiter": 300}).x
        p = q if scale else np.r_[p[:2], q]
    return p


def eyes(idle, blink):
    """两只眼睛的位置：头部里差别最厚实、左右差不多高、差不多大的两块。返回两块遮罩，或者 None 和原因"""
    h, w = idle.shape[:2]
    diff = np.abs(idle - blink).max(axis=2)
    diff[int(h * .6):] = 0
    core = ndimage.binary_opening(diff > 45, iterations=4)
    core = ndimage.binary_dilation(core, iterations=4)   # 高光、瞳孔把一只眼睛切成几块的，连回来
    lab, n = ndimage.label(core)
    if n < 2:
        return None, "没找到两只眼睛"
    size = ndimage.sum_labels(core, lab, range(1, n + 1))
    mid = ndimage.center_of_mass(core, lab, range(1, n + 1))
    top = sorted(range(n), key=lambda i: -size[i])[:8]
    pairs = [(size[i] + size[j], i, j) for k, i in enumerate(top) for j in top[k + 1:]
             if size[j] > size[i] * .35 and abs(mid[i][0] - mid[j][0]) < h * .08 and w * .1 < abs(mid[i][1] - mid[j][1]) < w * .5]
    if not pairs:
        return None, "没找到一左一右差不多大的两只眼睛"
    total, i, j = max(pairs)
    if not h * w * .004 < total < h * w * .06:
        return None, f"找到的两块占全图 {total * 100 / h / w:.1f}%，不像眼睛"
    out = []
    for k in (i, j):   # 眼眶、睫毛颜色淡，再往外找一圈连着的，然后整只包起来，免得漏下半截眼眶
        part = lab == k + 1
        near = ndimage.binary_dilation(part, iterations=12)
        part = ndimage.binary_propagation(part, mask=near & (ndimage.gaussian_filter(diff, 1) > 14) | part)
        ys, xs = np.nonzero(part)
        pts = np.column_stack([xs, ys])
        shape = Image.new("L", (w, h), 0)
        ImageDraw.Draw(shape).polygon([tuple(map(int, pts[v])) for v in ConvexHull(pts).vertices], fill=1, outline=1)
        out.append(np.array(shape) > 0)
    return out, None


def fix(idle, blink):
    ih, w = idle.shape[:2]
    fi, fb = flat(idle), flat(blink)
    gi, gb = fi.mean(axis=2), fb.mean(axis=2)
    head = np.zeros((ih, w))
    head[:int(ih * .6)] = 1
    p = align(gi, gb, head, (1, 1, 0, 0), ((6, 60), (2.5, 40), (1, 30)))
    if max(abs(p[0] - 1), abs(p[1] - 1)) > .06 or max(abs(p[2]), abs(p[3])) > ih * .05:
        return None, f"和 idle 差太多（缩放 {p[0]:.3f}/{p[1]:.3f}，位移 {p[2]:.1f}/{p[3]:.1f}），多半不是照这张 idle 画的"
    masks, why = eyes(fi, warp(fb, p))
    if why:
        return None, why
    out = idle.astype(float)
    for m in masks:
        near = ndimage.binary_dilation(m, iterations=16)
        ring = (near & ~ndimage.binary_dilation(m, iterations=2)).astype(float)
        q = align(gi, gb, ring, p, ((1, 30),), scale=False)
        soft = np.clip(ndimage.gaussian_filter(ndimage.binary_dilation(m, iterations=3).astype(float), 1.6), 0, 1)[..., None]
        new = warp(blink.astype(float), q)
        # 整张重画的颜色会偏一点，照眼睛正下方的脸颊调回来
        cheek = ring > 0
        cheek[:np.nonzero(m.any(axis=1))[0].max() + 1] = False
        cheek &= m.any(axis=0)
        new[..., :3] += np.clip(np.median((idle[..., :3] - new[..., :3])[cheek], axis=0), -12, 12) if cheek.any() else 0
        out = out * (1 - soft) + new * soft
    out[..., 3] = idle[..., 3]
    return np.clip(np.rint(out), 0, 255).astype("uint8"), f"缩放 {p[0]:.3f}/{p[1]:.3f}，位移 {p[2]:.1f}/{p[3]:.1f}"


def main():
    d = Path(__file__).resolve().parent.parent / "characters" / sys.argv[1]
    idle = Image.open(d / "idle.webp").convert("RGBA")
    blink = Image.open(d / "idle-blink.webp").convert("RGBA")
    if blink.size != idle.size:
        blink = blink.resize(idle.size, Image.LANCZOS)
    out, note = fix(np.array(idle), np.array(blink))
    if out is None:
        sys.exit(f"{d.name}/idle-blink.webp 没修：{note}。先别上线，看一下图")
    Image.fromarray(out).save(d / "idle-blink.webp", "WEBP", quality=92, method=6)
    print(f"{d.name}/idle-blink.webp 只换了两只眼睛（{note}）")


if __name__ == "__main__":
    main()

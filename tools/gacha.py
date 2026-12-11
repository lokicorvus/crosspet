#!/usr/bin/env python3
"""抽卡卡图的提示词和检查。

  python3 tools/gacha.py prompts <批次>   按 art/抽卡/<批次>/卡单.json 生成 提示词/ 和 任务.md
                                          （要重画的卡在卡单里加 "重画": "原因"，画完重画的那版后删掉这行；
                                          不用最新一版时加 "选用": "v1"）
  python3 tools/gacha.py check <批次>     检查 成品/ 里每张卡图：有没有、尺寸是不是 1024x1536（卡单里写了 "横版": true 的是 1536x1024）

提示词由这些拼成：art/规则/卡图-通用.txt（卡单里写了 "通用" 的换成那个文件） + art/规则/卡种-<卡种>.txt（+ 画风反转的 STYLE 行）
+ 每个角色 art/角色/<id>.md 里的角色锁定（去掉立绘画布用的 OVERRIDE 段和 HEIGHT LOCK 行，加上「卡图补充:」那行） + 卡单里的画面 + 参考图（本机绝对路径；卡单里写了「参考」列表的，接在角色参考图后面；写了「角色参考数」的，每人只带前几张角色参考图）。
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "art"
RULES = ART / "规则"


def lock_of(cid):
    md = (ART / "角色" / f"{cid}.md").read_text()
    m = re.search(r"## 角色锁定\s*```text\n(.*?)\n```", md, re.S)
    if not m:
        sys.exit(f"art/角色/{cid}.md 里找不到「角色锁定」")
    # 角色锁定里给桌宠立绘用的画布、贴边规定，卡图用不上，去掉
    paras = [p for p in m.group(1).split("\n\n") if "OVERRIDE" not in p]
    paras = ["\n".join(l for l in p.split("\n") if "HEIGHT LOCK" not in l) for p in paras]
    # 卡图和桌宠立绘不一样的地方，写在角色文件里「卡图补充:」一行
    extra = re.search(r"^卡图补充:\s*(.+)$", md, re.M)
    if extra:
        paras.append("CARD ILLUSTRATION NOTE: " + extra.group(1).strip())
    refs = re.search(r"^参考图:\s*(.+)$", md, re.M)
    refs = [r.strip() for r in refs.group(1).split(",")] if refs else []
    return "\n\n".join(paras), refs


def load(batch):
    d = ART / "抽卡" / batch
    f = d / "卡单.json"
    if not f.exists():
        sys.exit(f"没有 {f.relative_to(ROOT)}")
    return d, json.loads(f.read_text())


def prompts(batch):
    d, spec = load(batch)
    base = (RULES / spec.get("通用", "卡图-通用.txt")).read_text().strip()   # 不是卡图的批次（如大人定妆）在卡单里写 "通用": "<规则文件名>"
    out = d / "提示词"
    out.mkdir(exist_ok=True)
    rows = []
    for c in spec["卡"]:
        cid, kind = c["编号"], c["卡种"]
        kind_f = RULES / f"卡种-{kind}.txt"
        if not kind_f.exists():
            sys.exit(f"{cid}：没有卡种文件 {kind_f.relative_to(ROOT)}")
        parts = [base, kind_f.read_text().strip()]
        if c.get("横版"):   # 横版卡（如群像，也直接当壁纸）：尺寸和留边规则换成 art/规则/横版.txt
            parts.append((RULES / "横版.txt").read_text().strip())
        if c.get("风格"):
            parts.append(c["风格"].strip())
        refs = []
        for i, ch in enumerate(c["角色"]):
            lock, r = lock_of(ch)
            if len(c["角色"]) > 1:
                lock = f"CHARACTER {i + 1} of {len(c['角色'])}:\n{lock}"
            parts.append(lock)
            # 「角色参考数」：每人只带前几张角色参考图（群像人多，带全了太多）；0 = 不带，只用卡单「参考」
            refs += r[:c["角色参考数"]] if "角色参考数" in c else r
        refs += c.get("参考", [])   # 卡单里另加的参考图（如 UR 的大人定妆图），排在角色参考图后面
        parts.append("SCENE: " + c["画面"].strip())
        missing = [r for r in refs if not (ROOT / r).exists()]
        parts.append("REFERENCE IMAGES - open these files from disk and use them as the attached character references, in this order: "
                     + "; ".join(str(ROOT / r) for r in refs) + ".")
        save = d / "成品" / f"{cid}__vN.png"
        text = (f"# {cid}（{kind}，{' + '.join(c['角色'])}）\n\n"
                f"保存到：`{save.relative_to(ROOT)}`（vN 换成下一个没用过的数字）\n"
                f"生图设置：{'1536x1024 横图' if c.get('横版') else '1024x1536 竖图'}，transparent_background: false\n\n"
                f"## 提示词\n\n```\n" + "\n\n".join(parts) + "\n```\n")
        (out / f"{cid}.md").write_text(text)
        drawn = any((d / "成品").glob(f"{cid}__v*.png"))
        state = f"重画：{c['重画']}" if c.get("重画") else (f"已画（用 {c['选用']}）" if c.get("选用") else "已画" if drawn else "待画")
        rows.append((cid, kind, " + ".join(c["角色"]), missing, state))
    lines = [f"# 抽卡卡图 · {batch}", "", spec.get("说明", ""), "",
             "画师：只画状态是「待画」「重画」的，按表格顺序一张一张画。每张打开它的提示词文件，读里面 REFERENCE IMAGES 列的本机图片当参考，"
             "用「提示词」整段生成，存到「保存到」的路径。每画一次存成新的一版，旧的不覆盖。"
             f"画完跑 `python3 tools/gacha.py check {batch}`。", "",
             "| 编号 | 卡种 | 角色 | 状态 | 提示词 |", "|---|---|---|---|---|"]
    for cid, kind, chars, missing, state in rows:
        warn = f" ⚠️ 参考图不存在：{', '.join(missing)}" if missing else ""
        lines.append(f"| {cid} | {kind} | {chars} | {state} | [提示词/{cid}.md](提示词/{cid}.md){warn} |")
    (d / "任务.md").write_text("\n".join(lines) + "\n")
    bad = [r for r in rows if r[3]]
    print(f"{len(rows)} 份提示词 → {out.relative_to(ROOT)}，任务单 → {(d / '任务.md').relative_to(ROOT)}")
    for cid, _, _, missing, _ in bad:
        print(f"  ⚠️ {cid} 参考图不存在：{', '.join(missing)}")
    return 1 if bad else 0


def check(batch):
    d, spec = load(batch)
    try:
        from PIL import Image
    except ImportError:
        Image = None
    ok = 0
    for c in spec["卡"]:
        cid = c["编号"]
        vs = sorted((d / "成品").glob(f"{cid}__v*.png"),
                    key=lambda p: int(re.sub(r"\D", "", p.stem.rsplit("__v", 1)[1]) or 0))
        if not vs:
            print(f"  未画  {cid}")
            continue
        p = vs[-1]
        if c.get("选用"):  # loki 选定的版本，比如 "v1"；没写就用最新一版
            pick = d / "成品" / f"{cid}__{c['选用']}.png"
            if not pick.exists():
                print(f"  ✗ 选用的 {pick.relative_to(ROOT)} 不存在")
                continue
            p = pick
        if Image:
            w, h = Image.open(p).size
            want = (1536, 1024) if c.get("横版") else (1024, 1536)
            if (w, h) != want:
                print(f"  ✗ 尺寸 {w}x{h}，应为 {want[0]}x{want[1]}  {p.relative_to(ROOT)}")
                continue
        print(f"  ✓ {p.relative_to(ROOT)}（共 {len(vs)} 版）")
        ok += 1
    print(f"{ok}/{len(spec['卡'])} 张通过")
    return 0 if ok == len(spec["卡"]) else 1


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] not in ("prompts", "check"):
        sys.exit(__doc__)
    sys.exit({"prompts": prompts, "check": check}[sys.argv[1]](sys.argv[2]))

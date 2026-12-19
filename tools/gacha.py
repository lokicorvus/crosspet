#!/usr/bin/env python3
"""抽卡卡图的提示词和检查。

  python3 tools/gacha.py prompts <批次>   按 art/抽卡/<批次>/卡单.json 生成 提示词/ 和 任务.md
                                          （要重画的卡在卡单里加 "重画": "原因"，画完重画的那版后删掉这行；
                                          不用最新一版时加 "选用": "v1"）
  python3 tools/gacha.py pack <弹> [--min-app <版本>]  把这一弹（如 CP-01）各批的成品打成弹包：build/卡册/<弹>/ + 分卷 release/<弹>-<版本>-<n>.zip（每卷约 50MB，
                                          CROSSPET_PACK_PART_MB 可改）+ cards-index.json（下载用的目录）。
                                          索引里这一弹的 minApp 沿用它原来的值，第一次打才取仓库 VERSION；这一弹要更新的程序才能用时，加 --min-app 1.6.0
  python3 tools/gacha.py install <弹> [数据目录]  把打好的弹包装进本机：<数据目录>/cards/<弹>/（下载做好之前试卡册用；
                                          数据目录默认 macOS ~/Library/Application Support/CrossPet、Windows %LOCALAPPDATA%\\CrossPet）
  python3 tools/gacha.py check <批次>     检查 成品/ 里每张卡图：有没有、尺寸是不是 1024x1536（卡单里写了 "横版": true 的是 1536x1024）

提示词由这些拼成：art/规则/卡图-通用.txt（卡单里写了 "通用" 的换成那个文件） + art/规则/卡种-<卡种>.txt（+ 画风反转的 STYLE 行）
+ 每个角色 art/角色/<id>.md 里的角色锁定（去掉立绘画布用的 OVERRIDE 段和 HEIGHT LOCK 行，加上「卡图补充:」那行） + 卡单里的画面 + 参考图（本机绝对路径；卡单里写了「参考」列表的，接在角色参考图后面；写了「角色参考数」的，每人只带前几张角色参考图）。
"""
import json
import re
import sys
from pathlib import Path

import os

ROOT = Path(os.environ.get("CROSSPET_ART_ROOT") or Path(__file__).resolve().parent.parent)   # 环境变量只给测试用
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


RARITY = ["R", "SR", "SSR", "UR", "LR"]   # 从低到高；N 卡另算。LR 是群像（2026-12-11 loki 定）；皮肤大人卡算 UR
PETS = ["claude", "deepseek", "doubao", "gemini", "glm", "gpt", "grok", "kimi", "minimax", "qwen"]


def chosen(d, c):
    """卡单里这张卡用哪版成品：写了「选用」用那版，否则最新一版；没画返回 None。"""
    if c.get("选用"):
        p = d / "成品" / f"{c['编号']}__{c['选用']}.png"
        return p if p.exists() else None
    vs = sorted((d / "成品").glob(f"{c['编号']}__v*.png"),
                key=lambda p: int(re.sub(r"\D", "", p.stem.rsplit("__v", 1)[1]) or 0))
    return vs[-1] if vs else None


def pack(dan, min_app=None):
    """把一弹的成品打成弹包：build/卡册/<弹>/（cards.json + img/ 大图 + thumb/ 小图 + 版本记号），
    再分卷打到 build/卡册/release/，并更新 build/卡册/cards-index.json。
    索引里这一弹的 minApp：--min-app 给了就用它；否则沿用索引里原来的值；第一次打（索引里没有这一弹）取仓库 VERSION 原样（含 -beta.N）。"""
    if min_app is not None and not re.fullmatch(r"\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?", min_app):
        sys.exit(f"--min-app 要写成版本号（如 1.6.0 或 1.6.0-beta.1），收到：{min_app}")
    import hashlib, io, shutil, zipfile
    from PIL import Image
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import packs
    out = ROOT / "build" / "卡册" / dan
    if out.exists():
        shutil.rmtree(out)
    (out / "img").mkdir(parents=True)
    (out / "thumb").mkdir()

    def put(src, thumb=None):
        """大图存成无损 WebP（2026-12-17 loki 定：卡图要无损），小图只给图鉴列表看，照旧压。
        文件名用内容的哈希（无意义编号，翻文件夹看不出是哪张）。"""
        im = Image.open(src).convert("RGB")
        b = io.BytesIO(); im.save(b, "WEBP", lossless=True, quality=100, method=4)   # method 6 一张要 17 秒，只小 4%
        name = hashlib.sha1(b.getvalue()).hexdigest()[:12] + ".webp"
        (out / "img" / name).write_bytes(b.getvalue())
        if thumb:
            t = im.copy(); t.thumbnail(thumb, Image.LANCZOS)
            t.save(out / "thumb" / name, "WEBP", quality=80, method=6)
        return name

    cards, covers, missing = [], {}, []
    for f in sorted((ART / "抽卡").glob(f"{dan}-*/卡单.json")):
        d, spec = f.parent, json.loads(f.read_text())
        if spec.get("通用") == "包面-通用.txt":
            for c in spec["卡"]:
                p = chosen(d, c)
                if p: covers[c["角色"][0]] = "img/" + put(p)
                else: missing.append(c["编号"])
            continue
        if spec.get("通用"):          # 定妆之类不是卡
            continue
        for c in spec["卡"]:
            p = chosen(d, c)
            if not p:
                missing.append(c["编号"]); continue
            rar = c.get("稀有度") or c["卡种"].split("-")[0]
            if rar not in RARITY:
                sys.exit(f"{c['编号']}：不认识的稀有度 {rar}")
            wide = bool(c.get("横版"))
            name = put(p, (512, 342) if wide else (342, 512))
            cards.append({"卡号": c["编号"], "稀有度": rar, "卡种": c["卡种"], "角色": c["角色"],
                          "横版": wide, "图": "img/" + name, "小图": "thumb/" + name})
    # 编号：按稀有度、再按 pet 顺序排；LR（群像）排在总数之后（如 141/139）
    def key(c):
        base = c["角色"][0].split("-")[0]
        return (RARITY.index(c["稀有度"]), PETS.index(base) if base in PETS else 99, c["卡号"])
    cards.sort(key=key)
    total = sum(1 for c in cards if c["稀有度"] in RARITY[:4])
    for i, c in enumerate(cards, 1):
        c["编号"] = f"{i:03d}"
    ncards = []
    nf = ART / "抽卡" / f"{dan}-N卡" / "N卡单.json"
    if nf.exists():
        for i, c in enumerate(json.loads(nf.read_text())["卡"], 1):
            n = {"编号": f"N{i:03d}", "卡号": c["编号"], "角色": c["角色"], "立绘": c["立绘"]}
            info = ROOT / "characters" / c["角色"] / "character.json"
            if info.is_file() and "skinOf" in json.loads(info.read_text(encoding="utf-8")):
                # 皮肤本体是下载的，没下载的人也要看到这张 N 卡：立绘原样（不转格式）放进弹包
                raw = (ROOT / c["立绘"]).read_bytes()
                rel = "img/" + hashlib.sha1(raw).hexdigest()[:12] + Path(c["立绘"]).suffix
                (out / rel).write_bytes(raw)
                n["图"] = rel
            ncards.append(n)
    nbg = ART / "抽卡" / "N卡背景" / "成品" / "N卡背景__v1.png"   # loki 定的 v1
    data = {"弹": dan, "总数": total, "卡": cards, "N卡": ncards,
            "N卡背景": "img/" + put(nbg) if nbg.exists() else None, "卡包": covers}
    bg = ART / "抽卡" / f"{dan}-背景" / "成品" / "背景.png"   # 这一弹自己的卡册背景；没有就用程序自带的
    if bg.exists():
        data["背景"] = "img/" + put(bg)
    (out / "cards.json").write_text(json.dumps(data, ensure_ascii=False, indent=1))
    version = packs.version_of(out)
    (out / packs.STAMP).write_text(json.dumps({"id": dan, "version": version}), encoding="utf-8")
    # 分卷：按 files_of 的顺序装，一卷超过上限就开下一卷；单个文件比一卷还大就自己一卷
    limit = float(os.environ.get("CROSSPET_PACK_PART_MB") or 50) * 1024 * 1024
    groups, cur, used = [], [], 0
    for rel, f in packs.files_of(out):
        size = f.stat().st_size
        if cur and used + size > limit:
            groups.append(cur); cur, used = [], 0
        cur.append((rel, f)); used += size
    if cur:
        groups.append(cur)
    release = out.parent / "release"
    release.mkdir(exist_ok=True)
    for old in release.iterdir():
        if re.fullmatch(re.escape(dan) + r"-[0-9a-f]{8}-\d+\.zip", old.name):
            old.unlink()
    parts = []
    for n, group in enumerate(groups, 1):
        z = release / f"{dan}-{version}-{n}.zip"
        with zipfile.ZipFile(z, "w", zipfile.ZIP_STORED) as zf:   # WebP 已经压过，zip 不再压；时间、权限写死，同样的输入打出同样的文件
            for rel, f in group:
                item = zipfile.ZipInfo(f"{dan}/{rel}", (2020, 1, 1, 0, 0, 0))
                item.create_system = 3
                item.external_attr = 0o644 << 16
                zf.writestr(item, f.read_bytes())
        parts.append({"file": z.name, "size": z.stat().st_size, "sha256": hashlib.sha256(z.read_bytes()).hexdigest()})
    num = re.search(r"(\d+)$", dan)
    idx_f = out.parent / "cards-index.json"
    idx = json.loads(idx_f.read_text(encoding="utf-8")) if idx_f.exists() else {"v": 1, "tag": "packs", "sets": []}
    old = next((x["minApp"] for x in idx["sets"] if x["id"] == dan and x.get("minApp")), None)
    # CROSSPET_VERSION 只给测试用，假装仓库 VERSION 是这个值
    repo_version = os.environ.get("CROSSPET_VERSION") or (Path(__file__).resolve().parent.parent / "VERSION").read_text().strip()
    entry = {"id": dan, "name": f"第 {int(num.group(1))} 弹" if num else dan, "version": version,
             "minApp": min_app or old or repo_version, "size": sum(p["size"] for p in parts),
             "cards": len(cards), "parts": parts}
    idx["sets"] = sorted([x for x in idx["sets"] if x["id"] != dan] + [entry], key=lambda x: x["id"])
    idx_f.write_text(json.dumps(idx, ensure_ascii=False, indent=1), encoding="utf-8")
    by = {r: sum(1 for c in cards if c["稀有度"] == r) for r in RARITY}
    print(f"{dan}：{len(cards)} 张卡 {by}，N 卡 {len(ncards)}，包面 {len(covers)}，"
          f"版本 {version}，{len(parts)} 卷共 {entry['size'] / 1e6:.1f}MB → {release.relative_to(ROOT)}")
    for m in missing:
        print(f"  ⚠️ 没有成品，没打进去：{m}")
    return 1 if missing else 0


def install(dan, dest=None):
    """把 build/卡册/<弹>/ 装进本机数据目录的 cards/<弹>/（先删旧的），和下载装好的位置一样。"""
    import shutil
    src = ROOT / "build" / "卡册" / dan
    if not (src / "cards.json").exists():
        print(f"{dan} 还没打包：先跑 python3 tools/gacha.py pack {dan}")
        return 1
    if dest:
        data = Path(dest)
    elif sys.platform == "win32":
        data = Path(os.environ["LOCALAPPDATA"]) / "CrossPet"
    else:
        data = Path.home() / "Library" / "Application Support" / "CrossPet"
    out = data / "cards" / dan
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(src, out)
    print(f"{dan} 装好了：{out}")
    return 0


if __name__ == "__main__":
    cmds = {"prompts": prompts, "check": check, "pack": pack, "install": install}
    if len(sys.argv) == 5 and sys.argv[1] == "pack" and sys.argv[3] == "--min-app":
        sys.exit(pack(sys.argv[2], min_app=sys.argv[4]))
    if len(sys.argv) not in (3, 4) or sys.argv[1] not in cmds or (len(sys.argv) == 4 and sys.argv[1] != "install"):
        sys.exit(__doc__)
    sys.exit(cmds[sys.argv[1]](*sys.argv[2:]))

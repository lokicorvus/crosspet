#!/usr/bin/env python3
"""皮肤包：安装包不带皮肤，每套皮肤单独打一个 zip，用户在「角色」页里点了才下载。

  python3 tools/packs.py build                        打全部皮肤包到 build/packs/，生成随程序走的皮肤目录 build/packs/web-skins/
  python3 tools/packs.py stage <目录> [--with-skins]  先 build，再把角色和皮肤目录放进安装包目录（打包脚本用）；
                                                      --with-skins 连皮肤一起放，只给本机编译用
  python3 tools/packs.py check                        看这一版要的皮肤包是不是都已经传到 GitHub 的 packs 发布页（发版前必须通过）

图片逐字节照抄，不重新压缩（loki 2026-12-17 定）。只用标准库：打 Windows Setup 时用随包的 Python 跑。
设计：docs/superpowers/specs/2026-12-17-皮肤按需下载-design.md
"""
import hashlib
import json
import shutil
import sys
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REPO = "lokicorvus/crosspet"
TAG = "packs"
STAMP = ".crosspet-pack.json"
PREVIEWS = ("portrait.webp", "portrait-card.webp")


def files_of(folder):
    """参与版本计算、会打进包里的文件：[(相对路径, 文件)]，按路径的 UTF-8 字节排序。
    规则和 PackStore.swift、PackStore.cs 一致"""
    out = []
    for f in folder.rglob("*"):
        rel = f.relative_to(folder)
        if not f.is_file() or rel.parts[0] == "raw" or f.name in ("Thumbs.db", "desktop.ini") or any(p.startswith(".") for p in rel.parts):
            continue
        out.append((rel.as_posix(), f))
    return sorted(out, key=lambda x: x[0].encode())


def version_of(folder):
    text = "".join(f"{rel}\n{hashlib.sha256(f.read_bytes()).hexdigest()}\n" for rel, f in files_of(folder))
    return hashlib.sha256(text.encode()).hexdigest()[:8]


def skins(characters):
    out = []
    for d in sorted(characters.iterdir()):
        if (d / "character.json").is_file():
            info = json.loads((d / "character.json").read_text(encoding="utf-8"))
            if "skinOf" in info:
                out.append((d.name, info))
    return out


def build(characters, out):
    out.mkdir(parents=True, exist_ok=True)
    web = out / "web-skins"
    shutil.rmtree(web, ignore_errors=True)
    web.mkdir()
    entries = []
    for sid, info in skins(characters):
        folder = characters / sid
        # 仓库里是 LF。.gitattributes 加上之前的 Windows 克隆可能还是 CRLF，算出来的版本和传上去的包对不上，用户下载全是 404
        if b"\r\n" in (folder / "character.json").read_bytes():
            sys.exit(f"{sid}/character.json 的换行被改成了 CRLF。先确认 characters/ 里没有要留的改动，再删掉 characters/，运行 git checkout -- characters 重新检出")
        version = version_of(folder)
        z = out / f"{sid}-{version}.zip"
        # 时间、权限都写死：同样的图在哪台机器上打出来都是同一个文件，校验值才对得上
        with zipfile.ZipFile(z, "w", zipfile.ZIP_STORED) as zf:
            for rel, f in files_of(folder):
                item = zipfile.ZipInfo(f"{sid}/{rel}", (1980, 1, 1, 0, 0, 0))
                item.create_system = 3
                item.external_attr = 0o644 << 16
                zf.writestr(item, f.read_bytes())
        with zipfile.ZipFile(z) as zf:
            for rel, f in files_of(folder):
                if zf.read(f"{sid}/{rel}") != f.read_bytes():
                    sys.exit(f"{z.name} 里的 {rel} 和仓库里的不一样")
        data = z.read_bytes()
        entries.append({"id": sid, "skinOf": info["skinOf"], "skinName": info.get("skinName", sid), "version": version,
                        "file": z.name, "size": len(data), "sha256": hashlib.sha256(data).hexdigest()})
        (web / sid).mkdir()
        for name in PREVIEWS:
            if (folder / name).is_file():
                shutil.copyfile(folder / name, web / sid / name)
    catalog = {"tag": TAG, "skins": entries}
    (web / "catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, indent=1), encoding="utf-8")
    return catalog


def stage(characters, out, app, with_skins):
    catalog = json.loads((out / "web-skins" / "catalog.json").read_text(encoding="utf-8"))
    versions = {s["id"]: s["version"] for s in catalog["skins"]}
    chars, web = app / "characters", app / "web" / "skins"
    for d in (chars, web):
        shutil.rmtree(d, ignore_errors=True)
    web.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(out / "web-skins", web)
    chars.mkdir(parents=True)
    for src in sorted(characters.iterdir()):
        if src.name.startswith("."):
            continue
        if src.is_file():
            shutil.copyfile(src, chars / src.name)
            continue
        if src.name in versions and not with_skins:
            continue
        for rel, f in files_of(src):
            dst = chars / src.name / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(f, dst)
        if src.name in versions:   # 有记号、版本和目录一致，启动时才会同步到数据目录
            (chars / src.name / STAMP).write_text(json.dumps({"id": src.name, "version": versions[src.name]}), encoding="utf-8")


def compare(catalog, assets):
    """目录里的皮肤包和发布页上的附件对一遍，返回有问题的"""
    have = {a["name"]: a for a in assets if a.get("state", "uploaded") == "uploaded"}
    bad = []
    for s in catalog["skins"]:
        a = have.get(s["file"])
        if not a:
            bad.append(f"{s['file']}：还没上传")
        elif a["size"] != s["size"] or a.get("digest") != "sha256:" + s["sha256"]:
            bad.append(f"{s['file']}：发布页上的内容对不上（大小 {a['size']}，校验值 {a.get('digest')}）")
    return bad


def published():
    def get(url):
        req = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json", "User-Agent": "packs.py"})
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read())
    try:
        rid = get(f"https://api.github.com/repos/{REPO}/releases/tags/{TAG}")["id"]
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return []
        raise
    assets, page = [], 1
    while True:
        got = get(f"https://api.github.com/repos/{REPO}/releases/{rid}/assets?per_page=100&page={page}")
        assets += got
        if len(got) < 100:
            return assets
        page += 1


def main(argv):
    characters, out = ROOT / "characters", ROOT / "build" / "packs"
    if not argv or argv[0] not in ("build", "stage", "check") or (argv[0] == "stage" and len(argv) < 2):
        print(__doc__)
        return 2
    catalog = build(characters, out)
    print(f"皮肤包 {len(catalog['skins'])} 个，共 {sum(s['size'] for s in catalog['skins']) / 1e6:.1f} MB")
    if argv[0] == "stage":
        stage(characters, out, Path(argv[1]), "--with-skins" in argv[2:])
    if argv[0] == "check":
        bad = compare(catalog, published())
        for b in bad:
            print("✗ " + b)
        if bad:
            files = " ".join(f"build/packs/{b.split('：')[0]}" for b in bad if b.endswith("还没上传"))
            if files:
                print(f"\n上传（先问 loki）：\ngh release upload {TAG} {files}")
            return 1
        print("✓ 都在 packs 发布页上，可以发版")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

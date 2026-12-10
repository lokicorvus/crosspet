#!/usr/bin/env python3
"""生成繁体转换表 app/web/zh-hant.js（网页和三个外壳共用）。

    python3 tools/make_zh_hant.py <OpenCC 的 data/dictionary 文件夹>

平时不用跑：新角色、新台词不用重新生成，显示时按表转。只有改了 tools/zh-hant-words.txt（台湾用词）才要跑。
词典来自 OpenCC（https://github.com/BYVoid/OpenCC，Apache-2.0）。没给文件夹时在已有的表上只更新台湾用词。
表的格式：第一行 JS 赋值，第二行一整行 JSON（外壳只读第二行）：c = 简繁简繁……逐字对照，p = 词 → 词。用的时候从左往右，先找最长的词，找不到再逐字换。
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "app/web/zh-hant.js"
WORDS = ROOT / "tools/zh-hant-words.txt"
HEAD = "globalThis.ZH_HANT ="


def load(path):
    rows = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#"):
            k, v = line.split("\t", 1)
            rows[k] = v.split(" ")[0]
    return rows


def main():
    words = {}
    for line in WORDS.read_text(encoding="utf-8").splitlines():
        if line.strip() and not line.startswith("#"):
            k, v = line.split("\t")
            words[k] = v
    if len(sys.argv) > 1:
        src = Path(sys.argv[1])
        tw = load(src / "TWVariants.txt")
        tw_fix = lambda s: "".join(tw.get(c, c) for c in s)
        chars = {k: tw_fix(v) for k, v in load(src / "STCharacters.txt").items() if len(k) == 1 and ord(k) < 0x10000 and ord(tw_fix(v)[0]) < 0x10000}
        # 本来就是繁体字的也按台湾写法（裏 → 裡）
        for k, v in tw.items():
            chars.setdefault(k, v)
        each = lambda s: "".join(chars.get(c, c) for c in s)
        base = {}
        for k, v in load(src / "STPhrases.txt").items():
            v = tw_fix(v)
            if len(k) <= 8 and v != each(k):
                base[k] = v
    else:
        old = json.loads(OUT.read_text(encoding="utf-8").splitlines()[1])
        chars = dict(zip(old["c"][::2], old["c"][1::2]))
        base = old["p"]
    chars.update({k: v for k, v in words.items() if len(k) == 1})
    words = {k: v for k, v in words.items() if len(k) > 1}
    chars = {k: v for k, v in chars.items() if k != v}
    data = {"c": "".join(k + v for k, v in sorted(chars.items())), "p": dict(sorted({**base, **words}.items()))}
    OUT.write_text(HEAD + "\n" + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{OUT.relative_to(ROOT)}：{len(chars)} 字，{len(data['p'])} 词，{OUT.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()

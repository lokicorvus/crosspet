"""显示语言。代码里只写简体，繁体在显示时按 web/zh-hant.js 转（规则和 app/web/lang.js 一致：从左往右，先找最长的词，再逐字）。

网页里的字由 lang.js 管，这里只管菜单、弹窗、窗口标题。
"""

from __future__ import annotations

import json
import locale
import os
import re
from pathlib import Path

_TABLE: tuple[dict[str, str], dict[str, str], int] | None = None
_choice = "auto"
_file: Path | None = None


def setup(web_dir: Path, choice: str | None) -> None:
    global _file, _choice, _TABLE
    new_file = Path(web_dir) / "zh-hant.js"
    if new_file != _file:
        _TABLE = None
        _DICTS.clear()
    _file = new_file
    _choice = choice if choice in ("zh-Hans", "zh-Hant", "en", "ja") else "auto"


def choice() -> str:
    return _choice


def current() -> str:
    if _choice != "auto":
        return _choice
    sys_lang = ""
    for k in ("LANGUAGE", "LC_ALL", "LC_MESSAGES", "LANG"):
        sys_lang = os.environ.get(k, "").split(":")[0]
        if sys_lang:
            break
    return for_system(sys_lang or locale.getlocale()[0] or "")


def for_system(tag: str) -> str:
    """跟随系统：中文用对应的简体 / 繁体（粤语没写简体的算繁体），日文用日文，别的语言都用英文，读不到就用简体。三个外壳同一套规则。"""
    s = re.split(r"[.@]", tag.lower().replace("_", "-"))[0]  # zh_CN.UTF-8 → zh-cn
    if s in ("", "c", "posix") or s.startswith("yue-hans"):  # C / POSIX = 没设语言
        return "zh-Hans"
    if s.startswith(("zh-hant", "zh-tw", "zh-hk", "zh-mo", "yue")):
        return "zh-Hant"
    if s == "ja" or s.startswith("ja-"):
        return "ja"
    return "zh-Hans" if s == "zh" or s.startswith("zh-") else "en"


def _table() -> tuple[dict[str, str], dict[str, str], int]:
    global _TABLE
    if _TABLE is None:
        try:
            data = json.loads(_file.read_text(encoding="utf-8").splitlines()[1])  # 第一行是 JS 赋值，第二行是 JSON
            c = data["c"]
            _TABLE = (dict(zip(c[::2], c[1::2])), data["p"], max(map(len, data["p"])))
        except Exception:
            _TABLE = ({}, {}, 1)
    return _TABLE


def convert(s: str) -> str:
    chars, words, longest = _table()
    out, i = [], 0
    while i < len(s):
        for n in range(min(longest, len(s) - i), 1, -1):
            hit = words.get(s[i : i + n])
            if hit is not None:
                out.append(hit)
                i += n
                break
        else:
            out.append(chars.get(s[i], s[i]))
            i += 1
    return "".join(out)


_DICTS: dict[str, tuple[dict[str, str], list[tuple[re.Pattern, list[str], str]]]] = {}
# 日文盖在英文上面，日文还没翻的先显示英文
_FILES = {"en": ("en.js",), "ja": ("en.js", "ja.js")}
_SLOT = re.compile(r"\{(\d)(#?)\}")


def _dict(lang: str):
    if lang not in _DICTS:
        exact, forms, table = {}, [], {}
        for name in _FILES[lang]:
            try:
                table.update(json.loads((_file.parent / name).read_text(encoding="utf-8").split("\n", 1)[1]))  # 第一行是 JS 赋值，后面是 JSON
            except Exception:
                pass
        for k in sorted(table, key=lambda x: (-len(_SLOT.sub("", x)), x)):
            slots = list(_SLOT.finditer(k))
            if not slots:
                exact[k] = table[k]
                continue
            pattern, at = "", 0
            for m in slots:
                pattern += re.escape(k[at : m.start()]) + ("([0-9.,:/]+)" if m[2] else "(.+?)")
                at = m.end()
            forms.append((re.compile(pattern + re.escape(k[at:]), re.S), [m[1] for m in slots], table[k]))
        _DICTS[lang] = (exact, forms)
    return _DICTS[lang]


def english(s: str) -> str:
    """英文：web/en.js，规则和 lang.js 的 english() 一致；查不到的照旧显示简体"""
    return _lookup(s, "en", "; ")


def japanese(s: str) -> str:
    """日文：web/ja.js，规则同上；日文没有的用英文"""
    return _lookup(s, "ja", "；")


def _lookup(s: str, lang: str, semi: str) -> str:
    if not re.search("[㐀-鿿]", s):
        return s
    exact, forms = _dict(lang)
    core = s.strip()
    if core in exact:
        return exact[core]
    for pattern, idx, out in forms:
        m = pattern.fullmatch(core)
        if m:
            for i, n in enumerate(idx):
                out = out.replace("{%s}" % n, _lookup(m[i + 1].strip(), lang, semi))
            return out
    for sep, join in (("\n", "\n"), ("；", semi), (" · ", " · ")):
        if sep in s:
            cut = s.split(sep)
            done = [_lookup(x, lang, semi) for x in cut]
            if done != cut:
                return join.join(done)
    return s


def t(s: str) -> str:
    if not s:
        return s
    lang = current()
    return convert(s) if lang == "zh-Hant" else english(s) if lang == "en" else japanese(s) if lang == "ja" else s


def menu(m):
    """整个菜单（连子菜单）换成现在的语言"""
    if not hasattr(m, "get_children"):
        return m
    for item in m.get_children():
        label = item.get_label()
        if label:
            item.set_label(t(label))
        sub = item.get_submenu()
        if sub is not None:
            menu(sub)
    return m

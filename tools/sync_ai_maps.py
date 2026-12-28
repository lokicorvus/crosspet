#!/usr/bin/env python3
"""把 integrations/model-map.json（模型 → 角色）和 pose-map.json（工具 → 动作）写进各处代码。

    python3 tools/sync_ai_maps.py           改了表以后跑
    python3 tools/sync_ai_maps.py --check   只看有没有对不上（测试用）

钩子、Cursor 桥、Claude Code mod、DeepSeek 插件各自单独复制到用户电脑上，互相 import 不了，也不能指望旁边一定有张新表：
表没跟着更新时，旧表会盖过新规则。所以写进代码，表只在仓库里有一份。
一份对照表的想法和初版来自 @Julian-Yu（#108）。
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HOOK = "integrations/crosspet-hook.py"
CURSOR = "integrations/cursor/crosspet-cursor-bridge.py"
MOD = "integrations/claude-code/mod/hooks/register.ts"
HARNESS = "integrations/deepseek/dsh-plugin-crosspet/lib/index.js"
BACKFILL = "app/web/notebook-backfill.js"
KINDS = ("contains", "prefix", "suffix", "equals", "regex", "input")


def load(name):
    return json.loads((ROOT / "integrations" / name).read_text(encoding="utf-8"))["rules"]


def rules_for(rules, place):
    """某一处用的规则：并进 also、去掉不归它的、first 提前"""
    out = []
    for rule in rules:
        if "only" in rule and place not in rule["only"]:
            continue
        extra = rule.get("also", {}).get(place, {})
        one = {k: rule.get(k, []) + extra.get(k, []) for k in KINDS}
        one["to"] = rule.get("character") or rule["pose"]
        out.insert(0, one) if place in rule.get("first", []) else out.append(one)
    return out


def python_test(rule, v):
    tup = lambda words: "(" + ", ".join(json.dumps(w) for w in words) + ("," if len(words) == 1 else "") + ")"
    parts = []
    if rule["contains"]:
        parts.append(f"any(k in {v} for k in {tup(rule['contains'])})")
    if rule["prefix"]:
        parts.append(f"{v}.startswith({tup(rule['prefix'])})")
    if rule["suffix"]:
        parts.append(f"{v}.endswith({tup(rule['suffix'])})")
    if rule["equals"]:
        parts.append(f"{v} in {tup(rule['equals'])}")
    if rule["input"]:
        parts.append(f"any(k in tool_input for k in {tup(rule['input'])})")
    parts += [f're.search(r"{r}", {v})' for r in rule["regex"]]
    return " or ".join(parts)


def js_test(rule, v, has_input):
    arr = lambda words: "[" + ", ".join("'" + w + "'" for w in words) + "]"
    parts = []
    if rule["contains"]:
        parts.append(f"{arr(rule['contains'])}.some(k => {v}.includes(k))")
    if rule["prefix"]:
        parts.append(f"{arr(rule['prefix'])}.some(k => {v}.startsWith(k))")
    if rule["suffix"]:
        parts.append(f"{arr(rule['suffix'])}.some(k => {v}.endsWith(k))")
    if rule["equals"]:
        parts.append(f"{arr(rule['equals'])}.includes({v})")
    parts += [f"/{r}/.test({v})" for r in rule["regex"]]
    if rule["input"] and has_input:
        parts.append(f"{arr(rule['input'])}.some(k => input.includes(k))")
    return " || ".join(parts)


def python_function(head, rules, v, end):
    lines = [f"def {head}:"]
    for r in rules:
        lines += [f"    if {python_test(r, v)}:", f"        return \"{r['to']}\""]
    return lines + [f"    return {end}"]


def js_function(head, rules, v, end, has_input=False):
    return [f"function {head} {{"] + [f"  if ({js_test(r, v, has_input)}) return '{r['to']}'" for r in rules] + [f"  return {end}", "}"]


def blocks():
    """(文件, 块名, 缩进, 代码行)"""
    m, p = load("model-map.json"), load("pose-map.json")
    yield HOOK, "model", "", python_function("model_rules(m)", rules_for(m, "hook"), "m", "None")
    yield HOOK, "pose", "", python_function("pose_for_tool(t: str) -> str", rules_for(p, "hook"), "t", '"running"')
    yield CURSOR, "model", "", python_function("model_rules(m)", rules_for(m, "cursor"), "m", "None")
    yield MOD, "model", "", js_function("modelRules(m: string): string | undefined", rules_for(m, "mod"), "m", "undefined")
    yield MOD, "pose", "", js_function("poseRules(t: string): string", rules_for(p, "mod"), "t", "'running'")
    yield HARNESS, "model", "", js_function("modelRules(m)", rules_for(m, "harness"), "m", "null")
    yield HARNESS, "pose", "", js_function("poseRules(t, input)", rules_for(p, "harness"), "t", "'running'", True)
    yield BACKFILL, "model", "  ", js_function("modelRules(m)", rules_for(m, "backfill"), "m", "null")


def sync(check=False):
    texts = {}
    for path, name, indent, lines in blocks():
        text = texts.get(path) or (ROOT / path).read_bytes().decode("utf-8")
        mark = "#" if path.endswith(".py") else "//"
        pattern = re.compile(rf"({indent}{mark} >>> {name}-map\.json[^\n]*\n).*?({indent}{mark} <<< {name}-map\.json)", re.S)
        body = "\n".join(indent + line for line in lines) + "\n"
        text, n = pattern.subn(lambda hit: hit.group(1) + body + hit.group(2), text)
        if n != 1:
            raise SystemExit(f"{path} 里找不到 {name}-map.json 的位置标记（要正好一处，现在 {n} 处）")
        texts[path] = text
    changed = [p for p, t in texts.items() if t.encode("utf-8") != (ROOT / p).read_bytes()]
    if not check:
        for p in changed:
            (ROOT / p).write_bytes(texts[p].encode("utf-8"))
    return changed


if __name__ == "__main__":
    checking = "--check" in sys.argv
    diff = sync(checking)
    print("\n".join(("对不上：" if checking else "已更新：") + p for p in diff) or "都是最新的")
    if checking and diff:
        raise SystemExit("跑一下 python3 tools/sync_ai_maps.py")
    if HARNESS in diff:
        print("DeepSeek 插件变了：升一下 lib/index.js 的 PLUGIN_VERSION 和 package.json 的版本，用户才会收到更新提醒")

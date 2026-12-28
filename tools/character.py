#!/usr/bin/env python3
"""新角色、新皮肤制作：查做到哪一步了、生成交接说明。流程见 docs/制作流程.md。

    python3 tools/character.py check <id>        每一步齐不齐，缺什么（缺了退出码是 1）
    python3 tools/character.py check --all       所有上线的角色和皮肤
    python3 tools/character.py poses [皮肤]      一套要画的姿态（给 art.py new 用）；写了皮肤就加上原角色的专属姿态
    python3 tools/character.py brief <id>        生成给 Gemini 的说明 → docs/prompts/台词/

皮肤分两种：写进 docs/prompts/台词/口吻表.md「性格不一样的皮肤」的是性格皮肤，要写全套文字；没写的是换装，写常用台词和几句对话。
    python3 tools/character.py pack <批次>       把出好题的批次打成给 API 画师的交接包 → output/画师交接/<批次>/

交接说明都从模板和当前规则现拼，不从上一个角色的成品改。台词内容够不够、超没超字数由 tests/ 查，这里只查有没有。
"""
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TALK = ROOT / "docs" / "prompts" / "台词"
POSES = ROOT / "art" / "姿态"
# 几处认模型的代码，新角色都要认得
MODEL_FILES = ["integrations/crosspet-hook.py", "integrations/cursor/crosspet-cursor-bridge.py",
               "integrations/claude-code/mod/hooks/register.ts",
               "integrations/deepseek/dsh-plugin-crosspet/lib/index.js", "app/web/notebook-backfill.js"]


def read(path):
    p = ROOT / path
    return p.read_text(encoding="utf-8") if p.exists() else ""


def config(cid):
    t = read(f"characters/{cid}/character.json")
    return json.loads(t) if t else None


def bases():
    ids = sorted(p.parent.name for p in (ROOT / "characters").glob("*/character.json"))
    return [i for i in ids if not config(i).get("egg") and not config(i).get("skinOf")]


def skins():
    return sorted(p.parent.name for p in (ROOT / "characters").glob("*/character.json") if config(p.parent.name).get("skinOf"))


def base_of(cid):
    """皮肤 → 原角色 id，角色 → None。还没有 character.json 的看 art/角色/<id>.md 的「基于」"""
    c = config(cid)
    if cid.startswith("egg-") or (c and c.get("egg")):
        sys.exit(f"{cid} 是彩蛋，这里只管角色和皮肤")
    if c:
        return c.get("skinOf")
    m = re.search(r"^基于: *(\S+)", read(f"art/角色/{cid}.md"), re.M)
    return m.group(1) if m else None


def has_personality(skin):
    return skin in [r[0] for r in voices()[1]]


def sprites(cid):
    return {p.stem for p in (ROOT / "characters" / cid).glob("*.webp")}


def skin_poses(base):
    """皮肤要画的：一套里除了头像（换角色窗口用原角色的），加上原角色的专属姿态。
    穿上皮肤是整套换图，没画的不会退回原角色的图。除了待机，「键-2」是同一姿态的第二张，不要求"""
    own = {p for p in sprites(base) if not re.search(r"-\d+$", p)} - {"idle", "mini", "portrait-card", "friend_up"}
    return sorted((set(required_poses()) | own) - {"avatar"})


def required_poses():
    """art/姿态/*.md 里除了「范围: 可选」和迷你小帮手（单独一批）的"""
    out = []
    for p in sorted(POSES.glob("*.md")):
        if not p.stem.startswith("mini") and not re.search(r"^范围: *可选", p.read_text(encoding="utf-8"), re.M):
            out.append(p.stem)
    return out


# ---------------- 给 Gemini 的说明 ----------------

def voices():
    """口吻表.md → ([(id, 字母, 名字, 口吻)], [(皮肤id, 是谁, 口吻)])"""
    chars, _, skins = (TALK / "口吻表.md").read_text(encoding="utf-8").partition("## 性格不一样的皮肤")

    def rows(t, n):
        got = [[c.strip() for c in line.strip().strip("|").split("|")] for line in t.splitlines() if line.startswith("|")]
        return [r for r in got[2:] if len(r) == n]
    return rows(chars, 4), rows(skins, 3)


def profile(cid):
    """设定/<id>.md → (小节, 问题)"""
    p = TALK / "设定" / f"{cid}.md"
    if not p.exists():
        return {}, [f"没有 docs/prompts/台词/设定/{cid}.md（复制 模板/设定.md 来填）"]
    t = p.read_text(encoding="utf-8")
    sec = {k: v.strip("\n") for k, v in re.findall(r"^## (.+?)\n(.*?)(?=^## |\Z)", t, re.M | re.S)}
    bad = [f"设定缺「{k}」" for k in ("一句话", "设定", "动作", "新闻", "不要写") if not sec.get(k, "").strip()]
    body = "\n".join(sec.values())
    bad += [f"设定里还没填：{x}" for x in re.findall(r"<[^<>\n]+>", body)]
    if "待确认" in body:
        bad.append("设定里有「待确认」")
    return sec, bad


def table(head, rows):
    return "\n".join(["| " + " | ".join(head) + " |", "|" + "---|" * len(head)] + ["| " + " | ".join(r) + " |" for r in rows])


def voice_problems(cid, chars):
    letters = [r[1] for r in chars]
    bad = []
    if cid not in [r[0] for r in chars]:
        bad.append("docs/prompts/台词/口吻表.md 里没有她")
    if len(set(letters)) != len(letters):
        bad.append("docs/prompts/台词/口吻表.md 的字母有重复")
    return bad


def make_briefs(cid):
    """→ ({文件名: 内容}, 问题)"""
    chars, all_skins = voices()
    base = base_of(cid)
    sec, bad = profile(cid)
    bad += voice_problems(base or cid, chars)
    title = read(f"art/角色/{cid}.md").split("\n")[0].lstrip("# ").strip()
    if base and not title:
        bad.append(f"没有 art/角色/{cid}.md")
    if bad:
        return {}, bad
    by_id = {r[0]: r for r in chars}
    me = by_id[base or cid]                 # 皮肤说话用原角色的字母
    letter, name = me[1], title if base else me[2]
    file = re.sub(r"\s*[·/]\s*", "-", name)
    common = {"id": cid, "名字": name, "一句话": sec["一句话"].strip(), "设定": sec["设定"].strip(), "不要写": sec["不要写"]}
    if base and not has_personality(cid):
        when = dict(re.findall(r"^\| (\w+) \| (.+?) \|$", (TALK / "模板" / "台词.md").read_text(encoding="utf-8"), re.M))
        old = config(base)["lines"]
        rows = [[k, when.get(k, "闲着时的专属小动作"), " / ".join(old.get(k, [])[:2])] for k in outfit_lines(base)]
        return {f"{file}-给Gemini.md": fill("换装", {**common, "原名": me[2], "原口吻": me[3],
                                                   "台词表": table(["键", "什么时候说", "平时怎么说"], rows)}, True)}, []

    others = [r for r in chars if r[0] != me[0]]
    skin_rows = [] if base else all_skins
    owner = {r[0]: by_id[config(r[0])["skinOf"]] for r in skin_rows}
    news = sec["新闻"].strip()
    both = [r[0] for r in others] + [r[0] for r in skin_rows]

    def pair_json(items):   # [(键, 对方字母)]
        return ",\n".join(f'    "{k}": [["{letter}:…|{x}:…", "…"], ["…"], ["…"]]' for k, x in items)
    common.update({
        "什么": f"套 {me[2]} 的新皮肤，穿上后性格和说话方式都会变" if base else "个新角色",
        "每档几段": "每档 2 段。" if base else "每档 6 段，其中至少 1 段是 3 句来回的。",
        "动作": sec["动作"].strip(),
        "新闻": "- **最近的新闻**：不用写新闻梗。" if news == "无" else "- **最近的新闻**：\n\n" + news,
        "其他角色名": "、".join(r[2] for r in others),
        "皮肤id列表": "、".join(r[0] for r in skin_rows),
        "皮肤字母": "，".join(f"{r[0]} 是 {owner[r[0]][1]}" for r in skin_rows),
        "对话JSON": pair_json([(r[0], r[1]) for r in others]),
        "皮肤JSON": pair_json([(r[0], owner[r[0]][1]) for r in skin_rows]),
        "方向数": str(2 * len(both)), "角色数": str(len(others)), "皮肤数": str(len(skin_rows)),
        "留言JSON": ",\n".join(f'    "{a}": {{ "2": ["…/…>…", "…"], "3": ["w:…/o:…/w:…", "…"] }}'
                              for o in both for a in (f"{cid}>{o}", f"{o}>{cid}")),
        "皮肤口吻表": table(["皮肤", "是谁", "口吻"], skin_rows), "专属台词": "",
    })
    if base:   # 原角色有、台词表里没列的键（专属动作、额度重置……）：附上原版的话当参考
        known = set(re.findall(r"[a-z]\w+", "\n".join(x for x in (TALK / "模板" / "台词.md").read_text(encoding="utf-8").splitlines()
                                                       if x.startswith("| "))))
        extra = {k: v for k, v in config(base)["lines"].items() if k not in known}
        if extra:
            common["专属台词"] = "### 三、原版的专属台词\n\n也放进 `lines`，每个键 2 句，换成这身的口吻；花括号里的照抄。\n\n" + table(
                ["键", "原版怎么说"], [[k, " / ".join(v[:2])] for k, v in extra.items()])
    who = "见上"
    talk = [[r[1], f"{me[2]}（这里是 {name}）" if base and r is me else r[2], who if r is me else r[3]] for r in chars]
    return {
        f"{file}-给Gemini.md": fill("台词", {**common, "口吻表": table(["字母", "角色", "口吻"], talk)}, base),
        f"{file}-小本子-给Gemini.md": fill("小本子", {**common, "口吻表": table(["代号", "角色", "口吻"], [[r[0], r[2], r[3]] for r in others])}, base),
    }, []


def fill(tpl, values, is_skin):
    """模板里 <!--角色-->…<!--/角色--> 只给角色，<!--皮肤--> 同理"""
    t = (TALK / "模板" / f"{tpl}.md").read_text(encoding="utf-8")
    drop, keep = ("角色", "皮肤") if is_skin else ("皮肤", "角色")
    t = re.sub(rf"^<!--{drop}-->\n.*?^<!--/{drop}-->\n", "", t, flags=re.M | re.S)
    t = re.sub(rf"^<!--/?{keep}-->\n", "", t, flags=re.M)
    return re.sub(r"\n{3,}", "\n\n", re.sub(r"\{\{(.+?)\}\}", lambda m: values[m.group(1)], t))


def cmd_brief(cid):
    out, bad = make_briefs(cid)
    if bad:
        sys.exit("还不能生成：\n- " + "\n- ".join(bad))
    exist = [f for f in out if (TALK / f).exists()]
    if exist:
        sys.exit("已经有了，不覆盖（确定要重出就先挪走）：" + "、".join(exist))
    for f, t in out.items():
        (TALK / f).write_text(t, encoding="utf-8")
        print(f"docs/prompts/台词/{f}")


# ---------------- 给 API 画师的交接包 ----------------

def cmd_pack(batch):
    src = ROOT / "art" / "任务" / batch
    if not (src / "状态.json").exists():
        sys.exit(f"没有批次 {batch}，先用 tools/art.py new 出题")
    guide = read("art/交接-API生图/新角色与新皮肤.md")
    api = re.search(r"^## 0\. .*?(?=^## 1\. )", guide, re.M | re.S)
    if not api:
        sys.exit("art/交接-API生图/新角色与新皮肤.md 里找不到第 0 节")
    out = ROOT / "output" / "画师交接" / batch
    if out.exists():
        sys.exit(f"已经有了，不覆盖（确定要重出就先挪走）：{out.relative_to(ROOT)}")
    parts, files, waiting, missing = [], set(), [], []
    for item in json.loads((src / "状态.json").read_text(encoding="utf-8"))["items"]:
        if item["state"] not in ("待画", "机检不过", "退回"):
            continue
        p = src / "提示词" / f"{item['char']}__{item['pose']}.md"
        t = p.read_text(encoding="utf-8")
        prompt = re.search(r"## 提示词\s*```text\n(.*?)\n```", t, re.S).group(1)
        why = re.search(r"## 上次退回的原因.*?(?=## 提示词)", t, re.S)
        lines = [f"## {item['char']}__{item['pose']}", "", "附件（按顺序）：", ""]
        for n, path, note in re.findall(r"^  (\d+)\. `(.+?)`（(.*?)）", t, re.M):
            f = ROOT / path
            note = note.split("（")[0]      # 括号里是仓库内部的选版说明，画师用不着
            if f.is_file():
                # 不同角色的参考图都叫 v1.png，带上目录名才不会互相盖掉
                name = path.replace("/", "__")
                files.add((f, name))
                lines.append(f"{n}. `附件/{name}`（{note}）")
            elif f.name.endswith("__vN.png"):
                waiting.append(p.stem)
                lines.append(f"{n}. `{f.name}`（{note}）：先画它，作者选定后再画这张")
            else:
                missing.append(f"{p.stem} 的附件 {path}")
        if why:
            lines += ["", why.group(0).strip().replace("## ", "**", 1).replace("\n", "**\n", 1)]
        parts.append("\n".join(lines + ["", "```text", prompt, "```"]))
    if missing:
        sys.exit("附件不存在，没有打包：\n- " + "\n- ".join(missing))
    if not parts:
        sys.exit("这批没有要画的")
    (out / "附件").mkdir(parents=True)
    for f, name in files:
        shutil.copy2(f, out / "附件" / name)
    head = [f"# {batch}：画师说明", "", f"共 {len(parts)} 张。提示词都拼好了，整段复制；每张单独调用，只附它列出的附件。"]
    if waiting:
        head += ["", "这几张要等底图画好、作者选定：" + "、".join(dict.fromkeys(waiting))]
    (out / "说明.md").write_text("\n\n".join(["\n".join(head), api.group(0).strip()] + parts) + "\n", encoding="utf-8")
    print(f"{out.relative_to(ROOT)}/说明.md（{len(parts)} 张，附件 {len(files)} 个）")


# ---------------- 完工检查 ----------------

TABLES_JS = r"""
const id = process.argv[1], w = f => require(process.cwd() + '/app/web/' + f + '.js')
const P = w('pair-chat'), T = w('pet-talk'), F = w('notebook-friends'), L = w('notebook-lines'), H = w('notebook-themes'), E = w('notebook-events')
const miss = { 对话: [], 小本子: [] }
const need = (part, name, ok) => { if (!ok) miss[part].push(name) }
for (const k of ['PRAISE', 'LEVEL_LINES', 'LEVEL_POSES']) need('对话', 'pair-chat ' + k, P[k][id])
for (const k of ['DATA', 'DATA_REPLY', 'REACT', 'REACT_BACK']) for (const x in T[k]) need('对话', `pet-talk ${k}.${x}`, T[k][x][id])
for (const t of T.TOPICS) for (const x of ['open', 'follow', 'close']) need('对话', `pet-talk 话题 ${t.id}/${x}`, t[x][id])
need('小本子', 'notebook-friends 名单', F.SEVEN.includes(id))
for (const k of ['GREET', 'MSG', 'DATA_MSG', 'STICKER', 'CAMEO']) need('小本子', 'notebook-friends ' + k, F[k][id])
for (const k of ['NOTES', 'SIGNS']) need('小本子', 'notebook-lines ' + k, L[k][id])
need('小本子', 'notebook-themes 主题', H.IDS.includes(id))
for (const k in E.EVENT_MSG) need('小本子', 'notebook-events ' + k, E.EVENT_MSG[k][id])
for (const k in E.EVENT_REPLY) need('小本子', 'notebook-events 回复 ' + k, E.EVENT_REPLY[k][id])
need('小本子', 'notebook-events GIFT_LINE', E.GIFT_LINE[id])
const own = process.env.SKIN_BASE   // 皮肤：成对对话在 SKIN_PAIRS，其余表同名
if (own) for (const o of process.argv.slice(2)) if (o !== own) {
  need('对话', '和 ' + o + ' 的对话', P.SKIN_PAIRS[id]?.[o])
  need('小本子', `留言 ${id}>${o}`, F.MSG[id]?.[o]); need('小本子', `留言 ${o}>${id}`, F.MSG[o]?.[id])
}
if (own) for (const k of Object.keys(miss)) miss[k] = miss[k].filter(x => !/名单|主题|GIFT_LINE/.test(x) && !(x === 'pair-chat PRAISE' && P.OUTFITS[id]))
miss.换装 = ['OUTFITS', 'LEVEL_LINES', 'LEVEL_POSES'].filter(k => !P[k][id]).map(k => 'pair-chat ' + k)
if (!own) for (const o of process.argv.slice(2)) if (o !== id) {
  need('对话', '和 ' + o + ' 的成对对话', P.LINES[P.keyOf(id, o)])
  need('小本子', `留言 ${id}>${o}`, F.MSG[id]?.[o]); need('小本子', `留言 ${o}>${id}`, F.MSG[o]?.[id])
}
if (!own) for (const s in P.SKIN_PAIRS) if (JSON.parse(require('fs').readFileSync(`characters/${s}/character.json`)).skinOf !== id) {
  need('对话', '和皮肤 ' + s + ' 的对话', P.SKIN_PAIRS[s][id])
  need('小本子', `留言 ${id}>${s}`, F.MSG[id]?.[s]); need('小本子', `留言 ${s}>${id}`, F.MSG[s]?.[id])
}
console.log(JSON.stringify(miss))
"""

# 老角色同一个键可以写成「键-2」那样的多张图；这些键不是姿态，但台词必须有
EXTRA_LINES = ["idle", "busy", "swamped", "shakeWork", "shakeAsk", "shakeMulti", "workAnnoyed", "workPuffed", "workRedhot",
               "remindSit", "remindWater"]
# 这套流程之前做的角色：立绘、自己的台词不全是历史原因（程序有兜底），只列出来，不算没做完。新角色不要加进来
LEGACY = {"claude", "deepseek", "gemini", "glm", "gpt", "grok", "kimi", "qwen",
          "claude-saint", "deepseek-hoodie", "deepseek-knit", "deepseek-pajamas", "deepseek-winter", "gemini-magician", "gpt-onesie"}
# 换装皮肤自己要写的台词，其余用原角色的；原角色的专属小动作也要写
OUTFIT_LINES = ["idle", "listening", "thinking", "reading", "writing", "running", "searching", "delegating", "happy", "proud", "oops",
                "surprised", "pat", "sleeping", "tired", "hum", "stretch", "yawn", "compact", "asking", "bye", "busy", "swamped",
                "annoyed", "puffed", "redhot", "sulk", "dizzy", "coaxed", "forgiven"]
NO_LINES = {"idle-blink", "idle-2", "idle-3", "portrait", "avatar", "roll_call"}


def outfit_lines(base):
    return OUTFIT_LINES + config(base).get("idleActions", [])


def text_tables(cid, base=""):
    r = subprocess.run(["node", "-e", TABLES_JS, cid, *bases()], cwd=ROOT, capture_output=True, text=True,
                       env={**os.environ, "SKIN_BASE": base})
    if r.returncode:
        sys.exit("读台词表出错：\n" + r.stderr)
    return json.loads(r.stdout)


def check_look(cid, poses, base=None):
    """设定定妆、立绘、迷你小帮手：角色和皮肤一样查"""
    has = sprites(cid)
    doc = read(f"art/角色/{cid}.md")
    miss = [] if doc else [f"art/角色/{cid}.md"]
    if doc and "## 角色锁定" not in doc:
        miss.append("角色文件没有「角色锁定」")
    if doc and base and not re.search(rf"^基于: *{re.escape(base)}\s*$", doc, re.M):
        miss.append(f"角色文件没有「基于: {base}」")
    miss += ["idle.webp（定妆图）"] if "idle" not in has else []
    draw = [p for p in poses if p not in has and f"{p}-2" not in has]
    if "portrait" in has and "portrait-card" not in has:
        draw.append("portrait-card（跑 tools/cards.py）")
    return [("1 设定和定妆", miss), ("2 整套立绘", draw), ("3 迷你小帮手", [] if "mini" in has else ["mini.webp"])]


def check_skin(cid, base):
    c = config(cid) or {}
    steps = check_look(cid, skin_poses(base), base)
    t = text_tables(cid, base)
    miss = [f"character.json 的 {k}" for k in ("skinOf", "skinName", "name") if not c.get(k)]
    miss += [] if c.get("greeting") else ["character.json 的 greeting"]
    if has_personality(cid):
        miss += [f"台词 {k}" for k in config(base)["lines"] if k not in c.get("lines", {})]
        steps += [("4 台词和对话（性格皮肤）", miss + t["对话"]), ("5 小本子", t["小本子"])]
    else:
        miss += [f"台词 {k}" for k in outfit_lines(base) if k not in c.get("lines", {})]
        steps += [("4 台词和对话（换装）", miss + t["换装"]), ("5 小本子（换装不用做）", [])]
    name = re.sub(r"（社区创作.*）$", "", c.get("skinName") or cid)   # 菜单里标的来源，说明里不用逐字带上
    steps.append(("6 对外说明", [f"{f} 没提到「{name}」" for f in ("README.md", "CHANGELOG.md", "app/web/whats-new.js") if name not in read(f)]))
    return steps


def check(cid):
    """→ [(步骤, [缺的])]，按制作顺序"""
    base = base_of(cid)
    if base:
        return check_skin(cid, base)
    c = config(cid) or {}
    name = c.get("name") or cid
    poses = required_poses()
    own = c.get("idleActions", [])
    steps = check_look(cid, poses + own)
    if not own:
        steps[1][1].append("专属小动作（character.json 的 idleActions）")

    lines = c.get("lines", {})
    # 编号是同一姿态的轮换图，台词共用姿态名，立绘仍按文件名逐张检查。
    keys = [re.sub(r"-\d+$", "", p) for p in poses] + EXTRA_LINES + own
    want = [k for k in dict.fromkeys(keys) if k not in NO_LINES and not k.startswith(("edge_", "busy_", "swamped_"))]
    miss = [k for k in ("name", "accent", "apps", "greeting") if k not in c] if c else [f"characters/{cid}/character.json"]
    miss += [f"台词 {k}" for k in want if c and not lines.get(k)]
    miss += voice_problems(cid, voices()[0])
    tables = text_tables(cid)
    steps.append(("4 台词和对话", miss + tables["对话"]))

    miss = tables["小本子"]
    css, html = read("app/web/notebook-themes.css"), read("app/web/notebook.html")
    miss += [f"notebook-themes.css 的 .{x}-{cid}" for x in "tw" if not re.search(rf"^\.{x}-{re.escape(cid)} ", css, re.M)]
    miss += [f"notebook.html 的 {k}" for k in ("friendOf", "names") if not re.search(rf"const {k} = .*\b{re.escape(cid)}:", html)]
    steps.append(("5 小本子", miss))

    miss = []
    for f in MODEL_FILES:
        t = read(f)
        own = cid == "deepseek" and "dsh-plugin" in f
        if not own and not re.search(rf"return [\"']{re.escape(cid)}[\"']", t):
            miss.append(f"{f} 不认她的模型")
    steps.append(("6 认模型", miss))

    miss = [f"{f} 没提到 {name}" for f in ("README.md", "characters/LICENSE.md", "CHANGELOG.md", "app/web/whats-new.js") if name not in read(f)]
    steps.append(("7 对外说明", miss))
    return steps


def cmd_check(ids):
    bad = False
    for cid in ids:
        print(f"== {cid}")
        for title, miss in check(cid):
            old = [m for m in miss if cid in LEGACY and (title.startswith("2") or "对外说明" in title or m.startswith("台词 "))]
            miss = [m for m in miss if m not in old]
            print(f"  {'✗' if miss else '✓'} {title}" + (f"：缺 {len(miss)} 项" if miss else "")
                  + (f"（老角色没有：{'、'.join(old)}）" if old else ""))
            for m in miss:
                print(f"      - {m}")
            bad = bad or bool(miss)
    return 1 if bad else 0


def main(args):
    if args[:1] == ["check"] and len(args) >= 2:
        return cmd_check(bases() + skins() if args[1] == "--all" else args[1:])
    if args[:1] == ["poses"] and len(args) <= 2:
        poses = required_poses()
        if len(args) == 2:
            base = base_of(args[1])
            if not base:
                sys.exit(f"{args[1]} 不是皮肤（art/角色/{args[1]}.md 要写「基于: 原角色」）")
            poses = skin_poses(base)
            none = [p for p in poses if not (POSES / f"{p}.md").exists()]
            if none:   # 出不了题的提醒一声，不混进要传给 art.py 的那一行
                print("原角色这几个专属姿态还没有规格，先写 art/姿态/<姿态>.md 再补：" + "、".join(none), file=sys.stderr)
            poses = [p for p in poses if p not in none]
        print(" ".join(poses))
        return 0
    if args[:1] == ["brief"] and len(args) == 2:
        return cmd_brief(args[1])
    if args[:1] == ["pack"] and len(args) == 2:
        return cmd_pack(args[1])
    sys.exit(__doc__)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

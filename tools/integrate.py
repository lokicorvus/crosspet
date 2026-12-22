#!/usr/bin/env python3
"""把 CrossPet 接入各个 AI（或撤销）。install.sh / uninstall.sh 调用它，也可以单独用：

    python3 tools/integrate.py install   claude-hooks | claude-mod | codex | deepseek | gemini | antigravity | workbuddy | zcode | hermes | qwen | qoder | kimi | cursor | grok | opencode | trae | ccgui | minimax
    python3 tools/integrate.py uninstall claude-hooks | claude-mod | codex | deepseek | gemini | antigravity | workbuddy | zcode | hermes | qwen | qoder | kimi | cursor | grok | opencode | trae | ccgui | minimax
    python3 tools/integrate.py status

原则：
- 改任何文件前先备份成 <文件>.bak-crosspet-<时间>
- 只添加 CrossPet 自己的条目，不动你原有的配置；卸载只删 CrossPet 的条目
- 识别 CrossPet 条目的标记：命令里含 crosspet-hook.py，或插件 id 为 crosspet
"""
from __future__ import annotations

import json
import re
import os
import shlex
import shutil
import sys
import time
import contextlib
import uuid
from pathlib import Path

HOME = Path.home()
REPO = Path(__file__).resolve().parent.parent
if os.environ.get("CROSSPET_DATA_DIR"):
    SUPPORT = Path(os.environ["CROSSPET_DATA_DIR"])
elif os.name == "nt":
    SUPPORT = Path(os.environ.get("LOCALAPPDATA", str(HOME / "AppData/Local"))) / "CrossPet"
elif sys.platform.startswith("linux"):
    _xdg_data = os.environ.get("XDG_DATA_HOME")
    SUPPORT = (Path(_xdg_data) if _xdg_data else (HOME / ".local/share")) / "crosspet"
else:
    SUPPORT = HOME / "Library/Application Support/CrossPet"
MARK = "crosspet-hook.py"


QUIET = False   # 自动接回去（heal）时不备份：只补 CrossPet 自己的一项，备份多了会把之前真正有用的备份挤掉


def backup(path: Path) -> None:
    if path.exists() and not QUIET:
        dst = path.with_name(f"{path.name}.bak-crosspet-{time.strftime('%Y%m%d-%H%M%S')}")
        shutil.copy2(path, dst)
        print(f"  已备份 {path} → {dst.name}")
        # 只留最近 3 份，免得每次接入 / 更新都多一个
        for old in sorted(path.parent.glob(f"{path.name}.bak-crosspet-*"))[:-3]:
            try:
                old.unlink()
            except OSError:
                pass


def load_json(path: Path) -> dict:
    if not path.exists():
        return {}
    text = path.read_text(encoding="utf-8").strip()
    return json.loads(text) if text else {}


def save_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def is_crosspet_hook(h: dict) -> bool:
    # exec 形式的钩子（Windows 上的 Claude Code）脚本路径在 args 里，不在 command 里
    return any(MARK in str(value) for value in [h.get("command", ""), *h.get("args", [])])


def ours(group: dict) -> bool:
    return any(is_crosspet_hook(h) for h in group.get("hooks", []))


def without_ours(groups: list) -> list:
    """Keep other commands even when they share a matcher group with CrossPet."""
    kept = []
    for group in groups:
        if not ours(group):
            kept.append(group)
            continue
        hooks = [h for h in group.get("hooks", []) if not is_crosspet_hook(h)]
        if hooks:
            kept.append({**group, "hooks": hooks})
    return kept


def win_arg(path: Path) -> str:
    """钩子命令里的一个路径。各家 AI 在 Windows 上用不同的壳跑钩子（cmd、PowerShell、Git Bash），
    带引号的写法总有一种会坏：cmd 会剥掉首尾引号，PowerShell 会把开头带引号的东西当成字符串而不是命令。
    所以尽量不加引号：没有空格直接用正斜杠路径；有空格先换成 8.3 短路径（不含空格）；都不行才加引号。"""
    text = str(path)
    if " " in text:
        try:
            import ctypes
            buf = ctypes.create_unicode_buffer(1024)
            if ctypes.windll.kernel32.GetShortPathNameW(text, buf, 1024) and " " not in buf.value:
                text = buf.value
        except Exception:
            pass
    text = Path(text).as_posix()
    return f'"{text}"' if " " in text else text


def load_template(template: Path, via_cmd: bool = False) -> dict:
    """读接入模板；在 Windows 上把 macOS 的 python3 + $HOME 路径换成随包 Python 和本机钩子脚本的绝对路径，
    在 Linux 上改写成当前 Python 和 XDG 数据目录下的 crosspet-hook.py。
    via_cmd：这个 AI 用 cmd /c 跑钩子（Antigravity），命令以引号开头时要再包一层引号，抵消 cmd 剥引号。"""
    data = load_json(template)
    if os.name != "nt" and not sys.platform.startswith("linux"):
        return data
    SUPPORT.mkdir(parents=True, exist_ok=True)
    shutil.copy2(REPO / "integrations/crosspet-hook.py", SUPPORT / MARK)
    original = 'python3 "$HOME/Library/Application Support/CrossPet/crosspet-hook.py"'

    if os.name != "nt":
        prefix = f"{shlex.quote(sys.executable)} {shlex.quote(str(SUPPORT / MARK))}"

        def adapt_linux(obj):
            if isinstance(obj, dict):
                return {
                    key: (prefix + value[len(original):] if key == "command" and isinstance(value, str) and value.startswith(original) else adapt_linux(value))
                    for key, value in obj.items()
                }
            if isinstance(obj, list):
                return [adapt_linux(item) for item in obj]
            return obj

        return adapt_linux(data)

    prefix = f"{win_arg(Path(sys.executable))} {win_arg(SUPPORT / MARK)}"

    def command(value: str) -> str:
        cmd = prefix + value[len(original):]
        return f'"{cmd}"' if via_cmd and cmd.startswith('"') else cmd

    def adapt(obj):
        if isinstance(obj, dict):
            value = obj.get("command")
            # Claude Code 的钩子用 exec 形式（command 是程序、args 是参数，不经过命令行壳；Claude Code 2.1.139 起支持）：
            # 没装 Git Bash 的 Windows 上，走 PowerShell 的钩子一出错就会拦住工具调用（#45 @Ink-Stained-Clouds）；
            # 参数分开传也不怕路径里有空格。不写 onFailure：不写时默认就是不拦，这个字段还要 2.1.295 以上才认
            if template.parent.name == "claude-code" and isinstance(value, str) and value.startswith(original):
                return {**obj, "command": str(Path(sys.executable)),
                        "args": ["-I", str(SUPPORT / MARK), *shlex.split(value[len(original):])]}
            return {key: (command(value) if key == "command" and isinstance(value, str) and value.startswith(original) else adapt(value))
                    for key, value in obj.items()}
        if isinstance(obj, list):
            return [adapt(item) for item in obj]
        return obj
    return adapt(data)


def merge_hooks(target: Path, template: Path) -> None:
    """把模板里的钩子按事件追加进 target 的 hooks 字段。
    先清掉所有事件里 CrossPet 自己的旧条目（包括新版模板已经不用的事件），再按模板加回去，保证不重复、不残留。"""
    data = load_json(target)
    hooks = data.setdefault("hooks", {})
    for event in list(hooks):
        kept = without_ours(hooks[event])
        if kept:
            hooks[event] = kept
        else:
            del hooks[event]
    for event, groups in load_template(template)["hooks"].items():
        hooks[event] = hooks.get(event, []) + groups
    backup(target)
    save_json(target, data)
    print(f"  已写入 {target}")


def remove_hooks(target: Path) -> None:
    if not target.exists():
        return
    data = load_json(target)
    hooks = data.get("hooks", {})
    changed = False
    for event in list(hooks):
        kept = without_ours(hooks[event])
        if kept != hooks[event]:
            changed = True
            if kept:
                hooks[event] = kept
            else:
                del hooks[event]
    if not hooks and "hooks" in data:
        del data["hooks"]
    if changed:
        backup(target)
        save_json(target, data)
        print(f"  已从 {target} 移除 CrossPet 钩子")


def found(path: Path, app: str, ours: tuple = (), quiet: bool = False) -> bool:
    """接入前先确认这个 AI 装过：它的配置目录在，而且里面有它自己的东西。
    ours 是 CrossPet 自己会往这个目录里写的文件 / 文件夹（连同备份），只有这些的话不算装过——
    旧版接入工具在没装的电脑上凭空建过这些，不能因为它们还在就显示「已接入」"""
    if not ours and path.is_dir():
        return True  # CrossPet 从来不会建的目录：在就说明装过
    try:
        own = [p for p in path.iterdir() if p.name not in ours and ".bak-crosspet-" not in p.name and p.name != ".DS_Store"]
    except OSError:
        own = []
    if own:
        return True
    if not quiet:
        print(f"  没找到 {app} 的配置（{path}），请先安装并打开一次 {app} 再接入")
    return False


# ---- Claude Code ----
# 各 AI 的配置目录都可以用环境变量挪走：CLAUDE_CONFIG_DIR、CODEX_HOME、DSH_HOME，没设就用用户目录下的默认位置
CLAUDE_HOME = Path(os.environ.get("CLAUDE_CONFIG_DIR") or HOME / ".claude")
CLAUDE_SETTINGS = CLAUDE_HOME / "settings.json"
CLAUDE_MOD_DIR = CLAUDE_HOME / "mods/crosspet"
CLAUDE_OURS = ("settings.json", "mods")


def claude_hooks(install: bool) -> None:
    if install:
        if not found(CLAUDE_HOME, "Claude Code", CLAUDE_OURS):
            return
        merge_hooks(CLAUDE_SETTINGS, REPO / "integrations/claude-code/hooks.json")
        print("  → 新开的 Claude Code 会话生效（已开的会话要重开）")
    else:
        remove_hooks(CLAUDE_SETTINGS)


MOD_MIN_CLI = (2, 1, 287)   # 终端里的 Claude Code 从这一版起默认加载 mod（桌面 App 自带的那份从 2.1.286 起）


def claude_cli_version():
    """终端里 claude --version 的版本号；找不到 claude 时返回 None"""
    import subprocess
    candidates = [shutil.which("claude"), str(HOME / ".local/bin/claude"), str(HOME / ".claude/local/claude")]
    for exe in [c for c in candidates if c and Path(c).exists()]:
        try:
            out = subprocess.run([exe, "--version"], capture_output=True, text=True, timeout=10).stdout
        except Exception:
            continue
        m = re.search(r"(\d+)\.(\d+)\.(\d+)", out)
        if m:
            return tuple(int(x) for x in m.groups())
    return None


def claude_mod(install: bool) -> None:
    if not install and not CLAUDE_MOD_DIR.exists() and not CLAUDE_SETTINGS.exists():
        return  # 从没装过：别凭空建出一个 settings.json
    if install and not found(CLAUDE_HOME, "Claude Code", CLAUDE_OURS):
        return
    data = load_json(CLAUDE_SETTINGS)
    env = data.setdefault("env", {})
    # 多个目录用系统的路径分隔符连接：macOS 是冒号，Windows 是分号（Windows 路径里本身就有冒号）
    dirs = [d for d in env.get("CLAUDE_CODE_PLUGIN_DIRS", "").split(os.pathsep) if d]
    dirs = [d for d in dirs if Path(os.path.expanduser(d)) != CLAUDE_MOD_DIR]
    if install:
        if CLAUDE_MOD_DIR.exists():
            shutil.rmtree(CLAUDE_MOD_DIR)
        shutil.copytree(REPO / "integrations/claude-code/mod", CLAUDE_MOD_DIR)
        dirs.append(str(CLAUDE_MOD_DIR))
        print(f"  已复制 mod 到 {CLAUDE_MOD_DIR}")
    else:
        if CLAUDE_MOD_DIR.exists():
            shutil.rmtree(CLAUDE_MOD_DIR)
            print(f"  已删除 {CLAUDE_MOD_DIR}")
    if dirs:
        env["CLAUDE_CODE_PLUGIN_DIRS"] = os.pathsep.join(dirs)
    else:
        env.pop("CLAUDE_CODE_PLUGIN_DIRS", None)
    if not env:
        data.pop("env", None)
    backup(CLAUDE_SETTINGS)
    save_json(CLAUDE_SETTINGS, data)
    print(f"  已更新 {CLAUDE_SETTINGS} 的 env.CLAUDE_CODE_PLUGIN_DIRS")
    if install:
        print("  → 新开的会话生效。需要终端里的 Claude Code 2.1.287 以上（桌面 App 2.1.286 以上）")
        v = claude_cli_version()
        if v and v < MOD_MIN_CLI:
            print(f"  ！终端里的 Claude Code 是 {'.'.join(map(str, v))}，还不会加载 mod：请先更新 Claude Code，"
                  "或者改用标准钩子（claude-hooks，所有版本可用，只是不显示额度）")
        print("  → 公司 / 组织账号如果被管理员禁了自己装的 mod，或者在 WSL 里用，mod 不会运行，请改用标准钩子")


def claude_mod_ok() -> bool:
    """mod 真的接着：文件夹在，而且 settings.json 的 CLAUDE_CODE_PLUGIN_DIRS 里有它"""
    if not CLAUDE_MOD_DIR.exists():
        return False
    try:
        dirs = load_json(CLAUDE_SETTINGS).get("env", {}).get("CLAUDE_CODE_PLUGIN_DIRS", "")
    except Exception:
        return True   # 正被别的程序写到一半：先当没事
    return any(Path(os.path.expanduser(d)) == CLAUDE_MOD_DIR for d in dirs.split(os.pathsep) if d)


def ccswitch_note() -> None:
    """CC Switch 3.x 切换服务商时会整个重写 ~/.claude/settings.json，CrossPet 的接入跟着被冲掉（4.0 起只换关键字段）"""
    if not (HOME / ".cc-switch").exists():
        return
    version = None
    plist = Path("/Applications/CC Switch.app/Contents/Info.plist")
    if plist.exists():
        try:
            import plistlib
            version = plistlib.loads(plist.read_bytes()).get("CFBundleShortVersionString")
        except Exception:
            pass
    if version and not version.startswith(("1.", "2.", "3.")):
        return
    which = f"CC Switch {version}" if version else "CC Switch（如果是 3.x 版）"
    print(f"  ！检测到 {which}：切换服务商时会重写 Claude 的配置，把 CrossPet 的接入一起冲掉。"
          "桌宠开着时会自动接回去（新开的会话生效），建议把 CC Switch 升级到 4.0 以上，就不会再被冲掉")


# 用户接入过、想一直接着的目标。被别的工具改掉了（比如 CC Switch 3.x 切换服务商会整个重写 settings.json），
# 桌宠发现后调 `integrate.py heal` 接回去；在 CrossPet 里撤销接入的就不再管
WANTED = SUPPORT / "wanted.json"
HEALABLE = {"claude-mod": claude_mod_ok, "claude-hooks": lambda: has_hooks(CLAUDE_SETTINGS)}


def wanted() -> set:
    try:
        return set(json.loads(WANTED.read_text(encoding="utf-8")))
    except Exception:
        return set()


def set_wanted(target: str, on: bool) -> None:
    w = wanted()
    if on == (target in w):
        return
    (w.add if on else w.discard)(target)
    SUPPORT.mkdir(parents=True, exist_ok=True)
    WANTED.write_text(json.dumps(sorted(w)), encoding="utf-8")


def heal() -> list:
    """接过、现在却不在了的接回去，返回接回去的目标。还没记过的老用户：mod 文件夹在就算接过"""
    global QUIET
    if not CLAUDE_SETTINGS.exists():
        return []
    try:
        load_json(CLAUDE_SETTINGS)
    except Exception:
        return []   # 正被别的程序写到一半，下次再看
    if CLAUDE_MOD_DIR.exists():
        set_wanted("claude-mod", True)
    if has_hooks(CLAUDE_SETTINGS):
        set_wanted("claude-hooks", True)
    healed = []
    import contextlib
    import io
    for target in sorted(wanted() & set(HEALABLE)):
        if HEALABLE[target]():
            continue
        QUIET = True
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                TARGETS[target](True)
        finally:
            QUIET = False
        if HEALABLE[target]():
            healed.append(target)
    return healed


# ---- Codex ----
CODEX_HOOKS = Path(os.environ.get("CODEX_HOME", str(HOME / ".codex"))) / "hooks.json"


def codex(install: bool) -> None:
    if install:
        if not found(CODEX_HOOKS.parent, "Codex", ("hooks.json",)):
            return
        merge_hooks(CODEX_HOOKS, REPO / "integrations/codex/hooks.json")
        for w in codex_warnings():
            print("  ！" + w)
        print("  → 下次打开 Codex 时要审查并「信任」这些钩子（CLI 里用 /hooks），之后才会生效")
    else:
        remove_hooks(CODEX_HOOKS)


# ---- DeepSeek Harness（插件）----
DSH_BLOCK_START = "# ── CrossPet 桌宠（integrations/deepseek）"
DSH_PLUGIN_NAME = "@local/dsh-plugin-crosspet"
DSH_PLUGIN_DIR = SUPPORT / "dsh-plugin-crosspet"


def dsh_homes() -> list:
    if os.environ.get("DSH_HOME"):
        return [Path(os.environ["DSH_HOME"])]  # 设了就只认它
    homes = [HOME / ".dsh"]
    if os.name == "nt" and os.environ.get("APPDATA"):
        homes.append(Path(os.environ["APPDATA"]) / "dsh-desktop/harness")
    return homes


def dsh_uses_bundles(pkg: dict) -> bool:
    dsh = pkg.get("dsh") if isinstance(pkg, dict) else None
    prof = dsh.get("profile") if isinstance(dsh, dict) else None
    return isinstance(prof, dict) and isinstance(prof.get("bundles"), list)


def dsh_profile_mode(profile: Path) -> str:
    """返回该 profile 的 CrossPet 接入方式：'bundle' / 'patch' / ''。"""
    try:
        pkg = load_json(profile / "package.json")
        if dsh_uses_bundles(pkg) and DSH_PLUGIN_NAME in pkg["dsh"]["profile"]["bundles"]:
            return "bundle"
    except Exception:
        pass
    try:
        patch = profile / "cordis.patch.yml"
        if patch.exists() and DSH_BLOCK_START in patch.read_text(encoding="utf-8"):
            return "patch"
    except OSError:
        pass
    return ""


def dsh_is_installed(profile: Path) -> bool:
    return bool(dsh_profile_mode(profile))


def _discover_dsh_profiles() -> list:
    profiles = []
    seen = set()
    for home in dsh_homes():
        try:
            for p in (home / "profiles").iterdir():
                if (p.is_dir() and not p.name.startswith(".") and p.name != "node_modules"
                        and ((p / "package.json").exists() or (p / "cordis.patch.yml").exists())):
                    key = str(p.resolve()).lower() if os.name == "nt" else str(p.resolve())
                    if key not in seen:
                        seen.add(key)
                        profiles.append(p)
        except OSError:
            pass
    return profiles


def dsh_profile() -> Path:
    """DeepSeek Harness 主 profile 目录（向后兼容旧调用；多 profile 请用 dsh_profiles）。
    DSH_PROFILE_DIR / DSH_PROFILE 环境变量优先；否则先找已经接入过 CrossPet 的，
    再找 desktop，再找 web，再取最近改过的那个。一个都没有时返回默认位置（用来提示）"""
    if os.environ.get("DSH_PROFILE_DIR"):
        return Path(os.environ["DSH_PROFILE_DIR"])
    homes = dsh_homes()
    profiles = _discover_dsh_profiles()
    if not profiles:
        return homes[0] / "profiles/desktop"
    wanted = os.environ.get("DSH_PROFILE")
    for p in profiles:
        if wanted and p.name == wanted:
            return p

    def mtime(p: Path) -> float:
        return max((f.stat().st_mtime for f in (p / "cordis.patch.yml", p / "package.json") if f.exists()), default=0)

    return (next((p for p in profiles if dsh_is_installed(p)), None)
            or next((p for p in profiles if p.name == "desktop"), None)
            or next((p for p in profiles if p.name == "web"), None)
            or max(profiles, key=mtime))


DSH_PROFILE = dsh_profile()
_INITIAL_DSH_PROFILE = DSH_PROFILE


def dsh_profiles() -> list:
    """返回本次应操作的 DeepSeek Harness profile 列表（同时兼容 desktop 与 web）。"""
    if os.environ.get("DSH_PROFILE_DIR"):
        return [Path(os.environ["DSH_PROFILE_DIR"])]
    if DSH_PROFILE != _INITIAL_DSH_PROFILE:
        return [DSH_PROFILE]
    profiles = _discover_dsh_profiles()
    wanted = os.environ.get("DSH_PROFILE")
    if wanted:
        matched = [p for p in profiles if p.name == wanted]
        return matched if matched else [dsh_homes()[0] / "profiles" / wanted]
    if not profiles:
        return [dsh_homes()[0] / "profiles/desktop"]
    selected = [p for p in profiles if p.name in ("desktop", "web") or dsh_is_installed(p)]
    if not selected:
        selected = [max(profiles, key=lambda p: max((f.stat().st_mtime for f in (p / "cordis.patch.yml", p / "package.json") if f.exists()), default=0))]
    order = {"desktop": 0, "web": 1}
    return sorted(selected, key=lambda p: (order.get(p.name, 2), str(p)))


def has_deepseek() -> bool:
    return any(dsh_is_installed(p) for p in dsh_profiles())
DSH_BLOCK_END = "# ── CrossPet 结束 ──"
DSH_BLOCK = f"""
{DSH_BLOCK_START} ──
# 把 DeepSeek 的工作状态和余额写给桌宠；移除本段即恢复原样。
- insert:
    - id: crosspet
      name: '{DSH_PLUGIN_NAME}'
{DSH_BLOCK_END}
"""
DSH_RESTORED = SUPPORT / "dsh-patch-restored"   # 一次性找回做过了（见 dsh_restore）


def _indent(line: str) -> int:
    return len(line) - len(line.lstrip())


def dsh_item_end(lines: list, i: int) -> int:
    """第 i 行开头的那一项到哪结束（返回最后一行的下一行）：比它缩进深的都是它的，包括 config 里的列表；
    中间的空行不算结束（手改时常空一行，#55），项尾后面的空行不算它的"""
    end = j = i + 1
    while j < len(lines) and (not lines[j].strip() or _indent(lines[j]) > _indent(lines[i])):
        j += 1
        if lines[j - 1].strip():
            end = j
    return end


def dsh_strip(text: str) -> str:
    """去掉 CrossPet 自己写进 cordis.patch.yml 的那几行，别的一行不动。
    Harness 加服务商等配置时会写到文件末尾，也就是我们这段的两行注释中间（甚至挂在我们的 - insert: 下面），
    所以不能按注释区间整段删：只删两行注释、结束注释、我们那一项；- insert: 下面没别的东西了才删它"""
    lines = text.split("\n")
    drop, headers = set(), []
    for i, line in enumerate(lines):
        s = line.strip()
        if s.startswith(DSH_BLOCK_START) or s.startswith("# 把 DeepSeek 的工作状态和余额写给桌宠") or s == DSH_BLOCK_END:
            drop.add(i)
            if s.startswith(DSH_BLOCK_START) and i > 0 and not lines[i - 1].strip():
                drop.add(i - 1)   # 接入时在这段前面空的那一行
        elif re.fullmatch(r"-\s+id:\s*['\"]?crosspet['\"]?", s):
            body = range(i, dsh_item_end(lines, i))
            if not any(DSH_PLUGIN_NAME in lines[k] for k in body):
                continue
            drop.update(body)
            k = i - 1
            while k >= 0 and (k in drop or not lines[k].strip() or lines[k].lstrip().startswith("#")):
                k -= 1
            if k >= 0 and re.fullmatch(r"-\s*insert:\s*", lines[k]):
                headers.append(k)
    for k in headers:   # 我们那个 - insert: 下面还挂着别人的条目就留着
        after = (lines[j] for j in range(k + 1, len(lines)) if j not in drop)
        nxt = next((l for l in after if l.strip() and not l.lstrip().startswith("#")), "")
        if _indent(nxt) == 0:
            drop.add(k)
    out = "\n".join(l for i, l in enumerate(lines) if i not in drop).rstrip("\n")
    return out + "\n" if out.strip() else ""


def dsh_item_extra(text: str) -> list:
    """我们那一项里 id、name 以外用户自己加的行（config: 下的 officialProviders、lowBalance……），
    缩进换算成 DSH_BLOCK 里的位置。更新插件时整段重写，靠它把这些配置原样带回去（#55）"""
    lines = text.split("\n")
    for i, line in enumerate(lines):
        if not re.fullmatch(r"-\s+id:\s*['\"]?crosspet['\"]?", line.strip()):
            continue
        body = lines[i + 1:dsh_item_end(lines, i)]
        if not any(DSH_PLUGIN_NAME in l for l in body):
            continue
        shift = 4 - _indent(line)   # DSH_BLOCK 里「- id: crosspet」缩进 4
        extra = [l for l in body if not re.fullmatch(r"name:\s*['\"]?" + re.escape(DSH_PLUGIN_NAME) + r"['\"]?", l.strip())]
        return [" " * max(0, _indent(l) + shift) + l.lstrip() if l.strip() else "" for l in extra]
    return []


def dsh_units(text: str) -> list:
    """把 cordis.patch.yml 拆成一条条配置：顶层每个 - xxx: 一条；- insert: 这种下面是列表的，按列表项拆开"""
    items = []
    for line in text.split("\n"):
        if not line.strip() or (_indent(line) == 0 and line.startswith("#")):
            continue
        if _indent(line) == 0:
            items.append([line])
        elif items:
            items[-1].append(line)
    units = []
    for head, *body in items:
        firsts = [l for l in body if not l.lstrip().startswith("#")]
        if re.fullmatch(r"-\s*\w+:\s*", head) and firsts and firsts[0].lstrip().startswith("- "):
            ind, cur = _indent(firsts[0]), None
            for l in body:
                if _indent(l) == ind and l.lstrip().startswith("- "):
                    cur = [head, l]
                    units.append(cur)
                elif cur:
                    cur.append(l)
        else:
            units.append([head] + body)
    return ["\n".join(u) for u in units]


def dsh_key(unit: str) -> tuple:
    m = re.search(r"^\s*(?:-\s+)?id:\s*['\"]?([^'\"\s#]+)", unit, re.M)
    head = unit.split("\n", 1)[0].strip()
    return ("id", head, m.group(1)) if m else ("text", " ".join(unit.split()))


def dsh_restore(patch: str, patch_path: Path, mark_done: bool = True) -> str:
    """一次性找回：1.3.0 及以前的接入工具按注释区间整段删，把夹在我们两行注释中间的服务商配置删掉了。
    当时改文件前都备份过：从备份里找出被夹在中间的条目，现在文件里没有的（按 id 比对）补回去。只做一次，
    免得以后用户自己删掉的又被加回来"""
    if DSH_RESTORED.exists():
        return patch
    have = {dsh_key(u) for u in dsh_units(dsh_strip(patch))}
    restored = []
    for bak in sorted(patch_path.parent.glob(f"{patch_path.name}.bak-crosspet-*"), reverse=True):   # 新的优先
        try:
            text = bak.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        if DSH_BLOCK_START not in text or DSH_BLOCK_END not in text[text.index(DSH_BLOCK_START):]:
            continue
        start = text.index(DSH_BLOCK_START)
        region = text[start:text.index(DSH_BLOCK_END, start) + len(DSH_BLOCK_END)]
        for unit in dsh_units(dsh_strip(region)):
            key = dsh_key(unit)
            if key not in have:
                have.add(key)
                restored.append(unit)
    if restored:
        patch = (patch.rstrip("\n") + "\n" if patch.strip() else "") + "\n".join(restored) + "\n"
        print(f"  已从备份找回 {len(restored)} 条被旧版接入工具误删的配置（比如第三方服务商）")
    if mark_done:
        _mark_dsh_restored()
    return patch


def _mark_dsh_restored() -> None:
    try:
        DSH_RESTORED.parent.mkdir(parents=True, exist_ok=True)
        DSH_RESTORED.write_text(time.strftime("%Y-%m-%d %H:%M:%S"), encoding="utf-8")
    except OSError:
        pass


def dsh_ensure_yaml_array(text: str) -> str:
    """dsh 0.3.x 要求 cordis.patch.yml 必须是顶层 YAML 数组；空文件或纯注释会导致启动报错。"""
    if any(line.strip() and not line.lstrip().startswith("#") for line in text.splitlines()):
        return text
    return (text.rstrip("\n") + "\n[]\n") if text.strip() else "[]\n"


def dsh_drop_empty_array(text: str) -> str:
    """Harness 新建的 cordis.patch.yml 里有一行 []（空列表）。后面再加条目时要先去掉它，不然整个文件读不了，Harness 启动不了"""
    if [l.strip() for l in text.splitlines() if l.strip() and not l.lstrip().startswith("#")] != ["[]"]:
        return text
    return "\n".join(l for l in text.splitlines() if l.strip() != "[]").rstrip("\n") + "\n"


def make_link(link: Path, target: Path) -> None:
    """macOS 用软链接；Windows 建软链接要管理员或开发者模式，改用不需要权限的目录联接（junction）。"""
    if os.name == "nt":
        import _winapi
        _winapi.CreateJunction(str(target), str(link))
    else:
        link.symlink_to(target)


def remove_link(link: Path) -> None:
    """只拆链接本身，绝不顺着链接删到插件本体。"""
    if link.is_symlink() or (hasattr(os.path, "isjunction") and os.path.isjunction(link)):
        if os.name != "nt":
            link.unlink()
            return
        # 不能先问 link.is_dir()：那要穿过联接去看另一头，Setup 安装器带着 RedirectionGuard 时会被 Windows 拦下（WinError 448）
        try:
            os.rmdir(link)
        except NotADirectoryError:   # 指向文件的软链接
            link.unlink()
    elif link.exists():
        if link.is_dir():
            shutil.rmtree(link)
        else:
            link.unlink()


# 合法的版本号（x.y.z，可带 -后缀）。DeepSeek Harness 装 / 更新任何插件时都会校验每个插件 package.json 的版本，
# 写个不合法的（1.3.8-beta.2 带的 "1.3.8.1"）会把用户装别的插件也拦住
SEMVER = r"^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$"


def valid_version(v: str) -> bool:
    return bool(re.match(SEMVER, v or ""))


def _sync_dsh_plugin_files() -> None:
    if DSH_PLUGIN_DIR.exists():
        shutil.rmtree(DSH_PLUGIN_DIR)
    shutil.copytree(REPO / "integrations/deepseek/dsh-plugin-crosspet", DSH_PLUGIN_DIR)
    # Harness 的插件列表显示 package.json 里的版本：跟插件代码里的 PLUGIN_VERSION 保持一致
    try:
        ver = re.search(r'PLUGIN_VERSION = "([^"]+)"', (DSH_PLUGIN_DIR / "lib/index.js").read_text(encoding="utf-8")).group(1)
        pj = load_json(DSH_PLUGIN_DIR / "package.json")
        if valid_version(ver):   # 不合法就不写，留着随包 package.json 里的（测试保证两边一致）
            pj["version"] = ver
            save_json(DSH_PLUGIN_DIR / "package.json", pj)
    except Exception:
        pass


def deepseek(install: bool) -> None:
    candidates = dsh_profiles()
    existing = [p for p in candidates if p.exists()]
    if not existing:
        print(f"  没找到 {candidates[0]}，请先打开一次 DeepSeek Harness 桌面版或运行一次 dsh web"
              "（如果 Harness 装在别处，可以用环境变量 DSH_PROFILE_DIR 指定 profile 目录）")
        return
    if install:
        _sync_dsh_plugin_files()
        print(f"  已安装插件到 {DSH_PLUGIN_DIR}")
    touched_names = []
    need_mark_restored = not DSH_RESTORED.exists()
    for profile in existing:
        pkg_path = profile / "package.json"
        patch_path = profile / "cordis.patch.yml"
        link = profile / "node_modules/@local/dsh-plugin-crosspet"
        pkg = load_json(pkg_path)
        deps = pkg.setdefault("dependencies", {})
        use_bundle = dsh_uses_bundles(pkg)
        orig_patch = patch_path.read_text(encoding="utf-8") if patch_path.exists() else ""
        extra = dsh_item_extra(orig_patch)   # 用户在我们这一项里加的配置（officialProviders 等），重写时带回去（#55）
        patch = dsh_restore(dsh_strip(orig_patch), patch_path, mark_done=False)   # 先去掉旧的那几行（只去我们自己的）；找回要赶在下面备份删掉老备份之前
        write_patch = False
        kept_extra = False
        if install:
            deps[DSH_PLUGIN_NAME] = f"link:{DSH_PLUGIN_DIR.as_posix()}"
            link.parent.mkdir(parents=True, exist_ok=True)
            remove_link(link)
            make_link(link, DSH_PLUGIN_DIR)
            if use_bundle:
                bundles = pkg["dsh"]["profile"]["bundles"]
                if DSH_PLUGIN_NAME not in bundles:
                    bundles.append(DSH_PLUGIN_NAME)
                if extra:
                    # 迁移到 bundle 时将用户在旧 - insert 块里写的 config 保留为顶层 id-targeted override（#55）
                    patch = dsh_drop_empty_array(patch)
                    override_lines = ["- id: crosspet"] + [
                        (l[4:] if l.startswith("    ") else l.lstrip()) if l.strip() else ""
                        for l in extra
                    ]
                    patch = (patch.rstrip("\n") + "\n" if patch.strip() else "") + "\n".join(override_lines).rstrip("\n") + "\n"
                    kept_extra = True
                # 切到标准 bundle 时清理旧 cordis.patch.yml 条目，避免双实例挂载；若剥离后变空/纯注释则补 [] 防止 dsh 报错
                if patch != orig_patch:
                    patch = dsh_ensure_yaml_array(patch)
                    write_patch = patch != orig_patch
            else:
                block = DSH_BLOCK.replace(DSH_BLOCK_END, "".join(l + "\n" for l in extra) + DSH_BLOCK_END) if extra else DSH_BLOCK
                patch = dsh_drop_empty_array(patch).rstrip("\n") + "\n" + block
                kept_extra = bool(extra)
                write_patch = True
        else:
            deps.pop(DSH_PLUGIN_NAME, None)
            if use_bundle:
                pkg["dsh"]["profile"]["bundles"] = [b for b in pkg["dsh"]["profile"]["bundles"] if b != DSH_PLUGIN_NAME]
            remove_link(link)
            if use_bundle:
                if patch_path.exists() and patch != orig_patch:
                    patch = dsh_ensure_yaml_array(patch)
                    write_patch = patch != orig_patch
            else:
                patch = dsh_ensure_yaml_array(patch)   # 接入时去掉的 [] 放回去；空的、只剩注释的文件 Harness 也读不了
                write_patch = True
        backup(pkg_path)
        save_json(pkg_path, pkg)
        if write_patch:
            backup(patch_path)
            patch_path.write_text(patch, encoding="utf-8")
        mode_label = "bundle" if use_bundle else "patch"
        print(f"  已更新 {profile.name}（{mode_label}）：{pkg_path.name}" + (f" 和 {patch_path.name}" if write_patch else ""))
        if kept_extra:
            print("  保留了插件配置（config）里你自己加的设置")
        touched_names.append(profile.name)
    if need_mark_restored:
        _mark_dsh_restored()
    if not install:
        # 仅当所有 profile 都已卸载时才删除共享插件目录，避免误伤另一个仍接入的 profile
        still_used = [p for p in _discover_dsh_profiles() if p not in existing and dsh_is_installed(p)]
        if not still_used and DSH_PLUGIN_DIR.exists():
            shutil.rmtree(DSH_PLUGIN_DIR)
    has_web = "web" in touched_names
    has_non_web = any(n != "web" for n in touched_names)
    if has_web:
        print("  → Web 版：重启 dsh web 进程生效（已启用 patchReload: live 时部分改动会自动重载）")
    if has_non_web:
        if os.name == "nt":
            print("  → 桌面版：完全退出 DeepSeek Harness（包括任务栏右下角的托盘图标）再打开生效")
        else:
            print("  → 桌面版：完全退出（⌘Q）再打开 DeepSeek Harness 生效")


# ---- WorkBuddy（腾讯）----
# 桌面版里跑的是 CodeBuddy 的智能体，钩子格式和 Claude Code 一样，配置目录由安装包决定：
# 国际版 ~/.workbuddy-ai，国内版 ~/.workbuddy（专享版另有名字，可用 WORKBUDDY_CONFIG_DIR 指定）。
# 每条事件都带当前模型名，钩子脚本按它选角色（crosspet-hook.py workbuddy）
def workbuddy_dirs() -> list:
    env = os.environ.get("WORKBUDDY_CONFIG_DIR")
    dirs = [Path(env)] if env else [HOME / ".workbuddy-ai", HOME / ".workbuddy"]
    # 智能体真正用的目录里会有它自己的东西（下载的组件、记忆、人设文件）；只有 device-id、logs 的不算
    return [d for d in dirs if any((d / n).exists() for n in ("binaries", "memory", "SOUL.md"))]


def workbuddy(install: bool) -> None:
    dirs = workbuddy_dirs()
    if install:
        if not dirs:
            print("  没找到 WorkBuddy 的配置（~/.workbuddy-ai 或 ~/.workbuddy），请先安装并打开一次 WorkBuddy 再接入")
            return
        for d in dirs:
            merge_hooks(d / "settings.json", REPO / "integrations/workbuddy/hooks.json")
        print("  → 完全退出再打开 WorkBuddy 生效；用 GPT / Claude / Gemini / DeepSeek 时换成对应角色，其他模型由当前角色来演")
    else:
        for d in dirs:
            remove_hooks(d / "settings.json")


# ---- ZCode（智谱）----
# 钩子写在 ~/.zcode/cli/config.json 的 hooks 里，格式和 Claude Code 不同：要打开 hooks.enabled，
# 事件放在 hooks.events 下，命令和参数分开写（直接启动进程，不经过 shell，所以路径要写成绝对路径）。
# 模型名只在会话开始时给，钩子脚本按会话记住（crosspet-hook.py zcode）
ZCODE_HOME = HOME / ".zcode"
ZCODE_CONFIG = ZCODE_HOME / "cli/config.json"
ZCODE_FLAG = SUPPORT / "zcode-hooks-enabled-by-crosspet"   # 钩子总开关是 CrossPet 打开的：撤销时关回去
ZCODE_EVENTS = ("SessionStart", "UserPromptSubmit", "PreToolUse", "PermissionRequest", "PostToolUse", "PostToolUseFailure", "Stop")


def zcode_ours(group: dict) -> bool:
    return any(MARK in " ".join(map(str, [h.get("command", "")] + list(h.get("args", [])))) for h in group.get("hooks", []))


def zcode(install: bool) -> None:
    if install and not found(ZCODE_HOME, "ZCode", ("cli",)):
        return
    if not install and not ZCODE_CONFIG.exists():
        return
    data = load_json(ZCODE_CONFIG) if ZCODE_CONFIG.exists() else {}
    hooks = data.setdefault("hooks", {})
    events = hooks.setdefault("events", {})
    for ev in list(events):
        kept = [g for g in events[ev] if not zcode_ours(g)]
        if kept:
            events[ev] = kept
        else:
            del events[ev]
    if install:
        if os.name == "nt":
            SUPPORT.mkdir(parents=True, exist_ok=True)
            shutil.copy2(REPO / "integrations/crosspet-hook.py", SUPPORT / MARK)
            command = sys.executable
        else:
            command = "python3"
        hook = {"type": "process", "command": command, "args": [str(SUPPORT / MARK), "zcode"]}
        for ev in ZCODE_EVENTS:
            events.setdefault(ev, []).append({"hooks": [dict(hook)]})
        if hooks.get("enabled") is not True:
            SUPPORT.mkdir(parents=True, exist_ok=True)
            ZCODE_FLAG.write_text("1")
            hooks["enabled"] = True
    else:
        if ZCODE_FLAG.exists():   # 开关原本是关着的（或者没有）：还原。但你自己还有别的钩子时不关，免得把它们也停了
            if not events:
                hooks["enabled"] = False
            ZCODE_FLAG.unlink()
        if not events:
            hooks.pop("events", None)
        # 只剩 CrossPet 留下的东西（空的事件表、被我们关回去的开关）才整段拿掉；有别的设置一律保留
        if set(hooks) <= {"enabled"} and hooks.get("enabled") is not True:
            data.pop("hooks", None)
    if ZCODE_CONFIG.exists():
        backup(ZCODE_CONFIG)
    ZCODE_CONFIG.parent.mkdir(parents=True, exist_ok=True)
    save_json(ZCODE_CONFIG, data)
    print(f"  已更新 {ZCODE_CONFIG}")
    if install:
        print("  → 新开的 ZCode 会话生效；用 GLM 时换成 GLM 角色（还没装这个角色时由当前角色来演），用别家模型时换成对应角色")


def has_zcode() -> bool:
    try:
        return any(zcode_ours(g) for gs in load_json(ZCODE_CONFIG).get("hooks", {}).get("events", {}).values() for g in gs)
    except Exception:
        return False


# ---- Gemini CLI ----
GEMINI_SETTINGS = HOME / ".gemini/settings.json"


def gemini(install: bool) -> None:
    if install:
        if not found(GEMINI_SETTINGS.parent, "Gemini CLI", ("settings.json", "config")):
            return
        merge_hooks(GEMINI_SETTINGS, REPO / "integrations/gemini/hooks.json")
        print("  → 只对 Gemini CLI 有效；Gemini 桌面 App 没有钩子接口")
    else:
        remove_hooks(GEMINI_SETTINGS)


# ---- Qwen Code（阿里）----
# 用户设置在 ~/.qwen/settings.json，钩子写在里面的 hooks 字段：格式和 Claude Code 一样
#（要写 type: "command"，matcher 支持 "*" / ".*"），不是它上游 Gemini CLI 的那套。
# timeout 的单位也跟着 Claude Code 是「秒」：Gemini CLI 模板里那个 5000 在这里会被当成毫秒兼容值。
# 没有能把 ~/.qwen 整体挪走的环境变量（只有 QWEN_CODE_SYSTEM_SETTINGS_PATH 这类系统级路径），所以按默认位置找。
QWEN_SETTINGS = HOME / ".qwen/settings.json"


def qwen(install: bool) -> None:
    if install:
        if not found(QWEN_SETTINGS.parent, "Qwen Code", ("settings.json",)):
            return
        merge_hooks(QWEN_SETTINGS, REPO / "integrations/qwen/hooks.json")
        print("  → 新开的 Qwen Code 会话生效（钩子在会话开始时读配置）")
    else:
        remove_hooks(QWEN_SETTINGS)


# ---- Qoder CN ----
# 个人设置在 ~/.qoder-cn/settings.json，钩子写在里面的 hooks 字段：格式和 Claude Code 一样
#（type: "command"，matcher 空或 "*" 匹配全部，也支持正则）。
# 用户配置目录可用 QODERCN_CONFIG_DIR 挪走；~/.qoder 是国际版的（桌面版和命令行共用 settings.json，同一套钩子）。
# 接入时只写装过的那个，撤销时两个都清。里面只有 skills 不算装过：给各家 AI 统一装技能的工具会凭空建这个文件夹
QODER_HOMES = (HOME / ".qoder-cn", HOME / ".qoder")


def qoder_dirs() -> list:
    env = os.environ.get("QODERCN_CONFIG_DIR")
    return [Path(env)] if env else list(QODER_HOMES)


def qoder(install: bool) -> None:
    dirs = qoder_dirs()
    if install:
        dirs = [d for d in dirs if found(d, "Qoder", ("settings.json", "skills"), quiet=True)]
        if not dirs:
            print("  没找到 Qoder 的配置（~/.qoder 或 ~/.qoder-cn），请先安装并打开一次 Qoder 再接入")
            return
        for d in dirs:
            merge_hooks(d / "settings.json", REPO / "integrations/qoder/hooks.json")
        print("  → 新开的 Qoder 对话生效，桌面版和命令行都有效；没反应就完全退出 Qoder 再打开")
    else:
        for d in dirs:
            remove_hooks(d / "settings.json")

# ---- MiniMax Code（桌面版）----
# 用户级钩子在 <数据目录>/hooks.json，数据目录默认 ~/.minimax（MiniMax Code 设置里可以挪走，挪走的暂不支持）。
# 格式和 Claude Code 一样，但顶层要有 "enabled": true 才跑（是总开关，MiniMax Code 设置 → Hooks 里也能开关）；不用另外信任。
# 命令在 macOS 上用 sh 跑，Windows 上用 cmd 跑（和 Antigravity 一样要多包一层引号）。工具名是它自己的（bash、read、write……），
# 事件里带当前模型名：按模型选角色，默认由 MiniMax 来演（crosspet-hook.py minimax）
MINIMAX_HOME = HOME / ".minimax"
MINIMAX_HOOKS = MINIMAX_HOME / "hooks.json"


def minimax(install: bool) -> None:
    if install:
        if not found(MINIMAX_HOME, "MiniMax Code", ("hooks.json",)):
            return
        data = load_json(MINIMAX_HOOKS)
        hooks = data.setdefault("hooks", {})
        for event in list(hooks):
            kept = without_ours(hooks[event])
            if kept:
                hooks[event] = kept
            else:
                del hooks[event]
        template = load_template(REPO / "integrations/minimax/hooks.json", via_cmd=True)
        for event, groups in template["hooks"].items():
            hooks[event] = hooks.get(event, []) + groups
        # 总开关：文件里还没有就打开；你在 MiniMax Code 里明确关掉过（false）就不动，提醒一句
        off = data.get("enabled") is False
        if "enabled" not in data:
            data["enabled"] = True
        backup(MINIMAX_HOOKS)
        save_json(MINIMAX_HOOKS, data)
        print(f"  已写入 {MINIMAX_HOOKS}")
        if off:
            print("  → 你在 MiniMax Code 里关掉了钩子总开关：要在它的设置 → Hooks 里打开才会生效")
        print("  → 新开的 MiniMax Code 对话生效；默认由 MiniMax 来演")
    elif MINIMAX_HOOKS.exists():
        # 不用 remove_hooks：它在没有钩子时会删掉 "hooks" 字段，MiniMax Code 要求这个字段一直在，不然整份配置报错
        data = load_json(MINIMAX_HOOKS)
        hooks = data.get("hooks", {})
        changed = False
        for event in list(hooks):
            kept = without_ours(hooks[event])
            if kept != hooks[event]:
                changed = True
                if kept:
                    hooks[event] = kept
                else:
                    del hooks[event]
        if changed:
            data["hooks"] = hooks
            backup(MINIMAX_HOOKS)
            save_json(MINIMAX_HOOKS, data)
            print(f"  已从 {MINIMAX_HOOKS} 移除 CrossPet 钩子")


def has_minimax() -> bool:
    return has_hooks(MINIMAX_HOOKS)


# ---- TRAE（字节）----
# 全局钩子在 <配置目录>/hooks.json：国内版 ~/.trae-cn，国际版 ~/.trae（国际版没实测）。格式和 Claude Code 一样，外面多一个 "version": 1。
# 钩子默认不跑：要在 TRAE 设置 → Hooks 里打开「已配置的 Hooks」。命令默认在沙箱里跑，能写 /tmp。
# 事件里没有模型名，钩子脚本默认由豆包来演（crosspet-hook.py trae）
TRAE_HOMES = (HOME / ".trae-cn", HOME / ".trae")


def trae_dirs() -> list:
    # 打开过一次 TRAE 才会有 argv.json（~/.trae 里可能只有别的工具装的 skills）
    return [d for d in TRAE_HOMES if (d / "argv.json").exists()]


def trae(install: bool) -> None:
    dirs = trae_dirs()
    if install:
        if not dirs:
            print("  没找到 TRAE 的配置（~/.trae-cn 或 ~/.trae），请先安装并打开一次 TRAE 再接入")
            return
        for d in dirs:
            merge_hooks(d / "hooks.json", REPO / "integrations/trae/hooks.json")
            data = load_json(d / "hooks.json")
            if "version" not in data:
                save_json(d / "hooks.json", {"version": 1, **data})
        print("  → 还要在 TRAE 设置 → Hooks 里打开「已配置的 Hooks」，然后新开对话生效；默认由豆包来演")
        if os.name == "nt":   # 沙箱只许写临时目录，钩子一碰 %LOCALAPPDATA%\CrossPet\state 就被拦（#61）
            print("  → Windows 上还要把 TRAE「设置 → Hooks → Hooks 命令运行方式」改成不用沙箱，\n"
                  "    或在「设置 → 对话流 → 自定义沙箱配置」里允许读写 %LOCALAPPDATA%\\CrossPet\\state")
    else:
        for d in TRAE_HOMES:
            f = d / "hooks.json"
            remove_hooks(f)
            if f.exists() and load_json(f) == {"version": 1}:   # 只剩 CrossPet 写的空壳：删掉（改之前已经备份过）
                f.unlink()


def has_trae() -> bool:
    return any(has_hooks(d / "hooks.json") for d in trae_dirs())


# ---- Kimi Code（月之暗面）----
# 配置在 ~/.kimi-code/config.toml（可用 KIMI_CODE_HOME 挪走），钩子是 [[hooks]] 表：只认 event / matcher / command / timeout 四个字段，
# 多一个字段整个配置文件都读不进去。事件名、stdin 里的字段和 Claude Code 一样（tool_name、tool_input、session_id……）；
# 模型名只在 SessionStart 里给，之后按会话 id 查（钩子把 kimi 当多模型宿主，默认演 Kimi）。
# 只看不拦的事件不等钩子跑完（fire and forget），所以不拖慢它；能拦的三个（PreToolUse、Stop、UserPromptSubmit）钩子退出码 0 = 放行。
# TOML 没有现成的库能原样保留注释和格式，所以 CrossPet 的条目整段写在两行标记之间，撤销时按标记删掉这一段。
# Kimi 客户端（桌面 App）没有会员时在云端干活，本机不触发钩子；只靠「切到 Kimi 客户端时换成她」（character.json 的 apps）。
KIMI_HOME = Path(os.environ.get("KIMI_CODE_HOME") or HOME / ".kimi-code")
KIMI_CONFIG = KIMI_HOME / "config.toml"
KIMI_BLOCK_START = "# >>> CrossPet 桌宠（crosspet-hook.py）：撤销接入时会删掉这一段 >>>"
KIMI_BLOCK_END = "# <<< CrossPet <<<"
KIMI_EVENTS = ("SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PostToolUseFailure",
               "PermissionRequest", "PermissionResult", "Stop", "StopFailure", "Interrupt",
               "PreCompact", "PostCompact", "SubagentStart", "SubagentStop", "SessionEnd")


def kimi_command() -> str:
    if os.name != "nt" and not sys.platform.startswith("linux"):
        return 'python3 "$HOME/Library/Application Support/CrossPet/crosspet-hook.py" kimi'
    SUPPORT.mkdir(parents=True, exist_ok=True)
    shutil.copy2(REPO / "integrations/crosspet-hook.py", SUPPORT / MARK)
    if os.name != "nt":
        return f"{shlex.quote(sys.executable)} {shlex.quote(str(SUPPORT / MARK))} kimi"
    return f"{win_arg(Path(sys.executable))} {win_arg(SUPPORT / MARK)} kimi"


def kimi_strip(text: str) -> str:
    """去掉 CrossPet 的那一段（含标记）。标记被人删掉、只剩条目的：按 [[hooks]] 表逐个看，命令里有 crosspet-hook.py 的也去掉"""
    out, skip = [], False
    for line in text.splitlines(keepends=True):
        if line.strip() == KIMI_BLOCK_START:
            skip = True
            continue
        if skip:
            if line.strip() == KIMI_BLOCK_END:
                skip = False
            continue
        out.append(line)
    text = "".join(out)
    # 没有标记的零散条目：一个 [[hooks]] 表到下一个表头为止
    parts = re.split(r"(?m)^(?=\s*\[)", text)
    return "".join(part for part in parts if not (re.match(r"\s*\[\[hooks\]\]", part) and MARK in part))


def toml_str(value: str) -> str:
    """TOML 字符串：没有单引号就用字面量（反斜杠、双引号原样），有的话用普通字符串转义"""
    if "'" not in value:
        return f"'{value}'"
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'


def has_kimi() -> bool:
    try:
        return MARK in KIMI_CONFIG.read_text(encoding="utf-8")
    except OSError:
        return False


def kimi(install: bool) -> None:
    if install:
        if not found(KIMI_HOME, "Kimi Code", ("config.toml",)):
            return
        text = KIMI_CONFIG.read_text(encoding="utf-8") if KIMI_CONFIG.exists() else ""
        cmd = toml_str(kimi_command())
        lines = [KIMI_BLOCK_START]
        for event in KIMI_EVENTS:
            lines += ["[[hooks]]", f'event = "{event}"', f"command = {cmd}", "timeout = 5", ""]
        lines[-1] = KIMI_BLOCK_END
        body = kimi_strip(text)
        backup(KIMI_CONFIG)
        KIMI_CONFIG.write_text((body.rstrip() + "\n\n" if body.strip() else "") + "\n".join(lines) + "\n", encoding="utf-8")
        print(f"  已写入 {KIMI_CONFIG}")
        print("  → 新开的 Kimi Code 会话生效；Kimi 客户端没有会员时在云端干活，不会触发钩子")
    elif KIMI_CONFIG.exists():
        text = KIMI_CONFIG.read_text(encoding="utf-8")
        body = kimi_strip(text)
        if body != text:
            backup(KIMI_CONFIG)
            KIMI_CONFIG.write_text(body.rstrip() + "\n" if body.strip() else "", encoding="utf-8")
            print(f"  已从 {KIMI_CONFIG} 移除 CrossPet 钩子")


# ---- Grok Build（xAI）----
# 个人钩子放 ~/.grok/hooks/*.json，格式和 Claude Code 一样（matcher 组 + type: "command"，timeout 单位是秒）。
# CrossPet 单独占一个文件 crosspet.json：接入就写这个文件，撤销就删掉，不碰用户自己的钩子文件。
# 它也会读 ~/.claude/settings.json 的钩子：钩子脚本看到 GROK_HOOK_EVENT 时会把那边触发的丢掉（见 crosspet-hook.py）。
# 新文件夹第一次用要先「信任」（/hooks-trust），之前个人钩子也不跑；grok -p 无界面运行时当作已信任
GROK_HOME = Path(os.environ.get("GROK_HOME") or HOME / ".grok")
GROK_HOOKS = GROK_HOME / "hooks" / "crosspet.json"


def grok(install: bool) -> None:
    if install:
        if not found(GROK_HOME, "Grok Build", ("hooks",)):
            return
        if GROK_HOOKS.exists():
            backup(GROK_HOOKS)
        save_json(GROK_HOOKS, load_template(REPO / "integrations/grok/hooks.json"))
        print(f"  已写入 {GROK_HOOKS}")
        print("  → 新开的 Grok Build 会话生效；在一个文件夹里第一次用时，要先在 Grok 里用 /hooks-trust 信任这个文件夹")
    elif GROK_HOOKS.exists():
        GROK_HOOKS.unlink()
        print(f"  已删除 {GROK_HOOKS}")


def has_grok() -> bool:
    try:
        return MARK in GROK_HOOKS.read_text(encoding="utf-8")
    except OSError:
        return False


# ---- Antigravity ----
# 它的 hooks.json 是「名字 → 各事件」的格式，CrossPet 只占 "crosspet" 这一项
ANTIGRAVITY_HOOKS = HOME / ".gemini/config/hooks.json"


def antigravity_homes() -> tuple[Path, Path]:
    base = ANTIGRAVITY_HOOKS.parent.parent
    return (base / "antigravity", base / "antigravity-cli")


def agy_cli_path(is_win: bool | None = None) -> str | None:
    win = (os.name == "nt") if is_win is None else is_win
    exe = "agy.exe" if win else "agy"
    which = shutil.which("agy")
    if which:
        return which
    cands = [
        HOME / ".local/bin" / exe,
        HOME / ".gemini/antigravity-cli/bin" / exe,
    ]
    if win:
        local = Path(os.environ.get("LOCALAPPDATA") or (HOME / "AppData/Local"))
        cands.append(local / "agy/bin" / exe)
        cands.append(local / "Programs/antigravity-cli" / exe)
    else:
        cands.extend((Path("/opt/homebrew/bin/agy"), Path("/usr/local/bin/agy")))
    for p in cands:
        if p.is_file():
            return str(p)
    return None


def t3code_antigravity_hooks() -> list:
    """T3 Code 里的 Antigravity 用它自己给的配置目录（agy --gemini-dir <数据目录>/userdata/providers/antigravity/<实例>），
    不读 ~/.gemini，每个实例都要单独写一份（#88）。只认已经建好的实例；以后新建的，要再点一次接入"""
    base = Path(os.environ.get("T3CODE_HOME") or HOME / ".t3") / "userdata/providers/antigravity"
    return [d / "config/hooks.json" for d in sorted(base.glob("*")) if d.is_dir()]


def antigravity_file(path: Path, install: bool) -> bool:
    """在一份 hooks.json 里写上 / 去掉 "crosspet" 这一项；没东西可去掉时返回 False"""
    data = load_json(path)
    if install:
        data.update(load_template(REPO / "integrations/antigravity/hooks.json", via_cmd=True))
    elif data.pop("crosspet", None) is None:
        return False
    backup(path)
    save_json(path, data)
    print(f"  已更新 {path}")
    return True


def antigravity(install: bool) -> None:
    # Antigravity 桌面版第一次打开时会建 ~/.gemini/antigravity，Antigravity CLI 会建 ~/.gemini/antigravity-cli
    usual = any(found(d, "Antigravity", quiet=True) for d in antigravity_homes())
    t3 = t3code_antigravity_hooks()
    if install and not usual and not t3:
        print("  没找到 Antigravity 的配置目录（~/.gemini/antigravity 或 ~/.gemini/antigravity-cli），请先安装并打开一次 Antigravity 或运行一次 agy 再接入")
        return
    if usual if install else ANTIGRAVITY_HOOKS.exists():
        antigravity_file(ANTIGRAVITY_HOOKS, install)
    for path in t3:
        try:
            antigravity_file(path, install)
        except (OSError, ValueError, AttributeError) as e:   # 一份写坏了不耽误别的
            print(f"  T3 Code 的这一份没{'接上' if install else '撤掉'}：{path}（{e}）")
    if install:
        print("  → 重开 Antigravity 生效；桌面版和 Antigravity CLI 都有效" + ("，T3 Code 里要新开一个对话" if t3 else ""))


def has_antigravity_hook(path: Path) -> bool:
    try:
        return "crosspet" in load_json(path)
    except Exception:
        return False


def has_antigravity() -> bool:
    return any(has_antigravity_hook(p) for p in [ANTIGRAVITY_HOOKS, *t3code_antigravity_hooks()])


# ---- Hermes Agent（Nous Research）----
# 用 Hermes 的 Python 插件（不是 config.yaml 里的 shell 钩子：那个每条命令第一次都要你点同意，网关里还不生效）。
# 插件放在 <HERMES_HOME>/plugins/crosspet/，要写进 config.yaml 的 plugins.enabled 才会加载：
# 有 hermes 命令就用 `hermes plugins enable crosspet`，没有就小心地改文本（看不懂的写法不动，提示你手动开）
HERMES_HOME = Path(os.environ.get("HERMES_HOME") or (str(Path(os.environ.get("LOCALAPPDATA", str(HOME / "AppData/Local"))) / "hermes") if os.name == "nt" else str(HOME / ".hermes")))
HERMES_PLUGIN = HERMES_HOME / "plugins/crosspet"
HERMES_CONFIG = HERMES_HOME / "config.yaml"


def hermes_cli():
    for c in (shutil.which("hermes"), HOME / ".local/bin/hermes", HERMES_HOME / "hermes-agent/venv/bin/hermes",
              HERMES_HOME / "hermes-agent/venv/Scripts/hermes.exe"):
        if c and Path(c).exists():
            return str(c)
    return None


def hermes_enabled_edit(enable: bool) -> bool:
    """在 config.yaml 的 plugins.enabled 里加上 / 去掉 crosspet。只认常见写法，认不出返回 False"""
    text = HERMES_CONFIG.read_text(encoding="utf-8") if HERMES_CONFIG.exists() else ""
    lines = [("plugins:" if re.match(r"^plugins:\s*\{\s*\}\s*$", l) else l) for l in text.splitlines()]   # plugins: {} 当成空的一段
    top = next((i for i, l in enumerate(lines) if re.match(r"^plugins:\s*(#.*)?$", l)), None)
    if top is None:
        if re.search(r"^plugins:", text, re.M):
            return False   # plugins: 后面跟着行内写法，不碰
        if enable:
            lines += ["plugins:", "  enabled:", "    - crosspet"]
    else:
        end = next((i for i in range(top + 1, len(lines)) if lines[i].strip() and not lines[i].startswith((" ", "\t", "#"))), len(lines))
        en = next((i for i in range(top + 1, end) if re.match(r"^\s+enabled:", lines[i])), None)
        if en is None:
            if enable:
                lines[top + 1:top + 1] = ["  enabled:", "    - crosspet"]
        else:
            m = re.match(r"^(\s+)enabled:\s*(.*?)\s*(#.*)?$", lines[en])
            rest = m.group(2)
            if rest in ("", "[]"):
                items_end = next((i for i in range(en + 1, end) if lines[i].strip() and not re.match(r"^\s+-\s", lines[i])), end)
                items = [i for i in range(en + 1, items_end) if re.match(r"^\s+-\s*['\"]?crosspet['\"]?\s*$", lines[i])]
                if enable and not items:
                    indent = re.match(r"^(\s*)", lines[en + 1]).group(1) if en + 1 < items_end else m.group(1) + "  "
                    lines[en] = f"{m.group(1)}enabled:"
                    lines.insert(en + 1, f"{indent}- crosspet")
                if not enable and items:
                    for i in reversed(items):
                        del lines[i]
                    if not any(re.match(r"^\s+-\s", lines[i]) for i in range(en + 1, min(items_end - len(items), len(lines)))):
                        lines[en] = f"{m.group(1)}enabled: []"   # 删空了：写成空列表
            else:
                return False   # enabled: [a, b] 这类行内写法，不碰
    new = "\n".join(lines) + "\n"
    if new != (text if text.endswith("\n") else text + "\n"):
        backup(HERMES_CONFIG)
        HERMES_CONFIG.parent.mkdir(parents=True, exist_ok=True)
        HERMES_CONFIG.write_text(new, encoding="utf-8")
    return True


def hermes(install: bool) -> None:
    if install and not found(HERMES_HOME, "Hermes Agent"):
        return
    cli = hermes_cli()
    if install:
        if os.name == "nt":
            SUPPORT.mkdir(parents=True, exist_ok=True)
            shutil.copy2(REPO / "integrations/crosspet-hook.py", SUPPORT / MARK)
        if HERMES_PLUGIN.exists():
            shutil.rmtree(HERMES_PLUGIN)
        shutil.copytree(REPO / "integrations/hermes/crosspet", HERMES_PLUGIN, ignore=shutil.ignore_patterns("__pycache__"))
        save_json(HERMES_PLUGIN / "crosspet.json", {"hook": str(SUPPORT / MARK)})
        print(f"  已装插件到 {HERMES_PLUGIN}")
    ok = False
    if cli:
        import subprocess
        try:
            r = subprocess.run([cli, "plugins", "enable" if install else "disable", "crosspet"], capture_output=True, text=True, timeout=60)
            ok = r.returncode == 0
        except Exception:
            ok = False
    if not ok:
        ok = hermes_enabled_edit(install)
    if not install and HERMES_PLUGIN.exists():
        shutil.rmtree(HERMES_PLUGIN)
        print(f"  已删除 {HERMES_PLUGIN}")
    if install:
        if ok:
            print(f"  已在 {HERMES_CONFIG} 里启用插件 crosspet → 新开的 Hermes 会话生效，按当前模型换角色。认不出的模型默认由当前角色来演")
        else:
            print("  ！没能自动启用插件，请运行一次：hermes plugins enable crosspet")


def has_hermes() -> bool:
    return HERMES_PLUGIN.is_dir() and (HERMES_PLUGIN / "plugin.yaml").exists()


# ---- OpenCode ----
# V2 自动发现全局 plugins 目录里的单个 JS 文件，不用改 opencode.json；插件通过 setup() 注册。
OPENCODE_HOME = Path(os.environ.get("OPENCODE_CONFIG_DIR") or HOME / ".config" / "opencode")
OPENCODE_PLUGIN = OPENCODE_HOME / "plugins" / "crosspet.js"
OPENCODE_MARK = "CrossPet × OpenCode"


def has_opencode() -> bool:
    try:
        return OPENCODE_MARK in OPENCODE_PLUGIN.read_text(encoding="utf-8")
    except Exception:
        return False


def opencode(install: bool) -> None:
    if install:
        if not found(OPENCODE_HOME, "OpenCode"):
            return
        OPENCODE_PLUGIN.parent.mkdir(parents=True, exist_ok=True)
        backup(OPENCODE_PLUGIN)
        shutil.copy2(REPO / "integrations/opencode/crosspet.js", OPENCODE_PLUGIN)
        print(f"  已装插件到 {OPENCODE_PLUGIN}")
        print("  → 重开 OpenCode 生效；V2 也可以重载插件或运行 opencode service restart；按当前模型换角色")
    elif has_opencode():
        backup(OPENCODE_PLUGIN)
        OPENCODE_PLUGIN.unlink()
        print(f"  已删除 {OPENCODE_PLUGIN}")


# ---- Cursor ----
# Cursor 的 hooks.json 是扁平的：每个事件直接是命令数组，不是 Codex / Claude 那种 {hooks:[...]} 分组。
CURSOR_MARK = "crosspet-cursor-bridge.py"
CURSOR_HOOKS = HOME / ".cursor" / "hooks.json"


def load_cursor_template() -> dict:
    data = load_json(REPO / "integrations/cursor/hooks.json")
    SUPPORT.mkdir(parents=True, exist_ok=True)
    shutil.copy2(REPO / "integrations/cursor/crosspet-cursor-bridge.py", SUPPORT / "crosspet-cursor-bridge.py")
    if os.name != "nt" and not sys.platform.startswith("linux"):
        return data
    original = 'python3 "$HOME/Library/Application Support/CrossPet/crosspet-cursor-bridge.py"'
    if os.name != "nt":
        prefix = f"{shlex.quote(sys.executable)} {shlex.quote(str(SUPPORT / 'crosspet-cursor-bridge.py'))}"
    else:
        prefix = f"{win_arg(Path(sys.executable))} {win_arg(SUPPORT / 'crosspet-cursor-bridge.py')}"

    def command(value: str) -> str:
        if isinstance(value, str) and value.startswith(original):
            return prefix + value[len(original):]
        return value

    def adapt(obj):
        if isinstance(obj, dict):
            return {key: command(value) if key == "command" else adapt(value) for key, value in obj.items()}
        if isinstance(obj, list):
            return [adapt(item) for item in obj]
        return obj
    return adapt(data)


def cursor_ours(entry) -> bool:
    return isinstance(entry, dict) and CURSOR_MARK in str(entry.get("command", ""))


def cursor_character(entry):
    """Read only our optional final character argument; do not execute a shell command.
    没写角色参数（默认）返回空串：认不出的模型由当前角色来演"""
    match = re.search(r'''crosspet-cursor-bridge\.py["']?(?:\s+(?:"([\w-]+)"|'([\w-]+)'|([\w-]+)))?\s*$''',
                      str(entry.get("command", "")))
    return next((arg for arg in match.groups() if arg is not None), "") if match else None


def merge_cursor_hooks(target: Path) -> bool:
    data = load_json(target)
    if not isinstance(data, dict) or not isinstance(data.setdefault("hooks", {}), dict):
        print(f"  ！{target} 不是 Cursor 的钩子格式（顶层要是 {{\"hooks\": {{...}}}}），没有改")
        return False
    data.setdefault("version", 1)
    hooks = data["hooks"]
    old = [entry for entries in hooks.values() if isinstance(entries, list) for entry in entries if cursor_ours(entry)]
    roles = {cursor_character(entry) for entry in old}
    if None in roles or len(roles) > 1:
        print(f"  ！{target} 的 CrossPet 角色参数不一致或命令格式无法识别，保留原配置；请先统一桥接命令末尾的角色 id 后再更新")
        return False
    character = next(iter(roles), "")
    # 先检查新模板会使用的事件，避免发现旧的分组格式时只更新了一半。
    template_events = load_json(REPO / "integrations/cursor/hooks.json")["hooks"]
    for event in template_events:
        current = hooks.get(event, [])
        if not isinstance(current, list) or any(isinstance(entry, dict) and "hooks" in entry and "command" not in entry for entry in current):
            print(f"  ！{target} 的 {event} 不是 Cursor 的钩子格式，保留原配置")
            return False
    # 退役事件也清理，只移除本桥条目；第三方命令及其它设置原样留下。
    for event in list(hooks):
        current = hooks[event]
        if not isinstance(current, list):
            continue
        kept = [entry for entry in current if not cursor_ours(entry)]
        if kept or kept == current:
            hooks[event] = kept
        else:
            del hooks[event]
    for event, entries in load_cursor_template()["hooks"].items():
        for entry in entries:
            if character:
                entry["command"] += " " + character
        hooks[event] = hooks.get(event, []) + entries
    backup(target)
    save_json(target, data)
    print(f"  已写入 {target}")
    return True


def remove_cursor_hooks(target: Path) -> None:
    if not target.exists():
        return
    data = load_json(target)
    hooks = data.get("hooks") if isinstance(data, dict) else None
    if not isinstance(hooks, dict):
        return
    changed = False
    for event in list(hooks):
        current = hooks.get(event)
        if not isinstance(current, list):
            continue
        kept = [entry for entry in current if not cursor_ours(entry)]
        if kept != current:
            changed = True
            if kept:
                hooks[event] = kept
            else:
                del hooks[event]
    if changed:
        backup(target)
        save_json(target, data)
        print(f"  已从 {target} 移除 CrossPet 钩子")


def has_cursor() -> bool:
    try:
        hooks = load_json(CURSOR_HOOKS).get("hooks", {})
    except Exception:
        return False
    if not isinstance(hooks, dict):
        return False
    return any(cursor_ours(entry) for entries in hooks.values() if isinstance(entries, list) for entry in entries)


def cursor(install: bool) -> None:
    if install:
        if not found(CURSOR_HOOKS.parent, "Cursor", ("hooks.json",)):
            return
        if merge_cursor_hooks(CURSOR_HOOKS):
            print("  → 新开的 Cursor 对话生效。按当前模型换角色，认不出的由当前角色来演；更新保留已有角色 id")
    else:
        remove_cursor_hooks(CURSOR_HOOKS)


# ---- CC GUI（官方插件 SDK 的统一生命周期，不依赖各 CLI 是否提供 hooks）----
# 便携版可用 CROSSPET_CCGUI_HOME 指向 portable-data.json 的 appHome。
CCGUI_HOME = Path(os.environ.get("CROSSPET_CCGUI_HOME") or HOME / ".ccgui-next")


@contextlib.contextmanager
def ccgui_lock():
    """和宿主的 plugins.json.lock 使用同一把内核锁，防止覆盖并发的插件设置。"""
    with (CCGUI_HOME / "plugins.json.lock").open("a+b") as lock:
        if os.name == "nt":
            import msvcrt
            deadline = time.monotonic() + 5
            while True:
                try:
                    lock.seek(0)
                    msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
                    break
                except OSError:
                    if time.monotonic() >= deadline:
                        raise TimeoutError("CC GUI 正在保存插件设置，请稍后重试")
                    time.sleep(.05)
        else:
            import fcntl
            fcntl.flock(lock, fcntl.LOCK_EX)
        try:
            yield
        finally:
            if os.name == "nt":
                lock.seek(0)
                msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)


def ccgui_atomic(path: Path, text: str):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        tmp.write_text(text, encoding="utf-8")
        tmp.replace(path)
    finally:
        with contextlib.suppress(OSError):
            tmp.unlink()


def has_ccgui() -> bool:
    try:
        record = load_json(CCGUI_HOME / "plugins.json").get("plugins", {}).get("crosspet", {})
        return bool(record.get("enabled") and not record.get("quarantined")
                    and (CCGUI_HOME / "plugins/crosspet/main.js").is_file()
                    and (SUPPORT / "ccgui-bridge.json").is_file())
    except (OSError, ValueError, AttributeError):
        return False


def existing_ccgui_token(marker: Path):
    try:
        saved = json.loads(marker.read_text(encoding="utf-8"))
        token = saved.get("token") if isinstance(saved, dict) else None
        if isinstance(token, str) and token:
            return token
    except (OSError, ValueError):
        pass
    return None


def ccgui(install: bool) -> None:
    registry = CCGUI_HOME / "plugins.json"
    if install:
        if not found(CCGUI_HOME, "CC GUI", ("plugins", "plugins.json", "plugins.json.lock")):
            return
    elif not registry.exists():
        return
    with ccgui_lock():
        data = load_json(registry)  # 无法解析时保留原文件，不用空配置覆盖。
        plugins = data.setdefault("plugins", {})
        marker = SUPPORT / "ccgui-bridge.json"
        if install:
            manifest = load_json(REPO / "integrations/ccgui/manifest.json")
            manifest["permissions"][-1] = "exec:powershell" if os.name == "nt" else "exec:python3"
            SUPPORT.mkdir(parents=True, exist_ok=True)
            shutil.copy2(REPO / "integrations/crosspet-hook.py", SUPPORT / MARK)
            config = {"windows": os.name == "nt", "python": sys.executable,
                      "hook": str(SUPPORT / MARK), "data": str(SUPPORT), "state": str(STATE_DIR),
                      "token": existing_ccgui_token(marker) or uuid.uuid4().hex}
            plugin = CCGUI_HOME / "plugins/crosspet"
            source = (REPO / "integrations/ccgui/main.js").read_text(encoding="utf-8")
            for name, content in (("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2)),
                                  ("main.js", source.replace("const CONFIG = null", "const CONFIG = " + json.dumps(config, ensure_ascii=False), 1))):
                backup(plugin / name)
                ccgui_atomic(plugin / name, content + "\n")
            plugins["crosspet"] = {"version": manifest["version"], "enabled": True, "source": "local",
                                   "permissions": manifest["permissions"], "quarantined": False,
                                   "lastError": None, "installedAt": int(time.time())}
            backup(marker)
            ccgui_atomic(marker, json.dumps({"token": config["token"]}))
            print(f"  已安装 CC GUI 桥接插件到 {plugin}")
            print("  → 完全退出再打开 CC GUI 后生效。所有 CLI 共用这份接入，不用逐个接；按当前模型换角色")
        else:
            if "crosspet" not in plugins:
                return
            # 先撤销桥接令牌：已在运行的旧插件、排队的事件也不能再写桌宠状态。
            backup(marker)
            marker.unlink(missing_ok=True)
            del plugins["crosspet"]
            print("  已撤销 CC GUI 桥接；其他插件和 CLI 配置不变")
        backup(registry)
        ccgui_atomic(registry, json.dumps(data, ensure_ascii=False, indent=2) + "\n")


TARGETS = {"claude-hooks": claude_hooks, 
           "claude-mod": claude_mod, 
           "codex": codex, 
           "deepseek": deepseek, 
           "gemini": gemini, 
           "antigravity": antigravity, 
           "workbuddy": workbuddy, 
           "zcode": zcode, 
           "hermes": hermes, 
           "qwen": qwen, 
           "qoder": qoder,
           "kimi": kimi, 
           "cursor": cursor, 
           "grok": grok, 
           "opencode": opencode, 
           "trae": trae, 
           "ccgui": ccgui,
           "minimax": minimax}


def has_hooks(p: Path) -> bool:
    try:
        return any(ours(g) for gs in load_json(p).get("hooks", {}).values() for g in gs)
    except Exception:
        return False


def installed() -> list:
    # 只算这个 AI 真装过的：旧版接入工具在没装的电脑上凭空建过配置，那些不算「已接入」
    claude = found(CLAUDE_HOME, "", CLAUDE_OURS, quiet=True)
    result = []
    if claude and has_hooks(CLAUDE_SETTINGS): result.append("claude-hooks")
    if claude and claude_mod_ok(): result.append("claude-mod")
    if has_hooks(CODEX_HOOKS) and found(CODEX_HOOKS.parent, "", ("hooks.json",), quiet=True): result.append("codex")
    if has_deepseek(): result.append("deepseek")
    if has_hooks(GEMINI_SETTINGS) and found(GEMINI_SETTINGS.parent, "", ("settings.json", "config"), quiet=True): result.append("gemini")
    if has_antigravity() and (t3code_antigravity_hooks() or any(d.is_dir() for d in antigravity_homes())): result.append("antigravity")
    if any(has_hooks(d / "settings.json") for d in workbuddy_dirs()): result.append("workbuddy")
    if has_zcode() and found(ZCODE_HOME, "", ("cli",), quiet=True): result.append("zcode")
    if has_hermes(): result.append("hermes")
    if has_hooks(QWEN_SETTINGS) and found(QWEN_SETTINGS.parent, "", ("settings.json",), quiet=True): result.append("qwen")
    if any(has_hooks(d / "settings.json") for d in qoder_dirs()) and any(found(d, "", ("settings.json",), quiet=True) for d in qoder_dirs()): result.append("qoder")
    if has_cursor() and found(CURSOR_HOOKS.parent, "", ("hooks.json",), quiet=True): result.append("cursor")
    if has_grok(): result.append("grok")
    if has_kimi() and found(KIMI_HOME, "", ("config.toml",), quiet=True): result.append("kimi")
    if has_opencode(): result.append("opencode")
    if has_trae(): result.append("trae")
    if has_ccgui(): result.append("ccgui")
    if has_minimax() and found(MINIMAX_HOME, "", ("hooks.json",), quiet=True): result.append("minimax")
    return result


# ---- 诊断（反馈时附带）----
# 一次把能想到的接入信息都列出来，不用遇到一个问题再加一项：每个 AI 的配置在哪、在不在、CrossPet 的条目在不在、
# 最近一次收到它的消息是什么时候、相关的环境变量、Codex 可能在 WSL 里 / CODEX_HOME 只在终端里设了……
# 只有路径、有没有、时间和版本号，不读对话、不带任何 Key / 令牌（用户目录换成 ~）
STATE_DIR = Path(os.environ.get("CROSSPET_STATE_DIR") or (str(SUPPORT / "state") if os.name == "nt" else "/tmp/crosspet"))


def _plugin_version(path: Path):
    try:
        return re.search(r'PLUGIN_VERSION = "([^"]+)"', path.read_text(encoding="utf-8")).group(1)
    except Exception:
        return None


def plugin_status(ids=None, bundled: Path = None, plugin_dir: Path = None, state_dir: Path = None) -> list:
    """接入的 AI 里带版本号的插件（目前只有 DeepSeek Harness）：自带的 / 装到 Harness 那边的 / Harness 里正在跑的版本。
    只读，不写任何文件。设置页和桌宠据此提醒用户自己点「更新」——不自动改别家的配置（1.3.0 自动刷新删过用户的服务商配置）"""
    ids = installed() if ids is None else ids
    if "deepseek" not in ids:
        return []
    bundled = bundled or (REPO / "integrations/deepseek/dsh-plugin-crosspet/lib/index.js")
    plugin_dir = plugin_dir or DSH_PLUGIN_DIR
    state_dir = state_dir or STATE_DIR
    try:
        running = json.loads((state_dir / "deepseek-plugin.json").read_text(encoding="utf-8")).get("plugin")
    except Exception:
        running = None
    return [{"id": "deepseek", "label": "DeepSeek Harness", "bundled": _plugin_version(bundled),
             "installed": _plugin_version(plugin_dir / "lib/index.js"), "running": running}]
SEEN_KEY = {"claude-hooks": "claude", 
            "claude-mod": "claude-mod", 
            "codex": "gpt", 
            "deepseek": "deepseek", 
            "gemini": "gemini",
            "antigravity": "antigravity", 
            "workbuddy": "workbuddy", 
            "zcode": "zcode", 
            "hermes": "hermes", 
            "qwen": "qwen", 
            "qoder": "qoder",
            "kimi": "kimi", 
            "cursor": "cursor", 
            "grok": "grok", 
            "opencode": "opencode", 
            "trae": "trae", 
            "ccgui": "ccgui",
            "minimax": "minimax"}


def short(p) -> str:
    s = str(p)
    h = str(HOME)
    return "~" + s[len(h):] if s.startswith(h) else s


def ago(ts: float) -> str:
    d = time.time() - ts
    if d < 0:
        return "刚刚"
    for unit, n in (("天", 86400), ("小时", 3600), ("分钟", 60)):
        if d >= n:
            return f"{int(d // n)} {unit}前"
    return f"{int(d)} 秒前"


def seen(target: str) -> str:
    f = STATE_DIR / f"seen-{SEEN_KEY[target]}"
    try:
        # 增强版 mod 1.3.10 及以前把心跳写成了 JSON 字符串（带引号，#44），去掉引号也认
        return ago(float(f.read_text().strip().strip('"') or f.stat().st_mtime))
    except Exception:
        return "没有记录"


def file_state(p: Path, marker_ok=None) -> str:
    if not p.exists():
        return f"{short(p)}（不存在）"
    try:
        size = p.stat().st_size
        mtime = ago(p.stat().st_mtime)
    except OSError:
        return f"{short(p)}（读不了）"
    extra = ""
    if marker_ok is not None:
        try:
            extra = "，有 CrossPet 条目" if marker_ok() else "，**没有** CrossPet 条目"
        except Exception as e:
            extra = f"，解析失败：{type(e).__name__}"
    return f"{short(p)}（{size} 字节，{mtime}改过{extra}）"


def env_line(*names) -> str:
    vals = [f"{n}={short(os.environ[n])}" for n in names if os.environ.get(n)]
    return "，".join(vals) if vals else "无"


def shell_profile_mentions(name: str) -> list:
    """终端配置文件里有没有设这个变量（设了但 CrossPet 进程看不到，说明只在终端里生效）"""
    cands = [HOME / f for f in (".zshrc", ".zprofile", ".bashrc", ".bash_profile", ".profile", ".config/fish/config.fish")]
    if os.name == "nt":
        docs = HOME / "Documents"
        cands += [docs / "PowerShell/Microsoft.PowerShell_profile.ps1", docs / "WindowsPowerShell/Microsoft.PowerShell_profile.ps1"]
    hits = []
    for f in cands:
        try:
            if f.exists() and name in f.read_text(encoding="utf-8", errors="ignore"):
                hits.append(short(f))
        except OSError:
            pass
    return hits


def wsl_codex_homes() -> list:
    """Windows：WSL 里有没有 ~/.codex（Codex 命令行很多人在 WSL 里用，那边的配置 CrossPet 接不上）"""
    if os.name != "nt":
        return []
    import subprocess
    try:
        out = subprocess.run(["wsl.exe", "-l", "-q"], capture_output=True, timeout=8).stdout
        distros = [d.strip() for d in out.decode("utf-16-le", errors="ignore").replace("\x00", "").splitlines() if d.strip()]
    except Exception:
        return []
    found_ = []
    for d in distros:
        for root in (Path(f"//wsl.localhost/{d}/home"), Path(f"//wsl$/{d}/home")):
            try:
                for u in root.iterdir():
                    if (u / ".codex").is_dir():
                        found_.append(f"{d}:~{u.name}/.codex" + ("（有 CrossPet 钩子）" if has_hooks(u / ".codex/hooks.json") else ""))
                break
            except OSError:
                continue
    return found_ or [f"装了 WSL（{', '.join(distros)}），里面没找到 .codex"] if distros else []


def codex_programs() -> list:
    """GPT 额度要问 Codex 本地服务：列出能找到的 codex 程序和版本（和桌宠找的顺序一致）"""
    import shutil
    import subprocess
    cands = []
    if os.environ.get("CROSSPET_CODEX_BIN"):
        cands.append(os.environ["CROSSPET_CODEX_BIN"])
    if os.name == "nt":
        for name in ("codex.exe", "codex.cmd"):
            p = shutil.which(name)
            if p:
                cands.append(p)
        appdata = os.environ.get("APPDATA", "")
        if appdata:
            cands.append(os.path.join(appdata, "npm", "codex.cmd"))
        try:   # Codex 桌面版开着时，它的 codex.exe 在跑：拿到真实路径（装在受保护目录里也能拿到）
            out = subprocess.run(["powershell", "-NoProfile", "-Command", "(Get-Process codex -ErrorAction SilentlyContinue).Path"],
                                 capture_output=True, text=True, timeout=8).stdout
            cands += [l.strip() for l in out.splitlines() if l.strip()]
        except Exception:
            pass
    elif sys.platform.startswith("linux"):
        p = shutil.which("codex")
        if p:
            cands.append(p)
        cands += [str(HOME / ".local/bin/codex"), str(HOME / ".npm-global/bin/codex"), "/usr/local/bin/codex", "/usr/bin/codex"]
    else:
        cands.append("/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex")
        p = shutil.which("codex")
        if p:
            cands.append(p)
        cands += ["/opt/homebrew/bin/codex", "/usr/local/bin/codex"]
    seen_, out_ = set(), []
    for c in cands:
        if c in seen_ or not os.path.isfile(c):
            continue
        d = os.path.dirname(c)
        if any(os.path.exists(os.path.join(d, m)) for m in ("resources.pak", "ffmpeg.dll", "icudtl.dat", "chrome_100_percent.pak")):
            continue   # Codex 桌面版的图形界面程序（可能也叫 Codex.exe）：跑 --version 会弹窗口，跳过
        seen_.add(c)
        try:
            v = subprocess.run([c, "--version"], capture_output=True, text=True, timeout=8).stdout.strip() or "版本未知"
        except Exception as e:
            v = f"运行失败：{e.__class__.__name__}"
        out_.append(f"{c}（{v}）")
    return out_


def codex_warnings() -> list:
    """接入 Codex 时的提醒：配置可能不在 CrossPet 写的地方"""
    warn = []
    if not os.environ.get("CODEX_HOME"):
        hits = shell_profile_mentions("CODEX_HOME")
        if hits:
            warn.append(f"你在终端配置（{'、'.join(hits)}）里设了 CODEX_HOME，但 CrossPet 读不到，钩子写在了默认的 {short(CODEX_HOOKS.parent)}。"
                        "请把 CODEX_HOME 设成系统环境变量（macOS 用 launchctl setenv，Windows 在「系统属性 → 环境变量」里加），再重新接入")
    wsl = [w for w in wsl_codex_homes() if ".codex" in w and "没找到" not in w]
    if wsl:
        warn.append(f"WSL 里也有 Codex 的配置（{'、'.join(wsl)}）。如果你是在 WSL 里用 Codex，CrossPet 暂时接不上，桌宠不会跟着动")
    return warn


PROBE_SECONDS = 4   # 诊断里要开别的程序的几项（查版本、问 WSL）一共最多等这么久：反馈窗口最多等 6 秒


def start_probes(*fns):
    """同时开跑几项慢检查，返回 get(第几项) → (跑完了没有, 结果)。没跑完的不等（守护线程，脚本结束就丢下）"""
    import threading
    deadline = time.monotonic() + PROBE_SECONDS
    results, threads = {}, []

    def work(i, fn):
        try:
            results[i] = fn()
        except Exception:
            results[i] = None

    for i, fn in enumerate(fns):
        t = threading.Thread(target=work, args=(i, fn), daemon=True)
        t.start()
        threads.append(t)

    def get(i):
        threads[i].join(max(0, deadline - time.monotonic()))
        return i in results, results.get(i)
    return get


def diagnose() -> str:
    import platform
    probe = start_probes(claude_cli_version, codex_programs, wsl_codex_homes)
    L = [f"接入工具：Python {platform.python_version()}（{short(sys.executable)}），数据目录 {short(SUPPORT)}，状态目录 {short(STATE_DIR)}"]
    inst = installed()
    L.append(f"已接入：{', '.join(inst) or '无'}；想一直接着：{', '.join(sorted(wanted())) or '无'}")
    # Claude
    L.append(f"[Claude] 配置目录 {short(CLAUDE_HOME)}（{'在' if CLAUDE_HOME.exists() else '不在'}），环境变量 {env_line('CLAUDE_CONFIG_DIR')}")
    L.append(f"  settings.json：{file_state(CLAUDE_SETTINGS, lambda: has_hooks(CLAUDE_SETTINGS) or claude_mod_ok())}；标准钩子 {'有' if has_hooks(CLAUDE_SETTINGS) else '无'}，"
             f"mod 文件夹 {'在' if CLAUDE_MOD_DIR.exists() else '不在'}、加载路径里 {'有' if claude_mod_ok() else '没有'}")
    try:
        env = load_json(CLAUDE_SETTINGS).get("env", {})
        base = env.get("ANTHROPIC_BASE_URL", "")
        host = re.sub(r"^https?://([^/]+).*$", r"\1", base) if base else "默认"
        L.append(f"  settings 里的接口：{host}，模型 {env.get('ANTHROPIC_MODEL', '默认')}")
    except Exception:
        pass
    done, v = probe(0)
    L.append(f"  终端 claude 版本 {'.'.join(map(str, v)) if v else '没找到' if done else '没查完'}；最近消息：标准钩子 {seen('claude-hooks')}，mod {seen('claude-mod')}")
    if (HOME / ".cc-switch").exists():
        L.append("  装了 CC Switch")
    # Codex
    L.append(f"[Codex] hooks.json：{file_state(CODEX_HOOKS, lambda: has_hooks(CODEX_HOOKS))}；目录里其他文件 {'有' if found(CODEX_HOOKS.parent, '', ('hooks.json',), quiet=True) else '没有（Codex 可能没在这里运行过）'}")
    L.append(f"  config.toml {'在' if (CODEX_HOOKS.parent / 'config.toml').exists() else '不在'}；环境变量 {env_line('CODEX_HOME')}；终端配置里设了 CODEX_HOME：{'、'.join(shell_profile_mentions('CODEX_HOME')) or '无'}")
    done, progs = probe(1)
    L.append("  codex 程序（GPT 额度向它查）：" + ("；".join(short(Path(p.split("（")[0])) + "（" + p.split("（", 1)[1] for p in progs) if progs else "没找到——GPT 额度显示不了" if done else "没查完"))
    done, w = probe(2)
    if not done:
        L.append("  WSL：没查完")
    if w:
        L.append(f"  WSL：{'；'.join(w)}")
    L.append(f"  最近消息：{seen('codex')}")
    # DeepSeek
    profs = dsh_profiles()
    L.append(f"[DeepSeek Harness] 环境变量 {env_line('DSH_HOME', 'DSH_PROFILE', 'DSH_PROFILE_DIR')}；"
             f"共享插件 {'在' if (DSH_PLUGIN_DIR / 'lib/index.js').exists() else '不在'}")
    for prof in profs:
        patch = prof / "cordis.patch.yml"
        mode = dsh_profile_mode(prof) or "未接入"
        L.append(f"  profile {short(prof)}（{'在' if prof.exists() else '不在'}，{mode}），"
                 f"链接 {'在' if (prof / 'node_modules/@local/dsh-plugin-crosspet').exists() else '不在'}；"
                 f"cordis.patch.yml：{file_state(patch, lambda p=patch: DSH_BLOCK_START in p.read_text(encoding='utf-8'))}")
    try:
        ver = re.search(r'PLUGIN_VERSION = "([^"]+)"', (DSH_PLUGIN_DIR / "lib/index.js").read_text(encoding="utf-8")).group(1)
        L.append(f"  插件版本 {ver}")
    except Exception:
        pass
    try:
        diag = json.loads((STATE_DIR / "deepseek-plugin.json").read_text(encoding="utf-8"))
        L.append(f"  插件自检：{json.dumps(diag, ensure_ascii=False)}")
    except Exception:
        pass
    try:
        host = json.loads((STATE_DIR / "deepseek-host.json").read_text(encoding="utf-8"))
        if host.get("surface") == "web":
            L.append(f"  Web 入口：{host.get('url') or '-'}（客户端 {host.get('clientUrl') or '-'}，pid {host.get('pid') or '-'}）")
    except Exception:
        pass
    try:
        wf = json.loads((STATE_DIR / "deepseek-web-focus.json").read_text(encoding="utf-8"))
        L.append(f"  Web 焦点：focused={bool(wf.get('focused'))}，pid={wf.get('pid') or '-'}，活跃实例 {len(wf.get('instances') or {})} 个（{ago(float(wf.get('ts') or 0))}）")
    except Exception:
        pass
    L.append(f"  最近消息：{seen('deepseek')}")
    # 其他
    L.append(f"[Gemini CLI] {file_state(GEMINI_SETTINGS, lambda: has_hooks(GEMINI_SETTINGS))}；最近消息 {seen('gemini')}")
    L.append(f"[Qwen Code] {file_state(QWEN_SETTINGS, lambda: has_hooks(QWEN_SETTINGS))}；最近消息 {seen('qwen')}")
    for d in qoder_dirs():
        L.append(f"[Qoder CN] {file_state(d / 'settings.json', lambda d=d: has_hooks(d / 'settings.json'))}；最近消息 {seen('qoder')}")
    L.append(f"  Qoder 环境变量 {env_line('QODERCN_CONFIG_DIR')}")
    L.append(f"[Kimi Code] {file_state(KIMI_CONFIG, has_kimi)}；环境变量 {env_line('KIMI_CODE_HOME')}；最近消息 {seen('kimi')}")
    L.append(f"[Cursor] {file_state(CURSOR_HOOKS, has_cursor)}；最近消息 {seen('cursor')}")
    L.append(f"[CC GUI] {file_state(CCGUI_HOME / 'plugins.json', has_ccgui)}；最近消息 {seen('ccgui')}")
    L.append(f"[Grok Build] {file_state(GROK_HOOKS, has_grok)}；最近消息 {seen('grok')}")
    L.append(f"[OpenCode] {file_state(OPENCODE_PLUGIN, has_opencode)}；环境变量 {env_line('OPENCODE_CONFIG_DIR')}；最近消息 {seen('opencode')}")
    agy_dirs = [short(d) for d in antigravity_homes() if d.is_dir()]
    cli_bin = agy_cli_path()
    L.append(f"[Antigravity] {file_state(ANTIGRAVITY_HOOKS, lambda: has_antigravity_hook(ANTIGRAVITY_HOOKS))}；目录 {'、'.join(agy_dirs) or '无'}；agy 命令行 {short(Path(cli_bin)) if cli_bin else '没找到'}；最近消息 {seen('antigravity')}")
    for p in t3code_antigravity_hooks():
        L.append(f"  T3 Code 里的 Antigravity {file_state(p, lambda p=p: has_antigravity_hook(p))}")
    for d in workbuddy_dirs():
        if d.exists():
            L.append(f"[WorkBuddy] {file_state(d / 'settings.json', lambda d=d: has_hooks(d / 'settings.json'))}")
    L.append(f"  WorkBuddy 最近消息 {seen('workbuddy')}；环境变量 {env_line('WORKBUDDY_CONFIG_DIR')}")
    L.append(f"[ZCode] {file_state(ZCODE_CONFIG, has_zcode)}；最近消息 {seen('zcode')}")
    for d in TRAE_HOMES:
        L.append(f"[TRAE] {file_state(d / 'hooks.json', lambda: has_hooks(d / 'hooks.json'))}；最近消息 {seen('trae')}")
    L.append(f"[MiniMax Code] {file_state(MINIMAX_HOOKS, has_minimax)}；最近消息 {seen('minimax')}")
    hermes_on = HERMES_CONFIG.exists() and re.search(r"^\s+-\s*crosspet\s*$", HERMES_CONFIG.read_text(encoding="utf-8"), re.M)
    L.append(f"[Hermes] {short(HERMES_HOME)}（{'在' if HERMES_HOME.exists() else '不在'}），插件 {'在' if has_hermes() else '不在'}，"
             f"config.yaml 里启用 {'是' if hermes_on else '否'}；"
             f"环境变量 {env_line('HERMES_HOME')}；最近消息 {seen('hermes')}")
    # 状态文件：各角色最近一次的状态
    states = []
    for f in sorted(STATE_DIR.glob("*-state.json")):
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
            states.append(f"{f.name[:-11]}={d.get('pose')}/{d.get('event')}（{ago(f.stat().st_mtime)}）")
        except Exception:
            states.append(f"{f.name[:-11]}=读不了")
    L.append(f"[状态] {'；'.join(states) or '状态目录里没有状态文件'}")
    hosts = []
    for f in sorted(STATE_DIR.glob("*-host.json")):
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
            hosts.append(f"{f.name[:-10]}→{d.get('character')}（{d.get('model') or '-'}，{ago(f.stat().st_mtime)}）")
        except Exception:
            pass
    if hosts:
        L.append(f"[按模型换角色] {'；'.join(hosts)}")
    try:
        auto = (STATE_DIR / "autostart.txt").read_text(encoding="utf-8-sig").strip().splitlines()[-3:]
        L.append("[自动出现] " + " | ".join(auto))
    except Exception:
        pass
    flags = [f for f in ("user-quit", "ai-autostart-off") if (SUPPORT / f).exists()]
    if flags:
        L.append(f"[标记] {', '.join(flags)}")
    return "\n".join(L)


def status() -> None:
    print("Claude Code 标准钩子:", "已接入" if has_hooks(CLAUDE_SETTINGS) else "未接入")
    print("Claude Code mod     :", "已接入" if claude_mod_ok() else "被别的工具改掉了（桌宠开着时会自动接回去）" if CLAUDE_MOD_DIR.exists() else "未接入")
    print("Codex               :", "已接入" if has_hooks(CODEX_HOOKS) else "未接入")
    dsh_modes = [f"{p.name}:{dsh_profile_mode(p)}" for p in dsh_profiles() if dsh_is_installed(p)]
    print("DeepSeek Harness    :", f"已接入（{', '.join(dsh_modes)}）" if dsh_modes else "未接入")
    print("Gemini CLI          :", "已接入" if has_hooks(GEMINI_SETTINGS) else "未接入")
    print("Antigravity         :", "已接入" if has_antigravity() else "未接入")
    print("WorkBuddy           :", "已接入" if any(has_hooks(d / "settings.json") for d in workbuddy_dirs()) else "未接入")
    print("ZCode               :", "已接入" if has_zcode() else "未接入")
    print("Hermes Agent        :", "已接入" if has_hermes() else "未接入")
    print("Qwen Code           :", "已接入" if has_hooks(QWEN_SETTINGS) else "未接入")
    print("Qoder               :", "已接入" if any(has_hooks(d / "settings.json") for d in qoder_dirs()) else "未接入")
    print("Kimi Code           :", "已接入" if has_kimi() else "未接入")
    print("Cursor              :", "已接入" if has_cursor() else "未接入")
    print("CC GUI              :", "已接入" if has_ccgui() else "未接入")
    print("MiniMax Code        :", "已接入" if has_minimax() else "未接入")
    print("Grok Build          :", "已接入" if has_grok() else "未接入")
    print("OpenCode            :", "已接入" if has_opencode() else "未接入")


if __name__ == "__main__":
    if len(sys.argv) == 2 and sys.argv[1] == "diagnose":   # 给反馈用：接入诊断（纯文本）
        try:
            print(diagnose())
        except Exception as e:
            print(f"诊断出错：{type(e).__name__}: {e}")
    elif len(sys.argv) == 2 and sys.argv[1] == "plugins":   # 给桌宠和设置窗口用：插件版本（只读），JSON 数组
        print(json.dumps(plugin_status()))
    elif len(sys.argv) == 2 and sys.argv[1] == "installed":  # 给设置窗口用：已接入的目标，JSON 数组
        print(json.dumps(installed()))
    elif len(sys.argv) == 2 and sys.argv[1] == "status":
        status()
    elif len(sys.argv) == 2 and sys.argv[1] == "refresh":
        failed = []
        for t in installed():
            print(f"更新 {t}：")
            try:
                TARGETS[t](True)
            except Exception as e:   # 一个 AI 出错不能连累后面的
                failed.append(t)
                print(f"  更新失败：{type(e).__name__}: {e}")
        if failed:
            sys.exit(f"这些没更新成功：{'、'.join(failed)}")
    elif len(sys.argv) == 2 and sys.argv[1] == "heal":   # 给桌宠用：被别的工具冲掉的接回去，输出接回去的目标（JSON 数组）
        print(json.dumps(heal()))
    elif len(sys.argv) == 3 and sys.argv[1] in ("install", "uninstall") and sys.argv[2] in TARGETS:
        target, install = sys.argv[2], sys.argv[1] == "install"
        print(f"{'接入' if install else '撤销'} {target}：")
        TARGETS[target](install)
        if target in HEALABLE:
            set_wanted(target, install and HEALABLE[target]())
            if install:
                ccswitch_note()
    else:
        print(__doc__)
        sys.exit(1)

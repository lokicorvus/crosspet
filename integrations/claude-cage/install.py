#!/usr/bin/env python3
"""Claude Cage 兼容补丁安装 / 卸载 / 状态检查工具。

用法：
    python3 integrations/claude-cage/install.py install
    python3 integrations/claude-cage/install.py uninstall
    python3 integrations/claude-cage/install.py status
    python3 integrations/claude-cage/install.py run-bridge
"""
from __future__ import annotations

import argparse
import base64
import glob
import json
import os
import shlex
import shutil
import stat
import subprocess
import sys
import time
from pathlib import Path

MARK = "crosspet-cage-hook.py"
RUN_KEY_PATH = r"Software\Microsoft\Windows\CurrentVersion\Run"
RUN_VALUE_NAME = "CrossPetCageBridge"
HERE = Path(__file__).resolve().parent

EVENTS: list[tuple[str, str | None]] = [
    ("SessionStart", None),
    ("UserPromptSubmit", None),
    ("PreToolUse", "*"),
    ("PostToolUse", "*"),
    ("PostToolUseFailure", "*"),
    ("Stop", None),
    ("SubagentStop", None),
    ("PreCompact", None),
    ("PostCompact", None),
    ("Notification", "permission_prompt|elicitation_dialog"),
    ("StopFailure", None),
    ("SessionEnd", None),
]


def default_data_dir() -> Path:
    env_dir = os.environ.get("CROSSPET_DATA_DIR", "").strip()
    if env_dir:
        return Path(env_dir)
    if os.name == "nt":
        local = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData/Local")
        return Path(local) / "CrossPet"
    if sys.platform.startswith("linux"):
        xdg = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local/share")
        return Path(xdg) / "crosspet"
    return Path.home() / "Library/Application Support/CrossPet"


def default_queue_dir() -> Path:
    env_queue = os.environ.get("CROSSPET_CAGE_QUEUE_DIR", "").strip()
    if env_queue:
        return Path(env_queue)
    return Path.home() / ".claude-cage-downloads" / ".crosspet-bridge" / "events"


def bridge_target_path(data_dir: Path | None = None) -> Path:
    base = data_dir or default_data_dir()
    name = "crosspet-cage-bridge.pyw" if os.name == "nt" else "crosspet-cage-bridge.py"
    return base / "cage-bridge" / name


def build_hook_command(python_bin: str, script_path: str, queue_dir: str = "") -> str:
    """生成写入 VM settings.json 的绝对路径命令。

    不用 $HOME：Claude Cage 里的 Claude Desktop 会把子进程的 HOME 改写到
    desktop-profiles/<id>/home，用 $HOME 会找不到 ~/.local/bin 里的钩子脚本。
    """
    parts = [shlex.quote(python_bin), "-I", shlex.quote(script_path)]
    if queue_dir:
        parts.extend(["--queue-dir", shlex.quote(queue_dir)])
    return " ".join(parts)


def is_our_hook(h: object) -> bool:
    if not isinstance(h, dict):
        return False
    values = [h.get("command", "")]
    args = h.get("args")
    if isinstance(args, list):
        values.extend(args)
    return any(MARK in str(v) for v in values)


def ours(group: object) -> bool:
    if not isinstance(group, dict):
        return False
    hooks = group.get("hooks")
    return isinstance(hooks, list) and any(is_our_hook(h) for h in hooks)


def without_ours(groups: list) -> list:
    """只移除本桥接自己的钩子条目；同一个 matcher 组里有用户命令时原样保留。"""
    kept = []
    for group in groups:
        if not ours(group):
            kept.append(group)
            continue
        hooks = [h for h in group.get("hooks", []) if not is_our_hook(h)]
        if hooks:
            kept.append({**group, "hooks": hooks})
    return kept


def backup_file(path: Path) -> Path | None:
    if not path.exists():
        return None
    dst = path.with_name(f"{path.name}.bak-crosspet-{time.strftime('%Y%m%d-%H%M%S')}")
    if dst.exists():
        dst = path.with_name(f"{path.name}.bak-crosspet-{time.strftime('%Y%m%d-%H%M%S')}-{os.getpid()}")
    shutil.copy2(path, dst)
    for old in sorted(path.parent.glob(f"{path.name}.bak-crosspet-*"))[:-3]:
        try:
            old.unlink()
        except OSError:
            pass
    return dst


def _write_preserving_mode(path: Path, text: str) -> None:
    st_mode = stat.S_IMODE(path.stat().st_mode)
    tmp = path.parent / f".{path.name}.tmp.{os.getpid()}"
    tmp.write_text(text, encoding="utf-8")
    os.chmod(tmp, st_mode)
    os.replace(tmp, path)


def merge_settings_file(path: Path, command: str, backup_fn=backup_file) -> tuple[bool, str]:
    """幂等合并 CrossPet Cage 钩子到单个 settings.json。格式不认识或损坏时跳过不动原文件。"""
    if not path.is_file():
        return False, "missing"
    try:
        raw = path.read_text(encoding="utf-8")
        data = json.loads(raw) if raw.strip() else {}
    except (OSError, ValueError):
        return False, "invalid-json"
    if not isinstance(data, dict):
        return False, "non-dict-root"

    hooks = data.get("hooks")
    if hooks is None:
        hooks = {}
        data["hooks"] = hooks
    elif not isinstance(hooks, dict):
        return False, "non-dict-hooks"

    for event in list(hooks):
        entries = hooks[event]
        if not isinstance(entries, list):
            return False, f"non-list-event:{event}"
        kept = without_ours(entries)
        if kept:
            hooks[event] = kept
        else:
            del hooks[event]

    hook_def = {"type": "command", "command": command, "timeout": 5}
    for event_name, matcher in EVENTS:
        item: dict = {"hooks": [dict(hook_def)]}
        if matcher is not None:
            item["matcher"] = matcher
        hooks[event_name] = hooks.get(event_name, []) + [item]

    if backup_fn is not None:
        backup_fn(path)
    _write_preserving_mode(path, json.dumps(data, ensure_ascii=False, indent=2) + "\n")
    return True, "ok"


def remove_settings_file(path: Path, backup_fn=backup_file) -> tuple[bool, str]:
    """仅移除本桥接写入的钩子条目；其余配置和用户钩子原样保留。"""
    if not path.is_file():
        return False, "missing"
    try:
        raw = path.read_text(encoding="utf-8")
        data = json.loads(raw) if raw.strip() else {}
    except (OSError, ValueError):
        return False, "invalid-json"
    if not isinstance(data, dict):
        return False, "non-dict-root"

    hooks = data.get("hooks")
    if hooks is None:
        return False, "no-change"
    if not isinstance(hooks, dict):
        return False, "non-dict-hooks"

    changed = False
    for event in list(hooks):
        entries = hooks[event]
        if not isinstance(entries, list):
            continue
        kept = without_ours(entries)
        if kept != entries:
            changed = True
            if kept:
                hooks[event] = kept
            else:
                del hooks[event]

    if not hooks and "hooks" in data:
        del data["hooks"]
        changed = True

    if not changed:
        return False, "no-change"

    if backup_fn is not None:
        backup_fn(path)
    _write_preserving_mode(path, json.dumps(data, ensure_ascii=False, indent=2) + "\n")
    return True, "removed"


def has_cage_hooks(path: Path) -> bool:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    hooks = data.get("hooks") if isinstance(data, dict) else None
    if not isinstance(hooks, dict):
        return False
    return any(ours(group) for entries in hooks.values() if isinstance(entries, list) for group in entries)


def parse_downloads_mount(mount_output: str) -> str | None:
    """从 /proc/mounts 或 mount 命令输出中解析 .claude-cage-downloads 的挂载路径。"""
    for line in mount_output.splitlines():
        line = line.strip()
        if not line or ".claude-cage-downloads" not in line:
            continue
        # mount 输出格式："<src> on <mountpoint> type <fstype> ..."
        if " on " in line and " type " in line:
            after_on = line.split(" on ", 1)[1]
            mount_point = after_on.rsplit(" type ", 1)[0].strip()
            if Path(mount_point).name == ".claude-cage-downloads":
                return mount_point
        # /proc/mounts 格式："<src> <mountpoint> <fstype> ..."（空格转义为 \040）
        parts = line.split()
        if len(parts) >= 2:
            mount_point = parts[1].replace("\\040", " ")
            if Path(mount_point).name == ".claude-cage-downloads":
                return mount_point
    return None


def vm_settings_targets(home: Path) -> list[Path]:
    candidates = [
        str(home / ".claude" / "settings.json"),
        *sorted(glob.glob(str(home / ".local/share/workbench/claude-accounts/*/config/settings.json"))),
        *sorted(glob.glob(str(home / ".local/share/desktop-profiles/*/code/settings.json"))),
    ]
    seen: set[str] = set()
    targets: list[Path] = []
    for c in candidates:
        p = Path(c)
        if p.is_file() and str(p) not in seen:
            seen.add(str(p))
            targets.append(p)
    return targets


def _vm_apply_main(command: str) -> int:
    targets = vm_settings_targets(Path.home())
    if not targets:
        print("VM 未找到任何 Claude settings.json")
        return 1
    for path in targets:
        ok, status = merge_settings_file(path, command)
        print(f"  [{status}] {path}")
        if not ok and status.startswith(("invalid", "non-")):
            print(f"  ！跳过格式无法识别的文件：{path}")
    return 0


def _vm_remove_main() -> int:
    targets = vm_settings_targets(Path.home())
    for path in targets:
        ok, status = remove_settings_file(path)
        if ok or status != "no-change":
            print(f"  [{status}] {path}")
    return 0


def _vm_status_main() -> int:
    home = Path.home()
    script = home / ".local/bin" / MARK
    print(f"VM_HOME={home}")
    print(f"VM_HOOK_EXISTS={int(script.is_file())}")
    for path in vm_settings_targets(home):
        print(f"VM_SETTINGS={int(has_cage_hooks(path))}|{path}")
    return 0


def find_cage_bin(explicit: str | None = None) -> str | None:
    cand = explicit or os.environ.get("CLAUDE_CAGE_BIN", "").strip()
    if cand:
        p = Path(cand)
        if p.is_file():
            return str(p)
        found = shutil.which(cand)
        if found:
            return found
        return None
    for name in ("cage", "cage.exe"):
        found = shutil.which(name)
        if found:
            return found
    return None


def run_cage_bash(cage_bin: str, bash_script: str, stdin_bytes: bytes | None = None) -> subprocess.CompletedProcess:
    encoded = base64.b64encode(bash_script.encode("utf-8")).decode("ascii")
    return subprocess.run(
        [cage_bin, "run", "--", "bash", "-c", f"echo '{encoded}' | base64 -d | bash"],
        input=stdin_bytes,
        capture_output=True,
        timeout=30,
    )


def probe_vm_env(cage_bin: str) -> tuple[str, str, str | None]:
    probe = (
        'printf "HOME=%s\\n" "$HOME"\n'
        'printf "PY3=%s\\n" "$(command -v python3 || echo /usr/bin/python3)"\n'
        'cat /proc/mounts 2>/dev/null || mount\n'
    )
    res = run_cage_bash(cage_bin, probe)
    if res.returncode != 0:
        err = res.stderr.decode("utf-8", errors="replace").strip()
        raise RuntimeError(f"无法连接 Claude Cage 虚拟机（请确认 Cage 已启动）：{err}")
    out = res.stdout.decode("utf-8", errors="replace")
    vm_home = ""
    vm_py = "/usr/bin/python3"
    for line in out.splitlines():
        if line.startswith("HOME="):
            vm_home = line.split("=", 1)[1].strip()
        elif line.startswith("PY3="):
            val = line.split("=", 1)[1].strip()
            if val:
                vm_py = val
    if not vm_home:
        raise RuntimeError("未能获取虚拟机 HOME 目录")
    mount_point = parse_downloads_mount(out)
    return vm_home, vm_py, mount_point


def find_windows_system_pythonw() -> Path | None:
    """查找独立于 CrossPet 安装目录的系统 pythonw.exe。

    CrossPet 更新时 install.ps1 会强行终止 Programs\\CrossPet\\python\\ 下的所有进程，
    因此宿主机常驻桥接必须由系统 Python 运行，绝不能使用 CrossPet 随包 Python。
    """
    local = Path(os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData/Local"))
    crosspet_py_dir = (local / "Programs" / "CrossPet" / "python").resolve()

    def acceptable(p: Path) -> bool:
        try:
            rp = p.resolve()
        except OSError:
            return False
        if not rp.is_file():
            return False
        return crosspet_py_dir != rp.parent and crosspet_py_dir not in rp.parents

    cur = Path(sys.executable)
    for cand in (cur.with_name("pythonw.exe"), cur):
        if cand.name.lower() == "pythonw.exe" and acceptable(cand):
            return cand

    for name in ("pythonw", "python"):
        w = shutil.which(name)
        if w:
            p = Path(w)
            pw = p.with_name("pythonw.exe")
            if acceptable(pw):
                return pw

    for cand_str in sorted(glob.glob(str(local / "Programs" / "Python" / "Python*" / "pythonw.exe")), reverse=True):
        cand = Path(cand_str)
        if acceptable(cand):
            return cand
    return None


def set_windows_autostart(pythonw: Path, bridge_script: Path) -> None:
    import winreg

    cmd = f'"{pythonw}" "{bridge_script}"'
    with winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER, RUN_KEY_PATH, 0, winreg.KEY_SET_VALUE) as key:
        winreg.SetValueEx(key, RUN_VALUE_NAME, 0, winreg.REG_SZ, cmd)


def get_windows_autostart() -> str | None:
    if os.name != "nt":
        return None
    import winreg

    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY_PATH, 0, winreg.KEY_READ) as key:
            val, _ = winreg.QueryValueEx(key, RUN_VALUE_NAME)
            return str(val)
    except OSError:
        return None


def remove_windows_autostart() -> bool:
    if os.name != "nt":
        return False
    import winreg

    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY_PATH, 0, winreg.KEY_SET_VALUE) as key:
            winreg.DeleteValue(key, RUN_VALUE_NAME)
            return True
    except FileNotFoundError:
        return False


def start_windows_bridge(pythonw: Path, bridge_script: Path, queue_dir: Path | None = None) -> None:
    detached = 0x00000008 | 0x00000200  # DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP
    args = [str(pythonw), str(bridge_script)]
    if queue_dir is not None:
        args.extend(["--queue-dir", str(queue_dir)])
    subprocess.Popen(
        args,
        creationflags=detached,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        close_fds=True,
    )


def cmd_install(args: argparse.Namespace) -> int:
    cage_bin = find_cage_bin(args.cage_bin)
    if not cage_bin:
        print("未找到 cage 命令，请确认已安装 Claude Cage，或通过 --cage-bin / CLAUDE_CAGE_BIN 指定路径。")
        return 1

    print(f"找到 Claude Cage：{cage_bin}")
    vm_home, vm_py, detected_mount = probe_vm_env(cage_bin)
    guest_queue_dir = args.guest_queue_dir or (
        f"{detected_mount.rstrip('/')}/.crosspet-bridge/events" if detected_mount else ""
    )
    if not guest_queue_dir:
        print("！未在虚拟机挂载表里检测到 .claude-cage-downloads，请先运行一次 Claude Cage，或用 --guest-queue-dir 指定队列路径。")
        return 1

    guest_script = f"{vm_home.rstrip('/')}/.local/bin/{MARK}"
    guest_b64 = base64.b64encode((HERE / "guest-hook.py").read_bytes()).decode("ascii")
    upload_sh = (
        f"mkdir -p {shlex.quote(vm_home.rstrip('/') + '/.local/bin')} && "
        f"echo '{guest_b64}' | base64 -d > {shlex.quote(guest_script)} && "
        f"chmod 755 {shlex.quote(guest_script)}"
    )
    res = run_cage_bash(cage_bin, upload_sh)
    if res.returncode != 0:
        print(res.stderr.decode("utf-8", errors="replace"))
        return 1
    print(f"已部署虚拟机钩子：{guest_script}")

    hook_cmd = build_hook_command(vm_py, guest_script, guest_queue_dir)
    self_b64 = base64.b64encode(Path(__file__).read_bytes()).decode("ascii")
    apply_sh = f"echo '{self_b64}' | base64 -d | {shlex.quote(vm_py)} - --vm-apply --command {shlex.quote(hook_cmd)}"
    res2 = run_cage_bash(cage_bin, apply_sh)
    out2 = res2.stdout.decode("utf-8", errors="replace").strip()
    if out2:
        print(out2)
    if res2.returncode != 0:
        print(res2.stderr.decode("utf-8", errors="replace"))
        return 1

    bridge_dst = bridge_target_path()
    bridge_dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(HERE / "host-bridge.py", bridge_dst)
    print(f"已部署宿主机桥接：{bridge_dst}")

    host_queue = Path(args.queue_dir) if args.queue_dir else default_queue_dir()
    host_queue.mkdir(parents=True, exist_ok=True)

    if os.name == "nt":
        pyw = find_windows_system_pythonw()
        if not pyw:
            print("！未找到独立于 CrossPet 目录的系统 pythonw.exe，已跳过开机自启与后台拉起（不能使用 CrossPet 随包 Python，否则自动更新会被终止）。")
            print(f"  请安装标准 Python 3 后手动运行：pythonw \"{bridge_dst}\"")
        else:
            if not args.no_autostart:
                set_windows_autostart(pyw, bridge_dst)
                print(f"已注册开机自启：HKCU\\{RUN_KEY_PATH}\\{RUN_VALUE_NAME}")
            if not args.no_start:
                start_windows_bridge(pyw, bridge_dst, Path(args.queue_dir) if args.queue_dir else None)
                print("已启动宿主机桥接守护进程（若已有实例在运行会自动忽略）。")
    else:
        print("macOS / Linux 请在后台运行宿主机桥接进程：")
        print(f"  nohup {shlex.quote(sys.executable)} {shlex.quote(str(bridge_dst))} >/dev/null 2>&1 &")

    print("→ 新开的 Claude Cage 会话生效；如刚更新配置，请重启一次 CrossPet 以加载 cage.exe 窗口映射。")
    return 0


def cmd_uninstall(args: argparse.Namespace) -> int:
    cage_bin = find_cage_bin(args.cage_bin)
    if cage_bin:
        try:
            vm_home, vm_py, _ = probe_vm_env(cage_bin)
            self_b64 = base64.b64encode(Path(__file__).read_bytes()).decode("ascii")
            rm_sh = (
                f"echo '{self_b64}' | base64 -d | {shlex.quote(vm_py)} - --vm-remove && "
                f"rm -f {shlex.quote(vm_home.rstrip('/') + '/.local/bin/' + MARK)}"
            )
            res = run_cage_bash(cage_bin, rm_sh)
            out = res.stdout.decode("utf-8", errors="replace").strip()
            if out:
                print(out)
            if res.returncode == 0:
                print("已清理虚拟机内的 CrossPet Cage 钩子配置与脚本。")
            else:
                print("！清理虚拟机配置时出错：", res.stderr.decode("utf-8", errors="replace").strip())
        except Exception as e:
            print(f"！未能连接 Claude Cage 虚拟机跳过 VM 清理：{e}")
    else:
        print("未找到 cage 命令，跳过虚拟机内部清理。")

    if os.name == "nt":
        if remove_windows_autostart():
            print(f"已移除开机自启：HKCU\\{RUN_KEY_PATH}\\{RUN_VALUE_NAME}")
        else:
            print("未发现开机自启项。")

    bridge_dst = bridge_target_path()
    if bridge_dst.exists():
        print(f"宿主机桥接脚本保留在：{bridge_dst}（如不再需要可手动删除）")
    return 0


def cmd_status(args: argparse.Namespace) -> int:
    bridge_dst = bridge_target_path()
    host_queue = Path(args.queue_dir) if args.queue_dir else default_queue_dir()
    print(f"宿主机桥接脚本：{'已安装' if bridge_dst.is_file() else '未安装'} ({bridge_dst})")
    print(f"宿主机队列目录：{'存在' if host_queue.is_dir() else '不存在'} ({host_queue})")
    if os.name == "nt":
        auto = get_windows_autostart()
        print(f"Windows 开机自启：{auto or '未配置'}")

    cage_bin = find_cage_bin(args.cage_bin)
    if not cage_bin:
        print("Claude Cage 命令：未找到")
        return 0
    print(f"Claude Cage 命令：{cage_bin}")
    try:
        _, vm_py, detected_mount = probe_vm_env(cage_bin)
        print(f"VM 共享目录挂载：{detected_mount or '未检测到'}")
        self_b64 = base64.b64encode(Path(__file__).read_bytes()).decode("ascii")
        res = run_cage_bash(cage_bin, f"echo '{self_b64}' | base64 -d | {shlex.quote(vm_py)} - --vm-status")
        if res.returncode == 0:
            for line in res.stdout.decode("utf-8", errors="replace").splitlines():
                print(f"  {line}")
    except Exception as e:
        print(f"VM 状态检查失败：{e}")
    return 0


def cmd_run_bridge(args: argparse.Namespace, extra: list[str]) -> int:
    script = bridge_target_path()
    if not script.is_file():
        script = HERE / "host-bridge.py"
    cmd = [sys.executable, str(script), *extra]
    if args.queue_dir and "--queue-dir" not in extra:
        cmd.extend(["--queue-dir", args.queue_dir])
    return subprocess.call(cmd)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="CrossPet Claude Cage 兼容补丁管理工具")
    parser.add_argument("action", nargs="?", choices=("install", "uninstall", "status", "run-bridge"))
    parser.add_argument("--cage-bin", default=None, help="cage 可执行文件路径")
    parser.add_argument("--queue-dir", default=None, help="宿主机队列目录路径")
    parser.add_argument("--guest-queue-dir", default=None, help="虚拟机内队列目录路径")
    parser.add_argument("--no-autostart", action="store_true", help="Windows 上不写入开机自启")
    parser.add_argument("--no-start", action="store_true", help="安装后不立即启动宿主机桥接")
    # 供通过 stdin 传入 VM 内部执行的隐藏子模式
    parser.add_argument("--vm-apply", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--vm-remove", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--vm-status", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--command", default="", help=argparse.SUPPRESS)
    args, extra = parser.parse_known_args(argv)

    if args.vm_apply:
        return _vm_apply_main(args.command)
    if args.vm_remove:
        return _vm_remove_main()
    if args.vm_status:
        return _vm_status_main()

    if not args.action:
        parser.print_help()
        return 1
    if args.action == "install":
        return cmd_install(args)
    if args.action == "uninstall":
        return cmd_uninstall(args)
    if args.action == "status":
        return cmd_status(args)
    return cmd_run_bridge(args, extra)


if __name__ == "__main__":
    sys.exit(main())

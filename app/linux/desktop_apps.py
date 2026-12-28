"""Desktop AI application lookup, window focusing, and launch helpers for Linux."""

from __future__ import annotations

import json
import os
import shlex
import shutil
import subprocess
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

try:
    import gi

    gi.require_version("Gio", "2.0")
    from gi.repository import Gio
except Exception:  # pragma: no cover - optional in headless test envs
    Gio = None  # type: ignore[assignment]


KNOWN_DESKTOP_IDENTS: tuple[str, ...] = (
    "claude-desktop",
    "com.anthropic.claudefordesktop",
    "codex",
    "chatgpt",
    "openai-codex",
    "deepseek-harness",
    "dsh-desktop",
    "antigravity",
    "antigravity ide",
    "google-antigravity",
    "workbuddy",
    "workbuddy-ai",
    "workbuddy-app",
    "zcode",
    "dev.zcode.app",
    "cursor",
    "com.todesktop.230313mzl4w4u92",
    "trae",
    "trae-cn",
    "cn.trae.app",
    "ccgui",
    "ccgui-next",
    "com.zhukunpenglinyutong.ccgui",
    "kimi",
    "kimichat",
    "com.moonshot.kimichat",
    "kimi-code",
    "com.kimi.code.desktop",
    "qwen",
    "qwen-chat",
    "qoder",
    "qoder-cn",
    "qodercn",
    "com.qoder.app",
    "com.qodercn.app",
    "minimax",
    "minimax-code",
    "minimax-code-cn",
    "com.minimax.agent",
    "com.minimax.agent.cn",
    "doubao",
)

# Tokens that identify CLIs or URL handlers rather than launchable desktop windows.
EXCLUDED_LAUNCH_IDENTS = frozenset({"agy", "cursor-url-handler"})

# Safe GUI desktop binary names allowed for bare-PATH fallback launching.
DESKTOP_BINARIES = frozenset(
    {
        "claude-desktop",
        "chatgpt",
        "openai-codex",
        "deepseek-harness",
        "dsh-desktop",
        "antigravity",
        "google-antigravity",
        "workbuddy",
        "workbuddy-ai",
        "workbuddy-app",
        "zcode",
        "cursor",
        "trae",
        "trae-cn",
        "ccgui",
        "ccgui-next",
        "kimichat",
        "kimi-code",
        "qwen-chat",
        "qoder",
        "qoder-cn",
        "qodercn",
        "minimax-code",
        "minimax-code-cn",
        "doubao",
    }
)

_PRIORITY_IDENTS = (
    "codex",
    "openai-codex",
    "chatgpt",
    "claude-desktop",
    "com.anthropic.claudefordesktop",
    "minimax-code",
    "minimax-code-cn",
    "com.minimax.agent",
    "com.minimax.agent.cn",
    "qoder",
    "qoder-cn",
    "com.qoder.app",
    "com.qodercn.app",
)

_FIELD_CODES = frozenset({"%f", "%F", "%u", "%U", "%d", "%D", "%n", "%N", "%i", "%c", "%k", "%v", "%m"})


class ClickCounter:
    """Tracks sequential left-clicks within a double-click time & distance window."""

    def __init__(self, interval: float = 0.4, max_dist: float = 16.0) -> None:
        self.interval = interval
        self.max_dist = max_dist
        self._last_at: float | None = None
        self._last_x = 0.0
        self._last_y = 0.0
        self._count = 0

    def record(self, x: float, y: float, now: float | None = None) -> int:
        t = time.monotonic() if now is None else now
        if (
            self._last_at is not None
            and 0.0 <= (t - self._last_at) <= self.interval
            and abs(x - self._last_x) <= self.max_dist
            and abs(y - self._last_y) <= self.max_dist
        ):
            self._count += 1
        else:
            self._count = 1
        self._last_at = t
        self._last_x = x
        self._last_y = y
        return self._count

    def reset(self) -> None:
        self._last_at = None
        self._count = 0


@dataclass(frozen=True)
class DesktopEntry:
    """Parsed metadata from an XDG `.desktop` application entry."""

    path: Path
    desktop_id: str
    name: str
    wm_class: str
    exec_line: str
    exec_bin: str
    try_exec: str
    no_display: bool


@dataclass(frozen=True)
class OpenAppResult:
    """Outcome of focusing or launching a companion/character AI desktop app."""

    ok: bool
    found: bool
    method: str
    target: str
    error: str = ""


def _norm(s: str) -> str:
    s = s.strip().lower()
    if s.endswith(".desktop"):
        s = s[:-8]
    return s


def exec_argv(exec_line: str) -> list[str]:
    """Split a `.desktop` Exec string into argv with freedesktop field codes removed."""
    try:
        tokens = shlex.split(exec_line)
    except ValueError:
        tokens = exec_line.split()
    out: list[str] = []
    for tok in tokens:
        if tok in _FIELD_CODES:
            continue
        out.append(tok.replace("%%", "%"))
    return out


def _extract_exec_bin(exec_line: str) -> str:
    argv = exec_argv(exec_line)
    i = 0
    while i < len(argv):
        tok = argv[i]
        base = Path(tok).name.lower()
        if base == "env":
            i += 1
            while i < len(argv) and ("=" in argv[i] or argv[i].startswith("-")):
                i += 1
            continue
        if base == "flatpak" and i + 1 < len(argv) and argv[i + 1] == "run":
            j = i + 2
            while j < len(argv) and argv[j].startswith("-"):
                j += 1
            if j < len(argv):
                return argv[j].lower()
        return base
    return ""


def default_desktop_dirs() -> list[Path]:
    """Return XDG application directories ordered from highest to lowest precedence."""
    xdg_data_home = Path(os.environ.get("XDG_DATA_HOME") or (Path.home() / ".local" / "share"))
    raw_dirs: list[Path] = [
        xdg_data_home / "applications",
        xdg_data_home / "flatpak" / "exports" / "share" / "applications",
        Path("/var/lib/flatpak/exports/share/applications"),
        Path("/var/lib/snapd/desktop/applications"),
    ]
    data_dirs = os.environ.get("XDG_DATA_DIRS") or "/usr/local/share:/usr/share"
    for d in data_dirs.split(":"):
        if d.strip():
            raw_dirs.append(Path(d.strip()) / "applications")
    out: list[Path] = []
    seen: set[Path] = set()
    for p in raw_dirs:
        if p not in seen:
            seen.add(p)
            out.append(p)
    return out


def parse_desktop_file(path: Path) -> DesktopEntry | None:
    """Parse the `[Desktop Entry]` group of a `.desktop` file."""
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
    in_entry = False
    fields: dict[str, str] = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("[") and line.endswith("]"):
            if in_entry:
                break
            in_entry = line == "[Desktop Entry]"
            continue
        if not in_entry or "=" not in line:
            continue
        k, v = line.split("=", 1)
        fields.setdefault(k.strip(), v.strip())

    if fields.get("Type") != "Application":
        return None
    if fields.get("Hidden", "").lower() == "true":
        return None
    exec_line = fields.get("Exec", "").strip()
    if not exec_line:
        return None
    return DesktopEntry(
        path=path,
        desktop_id=path.stem,
        name=fields.get("Name", ""),
        wm_class=fields.get("StartupWMClass", ""),
        exec_line=exec_line,
        exec_bin=_extract_exec_bin(exec_line),
        try_exec=fields.get("TryExec", "").strip(),
        no_display=fields.get("NoDisplay", "").lower() == "true",
    )


def candidate_idents(
    character: str,
    client: str | None,
    apps_map: dict[str, str],
    client_of_fn: Callable[[str], str | None],
    host_app_fn: Callable[[str], str | None],
    host_defaults: dict[str, str] | None = None,
) -> list[str]:
    """Resolve ordered candidate desktop identifiers for a character or client.

    没有客户端归属时，角色自己的应用排前面，再接默认由她演的宿主（GLM 自己没有桌面应用，开 ZCode）。
    """
    if not character or client == "claude-cli":
        return []
    pool: list[str] = []
    seen: set[str] = set()
    for raw in list(KNOWN_DESKTOP_IDENTS) + list(apps_map.keys()):
        ident = _norm(raw)
        if not ident or ident in EXCLUDED_LAUNCH_IDENTS or ident in seen:
            continue
        seen.add(ident)
        pool.append(ident)

    matched: list[str] = []
    hosted: set[str] = set()
    for ident in pool:
        if client:
            if client_of_fn(ident) == client:
                matched.append(ident)
        elif apps_map.get(ident) == character or host_app_fn(ident) == character:
            matched.append(ident)
        elif (host_defaults or {}).get(host_app_fn(ident) or "") == character:
            hosted.add(ident)
            matched.append(ident)

    priority = {name: idx for idx, name in enumerate(_PRIORITY_IDENTS)}
    return sorted(matched, key=lambda x: (x in hosted, priority.get(x, len(_PRIORITY_IDENTS)), x))


def ident_matches(
    ident: str,
    candidates: list[str],
    is_qoder_fn: Callable[[str], bool] | None = None,
) -> bool:
    """Check whether a window class, desktop ID, or binary name matches candidates."""
    s = _norm(ident)
    if not s:
        return False
    cand_set = {_norm(c) for c in candidates}
    if s in cand_set:
        return True
    if is_qoder_fn is not None and "qoder" in cand_set and is_qoder_fn(s):
        return True
    return False


def _run_cmd(argv: list[str], timeout: float = 1.5) -> tuple[int, str]:
    try:
        proc = subprocess.run(argv, capture_output=True, text=True, timeout=timeout)
        return proc.returncode, proc.stdout or ""
    except (OSError, subprocess.SubprocessError):
        return -1, ""


def _sway_find_matching(node: dict[str, Any], candidates: list[str], is_qoder_fn: Callable[[str], bool] | None) -> int | None:
    win_props = node.get("window_properties") if isinstance(node.get("window_properties"), dict) else {}
    tokens = [
        node.get("app_id"),
        win_props.get("class"),
        win_props.get("instance"),
    ]
    for tok in tokens:
        if isinstance(tok, str) and ident_matches(tok, candidates, is_qoder_fn):
            cid = node.get("id")
            if isinstance(cid, int):
                return cid
    for key in ("nodes", "floating_nodes"):
        children = node.get(key)
        if isinstance(children, list):
            for child in children:
                if isinstance(child, dict):
                    hit = _sway_find_matching(child, candidates, is_qoder_fn)
                    if hit is not None:
                        return hit
    return None


def focus_running_window(
    wm_name: str,
    candidates: list[str],
    is_qoder_fn: Callable[[str], bool] | None = None,
) -> tuple[bool, str]:
    """Try focusing an already-running matching window on the active WM."""
    if not candidates:
        return False, ""

    if wm_name == "hyprland":
        code, out = _run_cmd(["hyprctl", "-j", "clients"])
        if code == 0 and out.strip():
            try:
                clients = json.loads(out)
            except ValueError:
                clients = []
            if isinstance(clients, list):
                matches = [
                    c
                    for c in clients
                    if isinstance(c, dict)
                    and any(
                        isinstance(c.get(k), str) and ident_matches(c[k], candidates, is_qoder_fn)
                        for k in ("class", "initialClass")
                    )
                    and isinstance(c.get("address"), str)
                ]
                matches.sort(key=lambda c: (not bool(c.get("mapped", True)), bool(c.get("hidden", False))))
                for c in matches:
                    rc, _ = _run_cmd(["hyprctl", "dispatch", "focuswindow", f"address:{c['address']}"])
                    if rc == 0:
                        return True, str(c.get("class") or c.get("initialClass") or c["address"])
        return False, ""

    if wm_name == "sway":
        code, out = _run_cmd(["swaymsg", "-t", "get_tree"])
        if code == 0 and out.strip():
            try:
                tree = json.loads(out)
            except ValueError:
                tree = None
            if isinstance(tree, dict):
                con_id = _sway_find_matching(tree, candidates, is_qoder_fn)
                if con_id is not None:
                    rc, _ = _run_cmd(["swaymsg", f"[con_id={con_id}]", "focus"])
                    if rc == 0:
                        return True, f"con_id={con_id}"
        return False, ""

    if wm_name == "x11":
        if shutil.which("wmctrl"):
            code, out = _run_cmd(["wmctrl", "-lx"])
            if code == 0:
                for line in out.splitlines():
                    parts = line.split(None, 4)
                    if len(parts) < 3:
                        continue
                    wid, wm_class = parts[0], parts[2]
                    tokens = [t for t in wm_class.split(".") if t]
                    if any(ident_matches(tok, candidates, is_qoder_fn) for tok in tokens):
                        rc, _ = _run_cmd(["wmctrl", "-i", "-a", wid])
                        if rc == 0:
                            return True, wm_class
        if shutil.which("xdotool"):
            for cand in candidates:
                code, out = _run_cmd(["xdotool", "search", "--onlyvisible", "--class", cand])
                if code == 0:
                    wids = [ln.strip() for ln in out.splitlines() if ln.strip()]
                    if wids:
                        rc, _ = _run_cmd(["xdotool", "windowactivate", wids[0]])
                        if rc == 0:
                            return True, cand
        return False, ""

    if wm_name == "kwin" and shutil.which("kdotool"):
        for cand in candidates:
            code, out = _run_cmd(["kdotool", "search", "--class", cand])
            if code == 0:
                wids = [ln.strip() for ln in out.splitlines() if ln.strip()]
                if wids:
                    rc, _ = _run_cmd(["kdotool", "windowactivate", wids[0]])
                    if rc == 0:
                        return True, cand
    return False, ""


def find_desktop_entry(
    candidates: list[str],
    search_dirs: list[Path] | None = None,
    is_qoder_fn: Callable[[str], bool] | None = None,
) -> DesktopEntry | None:
    """Find the best matching `.desktop` application entry for `candidates`."""
    if not candidates:
        return None
    dirs = search_dirs if search_dirs is not None else default_desktop_dirs()
    seen_ids: set[str] = set()
    best: tuple[tuple[int, int, str], DesktopEntry] | None = None

    for dir_idx, d in enumerate(dirs):
        if not d.is_dir():
            continue
        try:
            paths = sorted(d.glob("*.desktop"))
        except OSError:
            continue
        for p in paths:
            if p.stem in seen_ids:
                continue
            seen_ids.add(p.stem)
            entry = parse_desktop_file(p)
            if entry is None:
                continue
            if entry.try_exec and shutil.which(entry.try_exec) is None and not Path(entry.try_exec).exists():
                continue

            rank: int | None = None
            if entry.wm_class and ident_matches(entry.wm_class, candidates, is_qoder_fn):
                rank = 0
            elif ident_matches(entry.desktop_id, candidates, is_qoder_fn):
                rank = 1
            elif entry.exec_bin and ident_matches(entry.exec_bin, candidates, is_qoder_fn):
                rank = 2
            elif entry.name and ident_matches(entry.name, candidates, is_qoder_fn):
                rank = 3
            if rank is None:
                continue

            if entry.no_display:
                rank += 10
            if "url-handler" in entry.desktop_id.lower():
                rank += 20

            score = (rank, dir_idx, entry.desktop_id.lower())
            if best is None or score < best[0]:
                best = (score, entry)
    return best[1] if best is not None else None


def installed_apps(search_dirs: list[Path] | None = None) -> list[DesktopEntry]:
    """设置「打开哪个应用」的列表：看得见的桌面项，同名文件优先级高的目录赢，按名字排"""
    seen: set[str] = set()
    out: list[DesktopEntry] = []
    for d in search_dirs if search_dirs is not None else default_desktop_dirs():
        try:
            paths = sorted(d.glob("*.desktop"))
        except OSError:
            continue
        for p in paths:
            if p.stem in seen:
                continue
            seen.add(p.stem)
            entry = parse_desktop_file(p)
            if entry is None or entry.no_display or not entry.name:
                continue
            if entry.try_exec and shutil.which(entry.try_exec) is None and not Path(entry.try_exec).exists():
                continue
            out.append(entry)
    return sorted(out, key=lambda e: e.name.casefold())


def ai_targets(entries: list[DesktopEntry], mapped: set[str], names: set[str]) -> list[DesktopEntry]:
    """设置页只列已安装的桌面 AI。保留 installed_apps 用来启动用户以前选定的程序。"""
    known = (set(KNOWN_DESKTOP_IDENTS) | mapped | {"opencode", "opencode-desktop"}) - EXCLUDED_LAUNCH_IDENTS
    return [
        entry for entry in entries
        if _norm(entry.desktop_id) not in EXCLUDED_LAUNCH_IDENTS
        and (entry.name.casefold() in names
             or any(_norm(ident) in known for ident in (entry.desktop_id, entry.wm_class, entry.exec_bin) if ident))
    ]


def open_chosen_app(desktop_id: str, wm_name: str, search_dirs: list[Path] | None = None) -> OpenAppResult:
    """打开用户给她选的程序：已经开着就切过去，没开就打开；删了就是没找到，不改开别的"""
    entry = next((e for e in installed_apps(search_dirs) if e.desktop_id == desktop_id), None)
    if entry is None:
        return OpenAppResult(ok=False, found=False, method="", target=desktop_id)
    # 有 StartupWMClass 就只认它：浏览器里的网页应用，Exec 都是同一个浏览器，按它找会切错窗口
    idents = [entry.wm_class] if entry.wm_class else [entry.desktop_id, entry.exec_bin]
    focused, target = focus_running_window(wm_name, [_norm(i) for i in idents if i])
    if focused:
        return OpenAppResult(ok=True, found=True, method="focus", target=target)
    ok, err = launch_desktop_entry(entry)
    return OpenAppResult(ok=ok, found=True, method="desktop", target=entry.desktop_id, error=err)


def launch_desktop_entry(entry: DesktopEntry) -> tuple[bool, str]:
    """Launch a parsed `.desktop` entry via Gio, gtk-launch, or detached Exec."""
    gio_err = ""
    if Gio is not None and hasattr(Gio, "DesktopAppInfo"):
        try:
            info = Gio.DesktopAppInfo.new_from_filename(str(entry.path))
            if info is not None and info.launch([], None):
                return True, ""
        except Exception as exc:
            gio_err = str(exc)

    if shutil.which("gtk-launch"):
        try:
            proc = subprocess.run(
                ["gtk-launch", entry.desktop_id],
                capture_output=True,
                text=True,
                timeout=3.0,
            )
            if proc.returncode == 0:
                return True, ""
        except (OSError, subprocess.SubprocessError):
            pass

    argv = exec_argv(entry.exec_line)
    if not argv:
        return False, gio_err or "empty Exec"
    try:
        subprocess.Popen(
            argv,
            start_new_session=True,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return True, ""
    except OSError as exc:
        return False, str(exc)


def open_desktop_app(
    character: str,
    client: str | None,
    wm_name: str,
    apps_map: dict[str, str],
    client_of_fn: Callable[[str], str | None],
    host_app_fn: Callable[[str], str | None],
    is_qoder_fn: Callable[[str], bool] | None = None,
    search_dirs: list[Path] | None = None,
    host_defaults: dict[str, str] | None = None,
) -> OpenAppResult:
    """Focus the running AI desktop app window or launch its `.desktop`/GUI binary."""
    candidates = candidate_idents(character, client, apps_map, client_of_fn, host_app_fn, host_defaults)
    if not candidates:
        return OpenAppResult(ok=False, found=False, method="", target="")

    focused, target = focus_running_window(wm_name, candidates, is_qoder_fn=is_qoder_fn)
    if focused:
        return OpenAppResult(ok=True, found=True, method="focus", target=target)

    entry = find_desktop_entry(candidates, search_dirs=search_dirs, is_qoder_fn=is_qoder_fn)
    if entry is not None:
        ok, err = launch_desktop_entry(entry)
        return OpenAppResult(
            ok=ok,
            found=True,
            method="desktop",
            target=entry.desktop_id,
            error=err,
        )

    for cand in candidates:
        if cand not in DESKTOP_BINARIES:
            continue
        exe = shutil.which(cand)
        if exe:
            try:
                subprocess.Popen(
                    [exe],
                    start_new_session=True,
                    stdin=subprocess.DEVNULL,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                return OpenAppResult(ok=True, found=True, method="bin", target=cand)
            except OSError as exc:
                return OpenAppResult(ok=False, found=True, method="bin", target=cand, error=str(exc))

    return OpenAppResult(ok=False, found=False, method="", target="")

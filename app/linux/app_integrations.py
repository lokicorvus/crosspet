"""AI tool integrations, X11 global hotkey, and login autostart (mirrors App+Integrations.swift / App+Hotkey.swift / App+Autostart.swift)."""

from __future__ import annotations

from pathlib import Path
import json
import os
import shutil
import subprocess
import sys
import threading
import time
from typing import Callable

import gi

from gi.repository import GLib

from .app_helpers import _app_dep
from .paths import app_log


class AppIntegrationsMixin:
    """AI tool integrations, X11 global hotkey, and login autostart (mirrors App+Integrations.swift / App+Hotkey.swift / App+Autostart.swift)."""

    @property
    def integrate_script(self) -> Path | None:
        p = self.src_root / "tools" / "integrate.py"
        return p if p.exists() else None

    def run_integrate(self, args: list[str], done: Callable[[str, int], None]) -> None:
        script = self.integrate_script
        if script is None:
            done("App 里没有接入工具", -1)
            return

        def worker() -> None:
            env = dict(os.environ)
            env["PYTHONDONTWRITEBYTECODE"] = "1"
            try:
                res = subprocess.run([sys.executable, str(script), *args], capture_output=True, text=True, env=env, timeout=15)
                out = (res.stdout or "") + (res.stderr or "")
                code = res.returncode
            except Exception as exc:
                out = str(exc)
                code = -1
            GLib.idle_add(lambda: (done(out, code), False)[1])

        threading.Thread(target=worker, name="crosspet-integrate", daemon=True).start()

    @property
    def last_seen(self) -> dict[str, float]:
        raw = self.config.get_dict("seen")
        return {k: float(v) for k, v in raw.items() if isinstance(v, (int, float))}

    def refresh_seen(self) -> None:
        seen = self.last_seen
        changed = False
        for key in set(self.SEEN_KEYS.values()):
            p = self.state_dir / f"seen-{key}"
            try:
                txt = p.read_text(encoding="utf-8").strip().strip('"')
                ts = float(txt)
            except (OSError, ValueError):
                continue
            if ts > seen.get(key, 0.0):
                seen[key] = ts
                changed = True
        if changed:
            self.config.set("seen", seen)
            if self.settings_web is not None:
                self.push_settings()

    def _timer_watch_claude(self) -> bool:
        try:
            self.refresh_seen()
            if not self.ready:
                return True
            self._check_antigravity_daemon()
            claude_cfg = Path(os.environ.get("CLAUDE_CONFIG_DIR") or (Path.home() / ".claude")) / "settings.json"
            try:
                stamp = claude_cfg.stat().st_mtime
            except OSError:
                return True
            if stamp != self._claude_config_stamp:
                self._claude_config_stamp = stamp
                if self._heal_pending is not None:
                    GLib.source_remove(self._heal_pending)
                self._heal_pending = GLib.timeout_add(2000, lambda: (self._heal_integrations(), False)[1])
        except Exception as exc:
            _app_dep("app_log", app_log)(f"定时任务出错（watch_claude）：{exc!r}")
        return True

    def _heal_integrations(self) -> None:
        self._heal_pending = None
        now = time.time()
        self._heal_times = [t for t in self._heal_times if now - t < 3600]
        if len(self._heal_times) >= 6 or self.integrate_script is None:
            return

        def done(out: str, code: int) -> None:
            if code != 0:
                return
            last = out.strip().splitlines()[-1] if out.strip() else "[]"
            try:
                healed = json.loads(last)
            except ValueError:
                return
            if isinstance(healed, list) and healed:
                self._heal_times.append(time.time())
                _app_dep("app_log", app_log)(f"接回被冲掉的接入 {healed}")
                self.js("configHealed()")
                self.refresh_integrated()

        self.run_integrate(["heal"], done)

    def refresh_integrated(self) -> None:
        def done(out: str, _code: int) -> None:
            last = out.strip().splitlines()[-1] if out.strip() else "[]"
            try:
                lst = json.loads(last)
                self.integrated = lst if isinstance(lst, list) else []
            except ValueError:
                self.integrated = []
            self.push_settings()

        self.run_integrate(["installed"], done)
        self.refresh_plugins()

    def refresh_plugins(self, tell_pet: bool = False) -> None:
        def done(out: str, code: int) -> None:
            if code != 0:
                return
            last = out.strip().splitlines()[-1] if out.strip() else ""
            try:
                obj = json.loads(last)
            except ValueError:
                return
            if isinstance(obj, list):
                self.plugin_status = last
                if tell_pet:
                    self.js(f"setPluginUpdates({last})")
                self.push_settings()

        self.run_integrate(["plugins"], done)

    def integrate(self, action: str, target: str) -> None:
        t = next((x for x in self.INTEGRATION_TARGETS if x[0] == target), None)
        if t is None or action not in ("install", "uninstall"):
            return

        def done(out: str, code: int) -> None:
            missing = "没找到" in out
            title = f"{t[1]}：" + (
                "没有完成" if code != 0 else "没有接入：没找到这个 AI 的配置" if missing else "已接入" if action == "install" else "已撤销"
            )
            detail = "\n".join(line for line in out.strip().splitlines() if "已备份" not in line)
            self._show_dialog(title, detail, is_warning=(code != 0 or missing))
            self.refresh_integrated()

        self.run_integrate([action, target], done)

    def _register_hotkey(self) -> None:
        self.hotkey_failed = False
        if self.wm.name != "x11":
            self.tray.refresh_menu()
            return
        hk = self.hide_hotkey
        if hk == "off":
            self.wm.unregister_hotkey()
        else:
            ok = self.wm.register_hotkey(hk, self.toggle_hidden)
            self.hotkey_failed = not ok
        self.tray.refresh_menu()

    @property
    def _autostart_desktop_path(self) -> Path:
        xdg = os.environ.get("XDG_CONFIG_HOME")
        base = Path(xdg) if xdg else (Path.home() / ".config")
        return base / "autostart" / "crosspet.desktop"

    def is_login_autostart(self) -> bool:
        return self._autostart_desktop_path.exists()

    def toggle_login(self) -> None:
        p = self._autostart_desktop_path
        if p.exists():
            try:
                p.unlink()
            except OSError:
                pass
            return
        local_bin = Path.home() / ".local" / "bin" / "crosspet"
        exec_cmd = str(local_bin) if local_bin.exists() else (shutil.which("crosspet") or f"{sys.executable} -m app.linux.main")
        content = (
            "[Desktop Entry]\n"
            "Type=Application\n"
            "Name=CrossPet\n"
            "Comment=Cross-AI Desktop Pet\n"
            f"Exec={exec_cmd}\n"
            "Icon=crosspet\n"
            "Terminal=false\n"
            "Categories=Utility;\n"
            "X-GNOME-Autostart-enabled=true\n"
        )
        try:
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(content, encoding="utf-8")
        except OSError as exc:
            self._show_dialog("设置失败", str(exc), is_warning=True)

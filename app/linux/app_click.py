"""Double-click to open AI app and per-character desktop app targeting (mirrors App+AppClick.swift / DesktopApps.cs)."""

from __future__ import annotations

import json
import threading
from typing import Any, Callable

import gi

gi.require_version("Gtk", "3.0")
from gi.repository import GLib, Gtk

from . import lang
from .app_helpers import _app_dep
from .desktop_apps import ClickCounter, ai_targets, installed_apps, open_chosen_app, open_desktop_app as open_linux_desktop_app
from .paths import app_log
from .window import eval_js


class AppClickMixin:
    """Double-click to open AI app and per-character desktop app targeting (mirrors App+AppClick.swift / DesktopApps.cs)."""

    def pet_clicked(
        self,
        count: int,
        x: float,
        y: float,
        run_js: Callable[[str], None],
        counter: ClickCounter | None = None,
    ) -> None:
        at = f"{x:.1f}, {y:.1f}"
        mode = self.app_click_mode
        if mode == "single":
            run_js(f"appClick({at})")
        elif mode == "double" and count >= 2:
            if counter is not None:
                counter.reset()
            run_js(f"appClick({at})")
        else:
            run_js(f"handleClick('pat', {at})")

    def send_installed_apps(self) -> None:
        """设置页要程序列表：后台扫，扫完交回去"""

        mapped = set(self.app_to_character)

        def worker() -> None:
            try:
                names = (self.root / "web" / "ai-apps.txt").read_text(encoding="utf-8").casefold().splitlines()
            except OSError:
                names = []
            entries = ai_targets(_app_dep("installed_apps", installed_apps)(), mapped, set(names))
            apps = [{"id": e.desktop_id, "name": e.name} for e in entries]

            def finish() -> bool:
                self.offered_apps = apps
                if self.settings_web is not None:
                    _app_dep("eval_js", eval_js)(self.settings_web, f"setApps({json.dumps(apps, ensure_ascii=False)}, true)")
                return False

            GLib.idle_add(finish)

        threading.Thread(target=worker, name="crosspet-list-apps", daemon=True).start()

    def pick_app(self, character: str) -> None:
        """只让系统返回已安装的桌面项，不接收网页传来的路径或启动命令。"""
        if character not in self.character_ids or self.settings_win is None:
            return
        dialog = _app_dep("Gtk", Gtk).AppChooserDialog.new_for_content_type(
            self.settings_win, _app_dep("Gtk", Gtk).DialogFlags.MODAL | _app_dep("Gtk", Gtk).DialogFlags.DESTROY_WITH_PARENT, "application/octet-stream")
        dialog.set_title(lang.t("选择桌面应用"))
        dialog.get_widget().set_show_all(True)

        def finish(chooser: Gtk.AppChooserDialog, response: int) -> None:
            info = chooser.get_app_info() if response == _app_dep("Gtk", Gtk).ResponseType.OK else None
            chooser.destroy()
            if not info or character not in self.character_ids:
                return
            desktop_id = (info.get_id() or "").removesuffix(".desktop")
            hit = next((e for e in _app_dep("installed_apps", installed_apps)() if e.desktop_id == desktop_id), None)
            if hit is None or desktop_id == "crosspet":
                if self.settings_web is not None:
                    _app_dep("eval_js", eval_js)(self.settings_web, "appPickFailed()")
                return
            targets = self.app_targets
            targets[character] = {"id": hit.desktop_id, "name": hit.name, "manual": True}
            self.config.set("appTargets", targets)
            self.push_settings()

        dialog.connect("response", finish)
        dialog.show()

    def set_app_target(self, character: str, app: Any) -> None:
        """设置页选了（app 为空 = 改回自动）。只认刚才列出去的程序"""
        if character not in self.character_ids:
            return
        targets = self.app_targets
        if app is None:
            targets.pop(character, None)
        else:
            hit = next((a for a in self.offered_apps if isinstance(app, dict) and a["id"] == app.get("id")), None)
            if hit is None:
                return
            targets[character] = hit
        self.config.set("appTargets", targets)

    def open_desktop_app(self, character: str, client: str | None, run_js: Callable[[str], None]) -> None:
        apps_map = dict(getattr(self, "app_to_character", {}) or {})
        chosen = self.app_targets.get(character)  # 给她选过应用（设置「打开哪个应用」）：一律开那个

        def worker() -> None:
            res = _app_dep("open_chosen_app", open_chosen_app)(chosen["id"], self.wm.name) if chosen else _app_dep("open_linux_desktop_app", open_linux_desktop_app)(
                character=character,
                client=client,
                wm_name=self.wm.name,
                apps_map=apps_map,
                client_of_fn=self.client_of,
                host_app_fn=self.host_app,
                is_qoder_fn=self.is_qoder,
                host_defaults=self.HOST_DEFAULTS,
            )

            def finish() -> bool:
                if res.ok:
                    _app_dep("app_log", app_log)(f"点她打开应用：{character}@{client or '-'} → {res.target} ({res.method})")
                elif not res.found:
                    _app_dep("app_log", app_log)(f"点她打开应用：{character}@{client or '-'} 没找到对应的桌面应用")
                    run_js("say('没找到对应的桌面应用')")
                else:
                    _app_dep("app_log", app_log)(f"点她打开应用：{res.target} 没能打开：{res.error}")
                    run_js("say('桌面应用没能打开')")
                return False

            GLib.idle_add(finish)

        threading.Thread(target=worker, name="crosspet-open-app", daemon=True).start()

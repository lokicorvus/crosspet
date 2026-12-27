"""本地用户插件的消息转发。与 GTK 无关，主页面管理启用与卸载。"""

from __future__ import annotations

import base64
import json
import os
import re
from pathlib import Path
from typing import Any, Callable

from .paths import plugin_list


# 启用名单和插件数据的备份，放在数据目录里、plugins 文件夹外面。原样存取，内容和对齐规则归网页（plugin-store.js）
STATE_FILE = "plugins-state.json"


def save_state(root: Path, text: str) -> None:
    path = root / STATE_FILE
    try:
        root.mkdir(parents=True, exist_ok=True)
        tmp = path.with_name(f".{path.name}.{os.getpid()}.tmp")
        tmp.write_text(text, encoding="utf-8")
        tmp.replace(path)
    except (OSError, ValueError):
        pass


def restore_code(root: Path) -> str:
    """没有这个文件传 null；有但读不到传 false，网页就不会拿自己那份旧的盖掉它"""
    try:
        return f"restorePlugins({json.dumps((root / STATE_FILE).read_bytes().decode('utf-8', 'replace'))})"
    except FileNotFoundError:
        return "restorePlugins(null)"
    except OSError:
        return "restorePlugins(false)"


def handle_pet(app: Any, body: dict[str, Any], evaluate: Callable) -> bool:
    if isinstance(body.get("pluginUI"), dict):
        app.plugin_panels.handle(body["pluginUI"])
        return True
    if body.get("scanPlugins") is True:
        folder = app.root / "plugins"
        disabled = (folder / ".disabled").exists()
        listing = [] if disabled else plugin_list(folder)
        app.js(f"setPlugins({json.dumps(listing)}, {json.dumps(app.version)}, {json.dumps(disabled)})")
        return True
    if body.get("pluginRestore") is True:
        app.js(restore_code(app.root))
        return True
    if isinstance(body.get("pluginStore"), str):
        save_state(app.root, body["pluginStore"])
        return True
    if isinstance(body.get("userPluginView"), str):
        if app.settings_web is not None:
            evaluate(app.settings_web, f"setUserPlugins({json.dumps(body['userPluginView'])})")
        return True
    cid = body.get("pluginCharacter")
    if isinstance(cid, str) and cid in app.character_ids:
        app.switch_to(cid, why="plugin")
        app.push_settings()
        return True
    return False


def handle_settings(app: Any, msg: dict[str, Any]) -> None:
    if msg.get("op") == "folder":
        app._open_external(str(app.root / "plugins"))
    elif msg.get("op") == "guide":
        app._open_external(str(app.root / "web" / "插件开发.md"))
    else:
        app.js(f"userPluginCommand({json.dumps(msg)})")


class PluginPanels:
    """只传递数据和窗口令牌。面板销毁后旧网页的消息不再转给主桌宠。"""

    def __init__(self, app: Any, evaluate: Callable) -> None:
        self.app = app
        self.evaluate = evaluate
        self.entries: list[tuple[str, str]] = []
        self.windows: dict[str, dict] = {}

    def send(self, **message: Any) -> None:
        self.app.js(f"pluginUIMessage({json.dumps(message)})")

    def reset(self) -> None:
        if self.entries:
            self.entries.clear()
            self.app.tray.refresh_menu()
        previous = list(self.windows.values())
        self.windows.clear()
        for item in previous:
            item["win"].destroy()

    def append_menu(self, menu: Any, gtk: Any) -> None:
        if not self.entries:
            return
        group = gtk.MenuItem(label="插件")
        children = gtk.Menu()
        submenus: dict[str, Any] = {}
        for key, label, g in self.entries:
            entry = gtk.MenuItem(label=label)
            entry.connect("activate", lambda _, k=key: self.send(op="menu", key=k))
            if not g:
                children.append(entry)
                continue
            if g not in submenus:
                sub = gtk.Menu()
                holder = gtk.MenuItem(label=g)
                holder.set_submenu(sub)
                children.append(holder)
                submenus[g] = sub
            submenus[g].append(entry)
        group.set_submenu(children)
        menu.append(group)

    def handle(self, msg: dict[str, Any]) -> None:
        op = msg.get("op")
        if op == "menu":
            entries = msg.get("entries")
            if isinstance(entries, list):
                self.entries = [(e["key"], e["label"], e.get("group") or "") for e in entries
                    if isinstance(e, dict)
                    and isinstance(e.get("key"), str) and isinstance(e.get("label"), str)]
                self.app.tray.refresh_menu()
            return
        token = msg.get("token")
        if not isinstance(token, str) or not token:
            return
        panel = self.windows.get(token)
        if op == "close":
            if panel:
                self.windows.pop(token)
                panel["win"].destroy()
            return
        if op == "focus":
            if panel:
                panel["win"].present()
            return
        if op not in ("open", "update") or not isinstance(msg.get("view"), dict):
            return
        blocks = msg["view"].get("blocks", [])
        count = 0
        for block in blocks if isinstance(blocks, list) else []:
            if not isinstance(block, dict) or block.get("type") != "image":
                continue
            block.pop("data", None)
            count += 1
            path = block.get("file")
            if count > 8 or not isinstance(path, str) or not re.fullmatch(
                r"plugins/[a-zA-Z0-9_-]{1,64}/assets/[a-zA-Z0-9_-]{1,80}\.(?:png|jpg|jpeg|webp)|characters/[a-zA-Z0-9_-]{1,80}/avatar\.webp", path
            ):
                continue
            try:
                image = self.app.root.resolve() / path
                if image.resolve() != image or not image.is_file() or not 0 < image.stat().st_size <= 262144:
                    continue
                with image.open("rb") as stream:
                    data = stream.read(262145)
                if len(data) <= 262144:
                    block["data"] = base64.b64encode(data).decode("ascii")
            except (OSError, RuntimeError):
                pass
        code = f"renderPanel({json.dumps(msg['view'])})"
        if panel:
            panel["code"] = code
            if panel.get("web") is not None:
                self.evaluate(panel["web"], code)
            return
        if op != "open" or not isinstance(msg.get("title"), str):
            return
        panel = {"code": code}
        self.windows[token] = panel

        def loaded(web: Any) -> None:
            if self.windows.get(token) is panel:
                panel["web"] = web
                self.evaluate(web, panel["code"])

        def action(body: Any) -> None:
            if self.windows.get(token) is panel and isinstance(body, dict):
                self.send(op="action", token=token, body=body)

        def closed() -> None:
            if self.windows.get(token) is panel:
                self.windows.pop(token)
                self.send(op="closed", token=token)

        try:
            panel["win"], _ = self.app._open_secondary(
                msg["title"], "crosspet-plugin", 440, self.app._fit_height(560),
                "web/plugin-panel.html", "pluginPanel", action, loaded, closed,
            )
        except Exception:
            closed()
            raise

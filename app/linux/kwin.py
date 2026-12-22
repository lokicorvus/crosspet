"""Receive focused window updates from a temporary KWin 6 script."""

from __future__ import annotations

import json
import tempfile
from pathlib import Path
from typing import Any, Callable

from gi.repository import Gio, GLib

from .paths import app_log

_SERVICE = "org.kde.KWin"
_PLUGIN = "org.crosspet.ActiveWindow"
_INTERFACE = Gio.DBusNodeInfo.new_for_xml("""
<node>
  <interface name="org.crosspet.KWin">
    <method name="Changed"><arg type="s" direction="in"/></method>
  </interface>
</node>
""").interfaces[0]


class KWinWatcher:
    """The script sends to our unique bus name. Only accept the current KWin owner."""

    def __init__(self, update: Callable[[dict[str, Any] | None], None]):
        self._update = update
        self._bus: Gio.DBusConnection | None = None
        self._owner = ""
        self._registration = 0
        self._loaded = False
        self.status = "waiting"
        self._watch = Gio.bus_watch_name(
            Gio.BusType.SESSION, _SERVICE, Gio.BusNameWatcherFlags.NONE,
            self._appeared, self._vanished,
        )

    def _call(self, method: str, args: GLib.Variant | None, script: int | None = None) -> tuple:
        path = "/Scripting" if script is None else f"/Scripting/Script{script}"
        interface = "org.kde.kwin.Scripting" if script is None else "org.kde.kwin.Script"
        return self._bus.call_sync(
            self._owner, path, interface, method, args, None,
            Gio.DBusCallFlags.NO_AUTO_START, 1000, None,
        ).unpack()

    def _appeared(self, bus: Gio.DBusConnection, _name: str, owner: str) -> None:
        self._bus, self._owner = bus, owner
        try:
            self._registration = bus.register_object("/CrossPet", _INTERFACE, self._changed)
            # 上一次异常退出可能遗留一个发往旧连接的脚本。用固定名字回收它。
            plugin = GLib.Variant("(s)", (_PLUGIN,))
            if self._call("isScriptLoaded", plugin)[0]:
                self._call("unloadScript", plugin)
            source = Path(__file__).with_name("kwin.js").read_text(encoding="utf-8")
            with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8",
                                             dir=GLib.get_user_runtime_dir()) as f:
                f.write(f"const crosspetBus = {json.dumps(bus.get_unique_name())}\n")
                f.write(source)
                f.flush()
                script_id, = self._call("loadScript", GLib.Variant("(ss)", (f.name, _PLUGIN)))
                if script_id < 0:
                    raise RuntimeError("loadScript failed")
                self._loaded = True
                self._call("run", None, script_id)
            self.status = "waiting"
        except (GLib.Error, OSError, RuntimeError) as exc:
            app_log(f"KWin 前台检测不可用：{exc}")
            self._detach()

    def _changed(self, _bus, sender, _path, _interface, _method, params, invocation) -> None:
        if sender != self._owner:
            invocation.return_dbus_error("org.freedesktop.DBus.Error.AccessDenied", "KWin only")
            return
        invocation.return_value(None)
        try:
            data = json.loads(params.unpack()[0])
            if data is None or isinstance(data, dict):
                self.status = "running"
                self._update(data)
        except (ValueError, TypeError):
            app_log("KWin 前台信息格式不正确")

    def _vanished(self, _bus, _name) -> None:
        self._loaded = False  # KWin 已经退出，不能对新进程卸载旧脚本
        self._detach()
        self._update(None)

    def _detach(self) -> None:
        if self._loaded:
            try:
                self._call("unloadScript", GLib.Variant("(s)", (_PLUGIN,)))
            except GLib.Error as exc:
                app_log(f"卸载 KWin 脚本失败：{exc}")
        if self._registration:
            self._bus.unregister_object(self._registration)
        self._loaded = False
        self._registration = 0
        self._owner = ""
        self._bus = None
        self.status = "unavailable"

    def stop(self) -> None:
        Gio.bus_unwatch_name(self._watch)
        self._detach()

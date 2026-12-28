"""Shared utility helpers for the modular CrossPet Linux application shell."""

from __future__ import annotations

import json
import platform
import sys
import time
from pathlib import Path
from typing import Any


def _app_dep(name: str, default: Any) -> Any:
    """Resolve rebind-patchable globals through app.linux.app so existing unit test mocks work."""
    mod = sys.modules.get(f"{__package__}.app")
    return getattr(mod, name, default) if mod is not None else default


def _js_quote(s: str) -> str:
    return json.dumps(s, ensure_ascii=False)


def _hm(ts: float) -> str:
    return time.strftime("%H:%M", time.localtime(ts))


def _clock(ts: float | None = None) -> str:
    return time.strftime("%m-%d %H:%M", time.localtime(ts if ts is not None else time.time()))


def _ago_text(ts: float | None) -> str:
    if ts is None:
        return "从没收到"
    d = time.time() - ts
    if d >= 86400:
        return f"{int(d / 86400)} 天前"
    if d >= 3600:
        return f"{int(d / 3600)} 小时前"
    if d >= 60:
        return f"{int(d / 60)} 分钟前"
    return "刚刚"


def _os_summary() -> str:
    pretty = ""
    try:
        for line in Path("/etc/os-release").read_text(encoding="utf-8", errors="ignore").splitlines():
            if line.startswith("PRETTY_NAME="):
                pretty = line.split("=", 1)[1].strip().strip('"')
                break
    except OSError:
        pass
    arch = platform.machine() or "x86_64"
    return f"{pretty or 'Linux'} {arch}"

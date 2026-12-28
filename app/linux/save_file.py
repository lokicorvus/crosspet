"""导出 / 导入存档的文件部分，与 GTK 无关。导入：整份连编号一次写进 import-pending.json，再从它写出三份文件和编号；
中途断电，下次启动接着做完。和 Mac 的 SaveFile.swift 是同一套，设计 docs/superpowers/specs/2026-12-25-导出导入存档-design.md"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .paths import _atomic_write_text

MAX_BYTES = 5 * 1024 * 1024
KEEP_BACKUPS = 5
PARTS = ("notebook", "cards", "friendship")
BACKUP_PREFIX = "CrossPet-存档-备份-"


def read(path: Path) -> dict[str, Any] | None:
    try:
        obj = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return obj if isinstance(obj, dict) else None


def write(path: Path, obj: dict[str, Any]) -> None:
    _atomic_write_text(path, json.dumps(obj, ensure_ascii=False, sort_keys=True))


def _whole(save: Any) -> bool:
    return isinstance(save, dict) and all(isinstance(save.get(p), dict) for p in PARTS)


class SaveFile:
    def __init__(self, root: Path) -> None:
        self.root = root
        self.pending = root / "import-pending.json"
        self.stamp_file = root / "save-stamp.json"
        self.backups = root / "backups"

    def file(self, part: str) -> Path:
        return self.root / f"{part}.json"

    @property
    def stamp(self) -> str | None:
        value = (read(self.stamp_file) or {}).get("id")
        return value if isinstance(value, str) else None

    def pack(self, version: str, names: dict[str, Any], skins: dict[str, Any]) -> dict[str, Any]:
        """现在的进度打成一份"""
        save: dict[str, Any] = {
            "app": "CrossPet", "kind": "save", "v": 1, "appVersion": version,
            "exportedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "names": names, "skins": skins,
        }
        for part in PARTS:
            obj = read(self.file(part))
            if obj is not None:
                save[part] = obj
        return save

    def backup(self, save: dict[str, Any], now: datetime | None = None) -> Path:
        """导入前的备份：写不成就抛，外面不许接着导入。只留最近几份，只删自己建的"""
        self.backups.mkdir(parents=True, exist_ok=True)
        stamp = (now or datetime.now()).strftime("%Y-%m-%d-%H%M%S-%f")[:-3]
        path = self.backups / f"{BACKUP_PREFIX}{stamp}.json"
        write(path, save)
        for old in sorted(self.backups.glob(f"{BACKUP_PREFIX}*.json"))[:-KEEP_BACKUPS]:
            try:
                old.unlink()
            except OSError:
                pass
        return path

    def stage(self, save: dict[str, Any], stamp: str) -> None:
        if not _whole(save):
            raise ValueError("存档缺了一部分")
        write(self.pending, {"id": stamp, "save": save})

    def apply(self) -> dict[str, Any] | None:
        """把待导入的那份写进去。没有待导入的返回 None；做成了返回那份（名字、衣服由外面存）；
        写到一半失败：三份文件恢复原样、待导入的删掉，抛出去"""
        if not self.pending.exists():
            return None
        body = read(self.pending) or {}
        stamp, save = body.get("id"), body.get("save")
        if not isinstance(stamp, str) or not _whole(save) or stamp == self.stamp:   # 坏的，或者上次做完了只是没删掉
            self._drop(self.pending)
            return None
        old = {p: self.file(p).read_text(encoding="utf-8") if self.file(p).is_file() else None for p in PARTS}
        try:
            for part in PARTS:
                write(self.file(part), save[part])
            write(self.stamp_file, {"id": stamp})
        except OSError:
            for part, text in old.items():
                if text is None:
                    self._drop(self.file(part))
                    continue
                try:
                    _atomic_write_text(self.file(part), text)
                except OSError:
                    pass
            self._drop(self.pending)
            raise
        self._drop(self.pending)
        return save

    @staticmethod
    def _drop(path: Path) -> None:
        try:
            path.unlink()
        except OSError:
            pass

"""Save export/import UI and staged recovery (mirrors App+Save.swift / Pet.Save.cs)."""

from __future__ import annotations

from pathlib import Path
import json
import time
import uuid
from typing import Any, Callable

import gi

gi.require_version("Gtk", "3.0")
from gi.repository import Gtk

from . import lang, save_file
from .app_helpers import _app_dep, _js_quote
from .paths import app_log
from .window import eval_js


class AppSaveMixin:
    """Save export/import UI and staged recovery (mirrors App+Save.swift / Pet.Save.cs)."""

    def _current_save(self) -> dict[str, Any]:
        return save_file.SaveFile(self.root).pack(self.version, self.config.get_dict("names"), self.config.get_dict("skins"))

    def _save_done(self, error: str = "") -> None:
        if self.settings_web is not None:
            _app_dep("eval_js", eval_js)(self.settings_web, f"saveDone({json.dumps({'ok': not error, 'error': error}, ensure_ascii=False)})")

    def _choose_save(self, export: bool, done: Callable[[Path], None]) -> None:
        if self.settings_win is None:
            return
        dialog = _app_dep("Gtk", Gtk).FileChooserNative.new(
            lang.t("导出…" if export else "导入…"), self.settings_win,
            _app_dep("Gtk", Gtk).FileChooserAction.SAVE if export else _app_dep("Gtk", Gtk).FileChooserAction.OPEN, None, None)
        if export:
            dialog.set_do_overwrite_confirmation(True)
            dialog.set_current_name(f"CrossPet-{lang.t('存档')}-{time.strftime('%Y-%m-%d')}.json")
        else:
            only = _app_dep("Gtk", Gtk).FileFilter()
            only.set_name("JSON")
            only.add_pattern("*.json")
            dialog.add_filter(only)

        def finish(chooser: Any, response: int) -> None:
            name = chooser.get_filename() if response == _app_dep("Gtk", Gtk).ResponseType.ACCEPT else None
            chooser.destroy()
            self._save_dialog = None
            if name:
                done(Path(name))

        dialog.connect("response", finish)
        self._save_dialog = dialog   # 不留着引用会被回收，窗口跟着消失
        dialog.show()

    def export_save(self) -> None:
        def done(path: Path) -> None:
            try:
                save_file.write(path, self._current_save())
            except OSError as e:
                _app_dep("app_log", app_log)(f"导出存档失败: {e}")
                self._save_done("没能导出，换个位置再试")

        self._choose_save(True, done)

    def pick_save(self) -> None:
        def done(path: Path) -> None:
            text = None
            try:
                if path.stat().st_size > save_file.MAX_BYTES:
                    self._save_done("文件太大了，不像是 CrossPet 的存档")
                    return
                text = path.read_text(encoding="utf-8")
            except (OSError, ValueError) as e:
                _app_dep("app_log", app_log)(f"读存档失败: {e}")
            if self.settings_web is not None:
                _app_dep("eval_js", eval_js)(self.settings_web, f"savePicked({json.dumps({'text': text, 'current': self._current_save()}, ensure_ascii=False)})")

        self._choose_save(False, done)

    def import_save(self, save: dict[str, Any]) -> None:
        """设置页点了「换成这份」：先备份，再写，再重载桌宠页面（载入完在 restore 之前整份换）"""
        files = save_file.SaveFile(self.root)
        try:
            files.backup(self._current_save())
        except OSError as e:
            _app_dep("app_log", app_log)(f"导入前备份失败: {e}")
            self._save_done("没能备份现在的进度，所以没有导入")
            return
        self.importing_save = True
        if getattr(self, "cards_win", None) is not None:
            self.cards_win.destroy()
            self.cards_win = None
            self.cards_web = None
        self.close_notebook(animated=False)
        try:
            files.stage(save, uuid.uuid4().hex)
            done = self.apply_pending_save()
        except (OSError, ValueError) as e:
            _app_dep("app_log", app_log)(f"导入存档失败: {e}")
            done = False
        if not done:
            self.importing_save = False
            self._save_done("没写进去，已经换回原来的进度")
            return
        self.surface.reload()
        self._save_done()

    def apply_pending_save(self) -> bool:
        """启动时也调一次：上次导入到一半断电的接着做完"""
        try:
            save = save_file.SaveFile(self.root).apply()
        except OSError as e:
            _app_dep("app_log", app_log)(f"导入存档失败，换回原来的: {e}")
            return False
        if save is None:
            return False
        for key in ("names", "skins"):
            self.config.set(key, save[key] if isinstance(save.get(key), dict) else {})
        _app_dep("app_log", app_log)("导入了存档")
        return True

    def adopt_save_code(self) -> str:
        """放在 restore 之前执行的一句；没导入过是空的"""
        stamp = save_file.SaveFile(self.root).stamp
        if not stamp:
            return ""
        return (f"adoptSave({{ stamp: {_js_quote(stamp)}, notebook: {self._saved_notebook_json()}, "
                f"cards: {self.saved_cards_json()}, friendship: {self._saved_friendship_json()} }}); ")

    def open_backups(self) -> None:
        folder = save_file.SaveFile(self.root).backups
        try:
            folder.mkdir(parents=True, exist_ok=True)
        except OSError as e:
            _app_dep("app_log", app_log)(f"建备份文件夹失败: {e}")
            return
        self._open_external(str(folder))

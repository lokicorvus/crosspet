"""Cards window, pack index/download bridge, and community submission focus handling (mirrors App+Cards.swift / Pet.Cards.cs)."""

from __future__ import annotations

from pathlib import Path
import json
import os
import threading
import urllib.error
import urllib.request
from typing import Any

import gi

gi.require_version("Gdk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import GLib, Gdk, WebKit2

from . import lang
from .app_helpers import _app_dep
from .packs import PackDownloader, PackStore
from .paths import app_log
from .window import eval_js


class AppCardsMixin:
    """Cards window, pack index/download bridge, and community submission focus handling (mirrors App+Cards.swift / Pet.Cards.cs)."""

    @property
    def cards_file(self) -> Path:
        return self.root / "cards.json"

    def save_cards_file(self, store: dict[str, Any]) -> None:
        self._save_json_file(self.cards_file, store)

    def saved_cards_json(self) -> str:
        try:
            raw = self.cards_file.read_text(encoding="utf-8")
            obj = json.loads(raw)
            if isinstance(obj, dict):
                return raw
        except (OSError, ValueError):
            pass
        return "null"

    def card_sets(self) -> list[dict[str, Any]]:
        cards_dir = self.root / "cards"
        if not cards_dir.is_dir():
            return []
        out: list[dict[str, Any]] = []
        try:
            names = sorted(p.name for p in cards_dir.iterdir() if p.is_dir())
        except OSError:
            return []
        for name in names:
            try:
                obj = json.loads((cards_dir / name / "cards.json").read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            if isinstance(obj, dict):
                out.append({"id": name, "base": f"../cards/{name}/", "data": obj})
        return out

    def cards_installed(self, sets: list[dict[str, Any]]) -> dict[str, str]:
        cards_dir = self.root / "cards"
        installed: dict[str, str] = {}
        for item in sets:
            sid = item.get("id")
            if isinstance(sid, str):
                ver = PackStore.installed_version(cards_dir / sid)
                if ver:
                    installed[sid] = ver
        return installed

    def cards_payload(self) -> dict[str, Any]:
        sets = self.card_sets()
        payload: dict[str, Any] = {
            "sets": sets,
            "installed": self.cards_installed(sets),
            "app": self.version,
            "spriteBase": "../",
            "names": dict(getattr(self, "display_names", {}) or {}),
            "lang": lang.current(),
            "test": bool(getattr(self, "cards_test", False)),
        }
        if not bool(getattr(self, "cards_test", False)):
            local = os.environ.get("CROSSPET_COMMUNITY_LOCAL")
            if local:
                payload["communityLocal"] = local
        cid = getattr(self, "current_id", None)
        accents = getattr(self, "accents", {}) or {}
        if cid and cid in accents:
            payload["accent"] = accents[cid]
        return payload

    def _cards_window_title(self, test: bool | None = None) -> str:
        is_test = bool(getattr(self, "cards_test", False)) if test is None else test
        base = lang.t("CrossPet 卡册")
        return f"{base} · {lang.t('测试模式')}" if is_test else base

    def fetch_cards_index(self) -> None:
        name = PackDownloader.cards_index_name(self.version)
        url = f"{PackDownloader.base_url(self.REPO_SLUG)}/packs/{name}"

        def worker() -> None:
            result_json = "null"
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "CrossPet-Linux"})
                with PackDownloader.open_url(req, timeout=15) as resp:
                    if getattr(resp, "status", 200) == 200:
                        obj = json.loads(resp.read().decode("utf-8"))
                        if isinstance(obj, dict):
                            result_json = json.dumps(obj, ensure_ascii=False)
            except Exception:
                result_json = "null"

            def deliver() -> bool:
                if result_json == "null":
                    _app_dep("app_log", app_log)(f"弹包索引 {name} 取不到")
                wv = getattr(self, "cards_web", None)
                if wv is not None:
                    _app_dep("eval_js", eval_js)(wv, f"setCardsIndex({result_json})")
                return False

            GLib.idle_add(deliver)

        threading.Thread(target=worker, name="crosspet-cards-index", daemon=True).start()

    def cards_pack_changed(self, m: dict[str, Any]) -> None:
        sid = m.get("id") if isinstance(m.get("id"), str) else ""
        state = m.get("state") if isinstance(m.get("state"), str) else ""
        if state != "downloading":
            _app_dep("app_log", app_log)(f"弹包 {sid}：{state} {m.get('error') or ''}")
        states = getattr(self, "cards_pack_states", None)
        if states is None:
            states = {}
            self.cards_pack_states = states
        if sid:
            states[sid] = m
        wv = getattr(self, "cards_web", None)
        if wv is None:
            return
        if state == "done":
            _app_dep("eval_js", eval_js)(wv, f"setCards({json.dumps(self.cards_payload(), ensure_ascii=False)})")
        _app_dep("eval_js", eval_js)(wv, f"packState({json.dumps(m, ensure_ascii=False)})")

    def open_cards(self, _item: Any = None) -> None:
        self.show_cards(test=False)

    def open_cards_test(self, _item: Any = None) -> None:
        self.show_cards(test=True)

    def show_cards(self, test: bool) -> None:
        win = getattr(self, "cards_win", None)
        if win is not None and bool(getattr(self, "cards_test", False)) != test:
            win.destroy()
            self.cards_win = None
            self.cards_web = None
            win = None
        self.cards_test = test
        if win is not None:
            win.present()
            self.apply_hidden_state()
            self.apply_layer()
            return

        def on_load(_wv: WebKit2.WebView) -> None:
            self.apply_hidden_state()
            self.apply_layer()

        def on_close() -> None:
            self.cards_win = None
            self.cards_web = None
            self._get_sounds().stop("cardSounds")
            self.apply_hidden_state()
            self.apply_layer()
            self.refresh_cards_badge()

        self.cards_win, self.cards_web = self._open_secondary(
            self._cards_window_title(test),
            "crosspet-cards",
            960,
            self._fit_height(700),
            "web/cards.html",
            "cards",
            self.handle_cards,
            on_load,
            on_close,
        )
        try:
            self.cards_win.set_size_request(720, 520)
            self.cards_web.set_background_color(Gdk.RGBA(0x15 / 255.0, 0x13 / 255.0, 0x1A / 255.0, 1.0))
        except Exception:
            pass
        def on_active(w: Any, *_a: Any) -> None:
            self.apply_hidden_state()
            self.apply_layer()
            try:
                if hasattr(w, "is_active") and w.is_active():
                    GLib.idle_add(self._focus_cards_web)
            except Exception:
                pass

        try:
            self.cards_win.connect("notify::is-active", on_active)
        except Exception:
            pass
        try:
            self.cards_win.connect("key-press-event", self._on_cards_key_press)
        except Exception:
            pass
        self.apply_hidden_state()
        self.apply_layer()

    def _focus_cards_web(self) -> bool:
        """选图片的窗口关掉后，键盘焦点可能留在外层窗口，网页收不到 Esc；交回给网页"""
        win = getattr(self, "cards_win", None)
        wv = getattr(self, "cards_web", None)
        if win is None or wv is None:
            return False
        try:
            if hasattr(win, "is_active") and not win.is_active():
                return False
            wv.grab_focus()
        except Exception:
            pass
        return False

    def _on_cards_key_press(self, _win: Any, ev: Any) -> bool:
        """焦点没交回网页时 Esc 只到得了外层窗口：转给 shellEscape()（网页自己收到过会去重）"""
        if getattr(ev, "keyval", None) == Gdk.KEY_Escape:
            wv = getattr(self, "cards_web", None)
            if wv is not None:
                _app_dep("eval_js", eval_js)(wv, "typeof shellEscape === 'function' && shellEscape()")
        return False

    def handle_cards(self, body: Any) -> None:
        if not isinstance(body, dict):
            return
        wv = getattr(self, "cards_web", None)
        if wv is None:
            return
        snd = body.get("cardSound")
        if isinstance(snd, str):
            self._get_sounds().card(snd, self.root)
            return
        if body.get("cardsReady") is True:
            states = getattr(self, "cards_pack_states", {}) or {}
            parts = [
                f"{self.adopt_save_code()}restoreCards({self.saved_cards_json()})",
                f"setCards({json.dumps(self.cards_payload(), ensure_ascii=False)})",
            ]
            for sid in sorted(states):
                parts.append(f"packState({json.dumps(states[sid], ensure_ascii=False)})")
            _app_dep("eval_js", eval_js)(wv, "; ".join(parts))
        if not bool(getattr(self, "cards_test", False)) and isinstance(body.get("cardsStore"), dict):
            self.save_cards_file(body["cardsStore"])
        if body.get("cardsIndex") is True:
            self.fetch_cards_index()
        if body.get("cardsFocus") is True:
            GLib.timeout_add(100, self._focus_cards_web)  # 等选图片的窗口收完尾
        pack_get = body.get("packGet")
        if isinstance(pack_get, dict) and pack_get.get("kind") == "cards":
            self.card_packs.get(pack_get)
        pack_cancel = body.get("packCancel")
        if isinstance(pack_cancel, dict) and pack_cancel.get("kind") == "cards" and isinstance(pack_cancel.get("id"), str):
            self.card_packs.cancel("cards", pack_cancel["id"])

    def refresh_cards_badge(self) -> None:
        if not getattr(self, "ready", False):
            return

        def on_res(val: Any) -> None:
            self.cards_badge = val is True

        self.js("typeof cardsBadge === 'function' && cardsBadge()", on_res)

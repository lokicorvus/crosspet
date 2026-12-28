"""Character loading, skins, renaming, and host-app mapping (mirrors App+Characters.swift / Store.cs)."""

from __future__ import annotations

from pathlib import Path
import json
import time
from typing import Any

import gi

from gi.repository import GLib

from .app_helpers import _app_dep, _js_quote
from .paths import Ledger, app_log, image_uri
from .placement import is_newer
from .wm import ActiveWindow


class AppCharactersMixin:
    """Character loading, skins, renaming, and host-app mapping (mirrors App+Characters.swift / Store.cs)."""

    def _load_linux_apps_map(self) -> dict[str, str]:
        merged: dict[str, str] = {}
        for p in (self.src_root / "app" / "linux" / "apps.json", self.root / "linux-apps.json"):
            if not p.exists():
                continue
            try:
                obj = json.loads(p.read_text(encoding="utf-8"))
                if isinstance(obj, dict):
                    for k, v in obj.items():
                        if isinstance(v, str):
                            merged[str(k).lower()] = v
            except (OSError, ValueError):
                continue
        return merged

    def card_images(self, char_id: str) -> dict[str, str]:
        d = self.characters_dir / char_id
        out: dict[str, str] = {}
        for stem in ("portrait", "portrait-card", "avatar", "idle", "mini"):
            for ext in ("webp", "png"):
                f = d / f"{stem}.{ext}"
                if f.exists():
                    out[stem] = image_uri(f)
                    break
        return out

    def load_characters(self) -> None:
        self.follow_event_gen += 1
        chars: dict[str, Any] = {}
        self.app_to_character = dict(self.linux_apps_map)
        self.react_to = {}
        self.character_ids = []
        self.display_names = {}
        self.default_names = {}
        self.base_outfit = {}
        self.accents = {}
        self.skin_choices = {}

        if not self.characters_dir.is_dir():
            return
        dirs = sorted(p for p in self.characters_dir.iterdir() if p.is_dir())
        renamed = self.config.get_dict("names")

        def load_sprites(d: Path) -> tuple[dict[str, list[str]], str | None, str | None]:
            poses: dict[str, list[str]] = {}
            blink: str | None = None
            blink_base: str | None = None
            files = sorted(f for f in d.iterdir() if f.is_file() and f.suffix in (".webp", ".png"))
            for f in files:
                stem = f.stem
                if stem in ("portrait", "portrait-card", "avatar"):
                    continue
                uri = image_uri(f)
                if stem == "idle-blink":
                    blink = uri
                    continue
                if stem == "idle":
                    blink_base = uri
                pose = stem.split("-", 1)[0]
                poses.setdefault(pose, []).append(uri)
            return poses, blink, blink_base

        skin_sprites: dict[str, tuple[dict[str, list[str]], str | None, str | None]] = {}
        skin_info: dict[str, dict[str, Any]] = {}
        for d in dirs:
            cfg = d / "character.json"
            if not cfg.exists():
                continue
            try:
                info = json.loads(cfg.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            if not isinstance(info, dict) or not isinstance(info.get("skinOf"), str):
                continue
            sp = load_sprites(d)
            if "idle" not in sp[0]:
                continue
            base = info["skinOf"]
            sname = info.get("skinName") if isinstance(info.get("skinName"), str) else d.name
            self.skin_choices.setdefault(base, []).append((d.name, sname))
            skin_sprites[d.name] = sp
            skin_info[d.name] = info

        chosen_skins = self.config.get_dict("skins")
        for d in dirs:
            cfg = d / "character.json"
            if not cfg.exists():
                continue
            try:
                info = json.loads(cfg.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            if not isinstance(info, dict) or info.get("skinOf") is not None:
                continue
            cid = d.name
            sp = load_sprites(d)
            skin = chosen_skins.get(cid)
            if isinstance(skin, str) and skin in skin_sprites and any(s[0] == skin for s in self.skin_choices.get(cid, [])):
                info["festPoses"] = {k: v for k, v in sp[0].items() if k.startswith("fest_")}  # 节日集合：皮肤没画节日装时借原版的
                sp = skin_sprites[skin]
                info["skin"] = skin
                own_lines = skin_info[skin].get("lines")
                if isinstance(own_lines, dict):
                    merged = dict(info.get("lines") or {})
                    merged.update(own_lines)
                    info["lines"] = merged
                if "greeting" in skin_info[skin]:
                    info["greeting"] = skin_info[skin]["greeting"]

            poses, blink, blink_base = sp
            is_egg = info.get("egg") is True
            if is_egg and "pop" not in poses:
                continue
            if not is_egg and ("idle" not in poses and "default" not in poses):
                continue
            if not is_egg:
                self.default_names[cid] = str(info.get("name") or cid)
                if isinstance(info.get("outfit"), str):
                    self.base_outfit[cid] = info["outfit"]
                if isinstance(info.get("accent"), str):
                    self.accents[cid] = info["accent"]
                custom = renamed.get(cid)
                if isinstance(custom, str) and custom:
                    info["name"] = custom

            if not is_egg:
                info["skinIds"] = [s[0] for s in self.skin_choices.get(cid, [])]  # 装好的皮肤：随机换衣服从这里挑
            info["poses"] = poses
            info["blink"] = blink
            info["blinkBase"] = blink_base
            if "reactTo" in info:
                self.react_to[cid] = info["reactTo"]
            chars[cid] = info
            if is_egg:
                continue
            self.character_ids.append(cid)
            self.display_names[cid] = str(info.get("name") or cid)
            for app_name in info.get("apps") or []:
                if isinstance(app_name, str) and app_name:
                    self.app_to_character.setdefault(app_name.lower(), cid)

        self.manifest_json = json.dumps({"characters": chars}, ensure_ascii=False)
        self.js(f"init({self.manifest_json})")
        self.companions_js(f"init({self.manifest_json})")
        self.dev_js(f"boot({self.manifest_json})")

        last = self.config.get_str("lastVersion")
        if self.config.get_str("whatsNewSeen") is None:
            self.config.set("whatsNewSeen", last or self.version)
        if last != self.version:
            self.config.set("lastVersion", self.version)
            if last is not None and is_newer(self.version, last):
                self.js(f"justUpdated({_js_quote('v' + self.version)}, {_js_quote(last)})")
        self.tray.refresh_menu()

    def switch_to(self, cid: str, why: str, via: str = "") -> None:
        skins = self.config.get_dict("skins")
        Ledger.append(
            self.switches_url,
            {
                "from": self.current_id or "",
                "to": cid,
                "skin": skins.get(cid, ""),
                "why": why,
                "via": via,
            },
        )
        if cid != self.current_id:
            extra = f" {via}" if via else ""
            _app_dep("app_log", app_log)(f"换角色 {self.current_id or '-'} → {cid}（{why}{extra}）")
        if cid != self.current_id and self.notebook_owner == "main":
            self.close_notebook()
        self.current_id = cid
        if self.solo_pet and self.solo_pet != cid and why in ("manual", "skin"):  # 固定了一个角色时自己换人：改成固定新选的这只
            self.config.set("soloPet", cid)
            self.push_multi_pets()
        self.config.set("character", cid)
        if self.dock is not None and not self.dock_out:
            GLib.timeout_add(800, lambda: (self.apply_dock(), False)[1])
        self.js(f"setCharacter({_js_quote(cid)})")
        self.push_settings()
        self.tray.refresh_menu()

    def wear(self, cid: str, skin: str) -> None:
        skins = self.config.get_dict("skins")
        if skins.get(cid, "") == skin:
            return
        if not skin:
            skins.pop(cid, None)
        else:
            skins[cid] = skin
        self.config.set("skins", skins)
        self.load_characters()
        self.js(f"refreshLook({_js_quote(cid)})")
        self.companions_js(f"refreshLook({_js_quote(cid)})")
        self.push_settings()

    @staticmethod
    def is_qoder(ident: str) -> bool:
        s = ident.lower()
        return "qoder" in s and not any(
            bad in s for bad in ("qoderwork", "installer", "helper", "computer", "connector", "dock")
        )

    @staticmethod
    def is_workbuddy(ident: str) -> bool:
        s = ident.lower()
        if any(bad in s for bad in ("helper", "repair", "update", "office", "gpu", "renderer", "crashpad", "installer")):
            return False
        return (
            s in ("workbuddy", "workbuddy-ai", "workbuddy ai", "workbuddy-app")
            or s.startswith("com.workbuddy.")
            or s.startswith("com.tencent.workbuddy.")
            or s == "com.tencent.workbuddy"
        )

    def host_app(self, ident: str) -> str | None:
        s = ident.lower()
        if self.is_workbuddy(s):
            return "workbuddy"
        if s in ("zcode", "dev.zcode.app"):
            return "zcode"
        if s in ("cursor", "cursor-url-handler", "com.todesktop.230313mzl4w4u92"):
            return "cursor"
        if s in ("trae", "trae-cn", "cn.trae.app"):
            return "trae"
        if s in ("ccgui", "ccgui-next", "com.zhukunpenglinyutong.ccgui"):
            return "ccgui"
        if self.is_qoder(s):
            return "qoder"
        if s in (
            "minimax",
            "minimax-code",
            "minimax code",
            "minimax-code-cn",
            "minimax code cn",
            "com.minimax.agent",
            "com.minimax.agent.cn",
        ):
            return "minimax"
        return None

    def _map_window_to_target(self, win: ActiveWindow | None) -> tuple[str | None, str]:
        if win is None:
            return None, ""
        for ident in win.identifiers:
            mapped = self.app_to_character.get(ident) or self.host_app(ident)
            if mapped:
                return mapped, ident
        return None, win.identifiers[0] if win.identifiers else ""

    def host_character(self, mapped: str) -> str:
        url = self.state_dir / f"{mapped}-host.json"
        try:
            st = url.stat()
            if time.time() - st.st_mtime < 86400:
                obj = json.loads(url.read_text(encoding="utf-8"))
                c = obj.get("character") if isinstance(obj, dict) else None
                if isinstance(c, str) and c in self.character_ids:
                    return c
                return mapped
        except (OSError, ValueError):
            pass
        d = self.HOST_DEFAULTS.get(mapped)
        if d and d in self.character_ids:
            return d
        return mapped

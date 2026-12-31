"""Main CrossPet Linux application controller."""

from __future__ import annotations

import json
import os
import platform
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path
from typing import Any, Callable

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import Gdk, GLib, Gtk, WebKit2

from . import lang, save_file, user_plugins
from .app_helpers import _ago_text, _app_dep, _clock, _hm, _js_quote, _os_summary
from .app_click import AppClickMixin
from .app_characters import AppCharactersMixin
from .app_state import AppStateMixin
from .app_layer import AppLayerMixin
from .app_dock import AppDockMixin
from .app_companions import AppCompanionsMixin
from .app_notebook import AppNotebookMixin
from .app_quota import AppQuotaMixin
from .app_integrations import AppIntegrationsMixin
from .app_menu import AppMenuMixin
from .app_settings import AppSettingsMixin
from .app_cards import AppCardsMixin
from .app_save import AppSaveMixin
from .app_feedback import AppFeedbackMixin
from .companion import Companion
from .desktop_apps import ClickCounter, ai_targets, installed_apps, open_chosen_app, open_desktop_app as open_linux_desktop_app
from .notebook_scan import scan_all as scan_notebook_history
from .packs import PackDownloader, PackStore
from .paths import (
    image_uri,
    ConfigStore,
    Ledger,
    app_log,
    current_version,
    data_dir,
    log_path,
    repo_root,
    state_dir,
    sync_bundled_resources,
)
from .placement import (
    HEAD_ROOM,
    Rect,
    companion_dock_spot,
    companion_pick,
    dock_busy,
    dock_clamp_y,
    dock_counts,
    dock_edge_x,
    dock_side,
    gather_spot_keys,
    is_newer,
    notebook_frame,
    place_window,
    tuck_x,
)
from .quota import AntigravityQuota, CodexQuotaSource
from .sounds import PetSounds
from .tray import TrayIcon
from .window import PetSurface, create_shared_web_context, create_webview, eval_js
from .wm import (
    TERMINAL_CLASSES,
    ActiveWindow,
    ControlServer,
    MonitorRect,
    detect_wm_backend,
)


class CrossPetApp(
    AppClickMixin,
    AppCharactersMixin,
    AppStateMixin,
    AppLayerMixin,
    AppDockMixin,
    AppCompanionsMixin,
    AppNotebookMixin,
    AppQuotaMixin,
    AppIntegrationsMixin,
    AppMenuMixin,
    AppSettingsMixin,
    AppCardsMixin,
    AppSaveMixin,
    AppFeedbackMixin,
):
    """Main Linux shell matching macOS App.swift + Windows Pet.cs feature-for-feature."""

    BASE_W = 260.0
    BASE_H = 362.0
    REPO_SLUG = "lokicorvus/crosspet"
    FEEDBACK_ENDPOINT = "https://open.feishu.cn/open-apis/bot/v2/hook/854f8a9a-d3f4-4705-b6f8-15cc007f714b"
    BREAK_CHOICES = (30, 45, 60, 90, 120)
    HOST_DEFAULTS = {"workbuddy": "hunyuan", "zcode": "glm", "qwen": "qwen", "qoder": "qwen", "trae": "doubao", "minimax": "minimax"}
    CLAUDE_DESKTOP_CLASSES = frozenset({"claude", "claude-desktop", "com.anthropic.claudefordesktop"})
    CODEX_CLASSES = frozenset({"codex", "chatgpt", "openai-codex"})
    AGY_CLASSES = frozenset({"antigravity", "antigravity ide", "google-antigravity", "google-antigrav", "agy"})
    INTEGRATION_TARGETS = [
        ("claude-mod", "Claude Code 增强版 mod", "能显示额度；终端里要 2.1.287 以上，桌面 App 2.1.286 以上"),
        ("claude-hooks", "Claude Code 标准钩子", "所有版本可用，不显示额度；和增强版二选一"),
        ("codex", "Codex", "接入后要在 Codex 里用 /hooks 信任一次"),
        ("deepseek", "DeepSeek Harness", "工作状态 + 余额；完全退出再打开 Harness 生效"),
        ("antigravity", "Antigravity", "桌面版和命令行都有效"),
        ("gemini", "Gemini CLI", "Gemini 桌面 App 没有接口"),
        ("workbuddy", "WorkBuddy", "按当前模型换角色，认不出的模型由混元来演"),
        ("zcode", "ZCode（智谱）", "按会话的模型换角色，认不出的模型由 GLM 来演"),
        ("hermes", "Hermes Agent", "按当前模型换角色；新开的会话生效"),
        ("cursor", "Cursor", "按当前模型换角色；认不出的模型由当前角色来演"),
        ("ccgui", "CC GUI", "一次接入所有 CLI；按当前模型换角色；完全退出再打开 CC GUI 生效"),
        ("qwen", "Qwen Code（阿里）", "按当前模型换角色，认不出的模型由千问来演；新开的会话生效"),
        ("qoder", "Qoder（阿里）", "桌面版和命令行都有效；按当前模型换角色，认不出的模型由千问来演；新开的对话生效"),
        ("kimi", "Kimi Code（月之暗面）", "按会话的模型换角色，认不出的模型由 Kimi 来演；新开的会话生效。Kimi 客户端没有接口，切到它时换成 Kimi"),
        ("grok", "Grok Build（xAI）", "新开的会话生效；新文件夹第一次用要在 Grok 里 /hooks-trust 信任一次"),
        ("opencode", "OpenCode V2", "按当前模型换角色；重开或重载插件后生效"),
        ("trae", "TRAE（字节）", "默认由豆包来演；还要在 TRAE 设置 → Hooks 里打开「已配置的 Hooks」"),
        ("minimax", "MiniMax Code", "按当前模型换角色，默认由 MiniMax 来演；新开的对话生效"),
    ]
    SEEN_KEYS = {
        "claude-hooks": "claude",
        "claude-mod": "claude-mod",
        "codex": "gpt",
        "deepseek": "deepseek",
        "gemini": "gemini",
        "antigravity": "antigravity",
        "workbuddy": "workbuddy",
        "zcode": "zcode",
        "hermes": "hermes",
        "qwen": "qwen",
        "qoder": "qoder",
        "kimi": "kimi",
        "cursor": "cursor",
        "grok": "grok",
        "opencode": "opencode",
        "trae": "trae",
        "ccgui": "ccgui",
        "minimax": "minimax",
    }

    def __init__(self) -> None:
        self.root = data_dir()
        self.src_root = repo_root()
        self.state_dir = state_dir()
        self.config = ConfigStore(self.root / "config.json")
        self.version = current_version()
        self.launched_at = time.time()

        sync_bundled_resources(self.root, self.src_root)
        PackStore.recover(self.root)
        self._mark_launched()
        self.events_dir.mkdir(parents=True, exist_ok=True)
        try:
            (self.root / "plugins").mkdir(parents=True, exist_ok=True)
        except OSError:
            app_log("无法创建本地插件目录")
        app_log(f"启动 {self.version}，{_os_summary()}")

        self.wm = detect_wm_backend()
        app_log(f"窗口管理器后端：{self.wm.name}")

        self.web_context = create_shared_web_context(self.root)

        self.ready = False
        self.follow_event_gen = 0
        self.current_id: str | None = None
        self.character_ids: list[str] = []
        self.skin_choices: dict[str, list[tuple[str, str]]] = {}
        self.base_outfit: dict[str, str] = {}
        self.display_names: dict[str, str] = {}
        self.default_names: dict[str, str] = {}
        self.accents: dict[str, str] = {}
        self.app_to_character: dict[str, str] = {}
        self.react_to: dict[str, Any] = {}
        self.linux_apps_map: dict[str, str] = self._load_linux_apps_map()
        self.manifest_json = "{}"
        self.pause_real_events = False
        self._page_crashes: list[float] = []
        self._present_clients: set[str] | None = None
        self._click_counter = ClickCounter()

        self.stamps: dict[str, float] = {}
        self._pending_switch_source: int | None = None
        self.latest_release: tuple[str, str] | None = None
        self.last_update_check = "还没查过"
        self.updating = False

        # Quota state
        self.codex_live_at = 0.0
        self.codex_busy_at: float | None = None
        self.codex_in_flight = False
        self.codex_last: tuple[dict[str, Any], float] | None = None
        self.codex_note = ""
        self.last_gpt_quota = "还没读过"

        self.agy_route: tuple[int, tuple[str, int]] | None = None   # 上次通的连法（进程号，(协议, 端口)）
        self.agy_unread_since: float | None = None   # 服务开着却读不到，从什么时候开始的
        self.agy_last: tuple[dict[str, Any], float] | None = None
        self._load_agy_last()
        self.agy_launch_until = 0.0
        self.agy_live = False
        self.agy_live_at = 0.0
        self.agy_cli_at = -1e9
        self.agy_source: str | None = None
        self.agy_busy_at: float | None = None
        self.agy_in_flight = False
        self.agy_pending_force = False
        self._agy_hub_sig: tuple[int, int | None, int | None] | None = None
        self._agy_turn_end_timers: list[int] = []
        self.last_agy_note = "还没查过"

        # Visibility / Layer / Fullscreen
        self.user_hidden = False
        self.hidden_for_fullscreen = False
        self.fullscreen_override = False
        self.fullscreen_checked_at = 0.0
        self.screens_asleep = False
        self.was_away = False
        self.agent_standby = self.follow_agent_visibility
        self.hotkey_failed = False
        self._last_active_sig: tuple[str, ...] | None = None
        self._last_fullscreen_flag: bool | None = None

        # Pose / Dock / Click-through
        self.last_pose: dict[str, tuple[str, float]] = {}
        self.dock: str | None = None
        self.dock_out = False
        self.dock_hover = False
        self.dock_tucked = False
        self.docked_at = 0.0
        self.dock_enter_at: float | None = None
        self.dock_leave_at: float | None = None
        self.dock_cut: dict[str, float] = {}

        self.hit_rects: list[Rect] = []
        self.hit_rects_at = 0.0
        self.yielding = False
        self._yield_key_held = False

        # Sizing
        self.page_size = (self.BASE_W, self.BASE_H)
        self.page_foot = 62.0
        self.shown_foot_pt = 0.0
        self.shown_scale = 0.0
        self._scale_timer: int | None = None

        # Integrations
        self.integrated: list[str] | None = None
        self.plugin_status = "[]"
        self._claude_config_stamp: float | None = None
        self._heal_times: list[float] = []
        self._heal_pending: int | None = None
        self.diag_text = ""

        # Multi-pets
        self.companions: dict[str, Companion] = {}
        self.leaving_companions: list[Companion] = []
        self.gather_label = ""  # 节日当天「集合！」换的名字（页面给，平常是空的）
        self.page_gathering = False
        self.companion_expected = 0
        self.companion_target = 0
        self.egg_allowed = True
        self.friendship_rows: list[Any] = []
        self.client_state_seen: set[str] = set()
        self.client_states: dict[str, tuple[str, float]] = {}
        self.char_states: dict[str, tuple[str, float]] = {}
        self.sessions_text: dict[str, str] = {}
        self.quota_code: dict[str, tuple[int, str]] = {}
        self.quota_seq = 0
        self.sent_running: str | None = None

        lang.setup(self.root / "web", self.config.get_str("language"))

        # Secondary windows & Notebook
        self.plugin_panels = user_plugins.PluginPanels(
            self,
            lambda wv, code, cb=None: _app_dep("eval_js", eval_js)(wv, code, cb),
        )
        self.importing_save = False
        self._save_dialog: Any = None
        self.settings_win: Gtk.Window | None = None
        self.settings_web: WebKit2.WebView | None = None
        self.offered_apps: list[dict[str, str]] = []  # 最近一次交给设置页的程序列表
        self.pending_settings_tab: str | None = None
        self.dev_win: Gtk.Window | None = None
        self.dev_web: WebKit2.WebView | None = None
        self.cards_win: Gtk.Window | None = None
        self.cards_web: WebKit2.WebView | None = None
        self.cards_test = False
        self.cards_badge = False
        self.cards_pack_states: dict[str, dict[str, Any]] = {}
        self.sounds = PetSounds(self.config.get_bool)
        self.card_packs = PackDownloader(
            self.root,
            self.REPO_SLUG,
            lambda m: GLib.idle_add(lambda msg=m: (self.cards_pack_changed(msg), False)[1]),
        )

        self.notebook_surface: PetSurface | None = None
        self.notebook_character: str | None = None
        self.notebook_owner: str | None = None
        self.notebook_near = Rect(0, 0, 260, 362)
        self.notebook_closing = False
        self.notebook_backfilling = False

        # Initial window geometry
        scale = self.pet_scale
        init_w = self.BASE_W * scale
        init_h = self.BASE_H * scale
        ox, oy = self._initial_origin(init_w, init_h)

        self.surface = PetSurface(
            context=self.web_context,
            handler_name="pet",
            on_message=self.handle_pet,
            wm=self.wm,
            initial_rect=Rect(ox, oy, init_w, init_h),
            namespace="crosspet",
            keyboard_mode="none",
            on_click=self._on_pet_click,
            on_menu=self._on_pet_menu,
            on_drag_start=self._on_pet_drag_start,
            on_drag_end=self._on_pet_drag_end,
            on_shake=lambda: self.js("shaken()"),
            on_load_started=self._on_main_load_started,
            on_load_finished=self._on_main_load_finished,
            on_crash=self._on_main_crash,
            top_room=self._top_room,
        )
        self.surface.set_zoom(scale)
        self.surface.win.connect("key-press-event", self._on_modifier_event)
        self.surface.webview.connect("motion-notify-event", self._on_pet_motion_modifiers)
        if self.agent_standby:
            self.surface.win.set_opacity(0.0)
        self.surface.show()
        if self.agent_standby:
            self.surface.set_hidden(True)

        self.tray = TrayIcon(
            icon_path=self.src_root / "app" / "icon" / "AppIcon.png",
            build_menu=self.build_menu,
            on_activate=self.bring_to_front,
        )
        self._register_hotkey()

        self.ipc = ControlServer(self._handle_ipc_command)
        self.ipc.start()
        self.wm.start_events(self._on_wm_event)

        self.apply_pending_save()   # 上次导入存档到一半断电的：接着做完
        self.surface.load_uri((self.root / "web" / "index.html").as_uri())

        # Timers
        GLib.timeout_add(300, self._timer_poll_states)
        GLib.timeout_add(50, self._timer_click_through)
        if self.wm.name != "kwin":  # KWin 通过会话总线直接通知，不要重复触发跟随
            GLib.timeout_add(500, self._timer_wm_poll)
        GLib.timeout_add(5000, self._timer_push_running)
        GLib.timeout_add(15000, self._timer_quota)
        GLib.timeout_add(3000, self._timer_watch_claude)
        GLib.timeout_add(3000, self._timer_watch_client_quit)
        GLib.timeout_add(3 * 3600 * 1000, self._timer_update_check)
        GLib.timeout_add(20000, lambda: (self.check_for_update(manual=False), False)[1])

    @property
    def characters_dir(self) -> Path:
        return self.root / "characters"

    @property
    def events_dir(self) -> Path:
        return self.root / "events"

    @property
    def pet_events_url(self) -> Path:
        return self.events_dir / "pet.jsonl"

    @property
    def switches_url(self) -> Path:
        return self.root / "switches.jsonl"

    def _note_pet(self, cid: str, state: dict[str, Any] | None, result: str, detail: str = "") -> None:
        ev = state.get("event") if isinstance(state, dict) and isinstance(state.get("event"), str) else ""
        pose = state.get("pose") if isinstance(state, dict) and isinstance(state.get("pose"), str) else ""
        Ledger.append(
            self.pet_events_url,
            {"char": cid, "ev": ev, "pose": pose, "result": result, "detail": detail},
        )

    @property
    def feedback_file(self) -> Path:
        return self.root / "dev-feedback.md"

    @property
    def friendship_file(self) -> Path:
        return self.root / "friendship.json"

    @property
    def notebook_file(self) -> Path:
        return self.root / "notebook.json"

    @property
    def user_quit_flag(self) -> Path:
        return self.root / "user-quit"

    @property
    def ai_autostart_off_flag(self) -> Path:
        return self.root / "ai-autostart-off"

    @property
    def ai_autostart(self) -> bool:
        return not self.ai_autostart_off_flag.exists()

    def set_ai_autostart(self, on: bool) -> None:
        if on:
            try:
                self.ai_autostart_off_flag.unlink()
            except OSError:
                pass
        else:
            try:
                self.ai_autostart_off_flag.write_bytes(b"")
            except OSError:
                pass

    @property
    def pet_scale(self) -> float:
        v = self.config.get_float("size", 1.0)
        return v if 0.6 <= v <= 1.6 else 1.0

    @property
    def text_scale(self) -> float:
        v = self.config.get_float("textSize", 1.0)
        return v if 0.6 <= v <= 1.6 else 1.0

    @property
    def text_linked(self) -> bool:
        return self.config.get_bool("textLinked", True)

    @property
    def show_name(self) -> bool:
        return self.config.get_bool("showName", True)

    @property
    def show_minis(self) -> bool:
        return self.config.get_bool("showMinis", True)

    @property
    def agy_quota_mode(self) -> str:
        return "cg" if self.config.get_str("agyQuotaMode") == "cg" else "week"

    @property
    def minis_from(self) -> str:
        return "own" if self.config.get_str("minisFrom") == "own" else "all"

    @property
    def follow_apps(self) -> bool:
        return self.config.get_bool("followApps", True)

    @property
    def follow_events(self) -> bool:
        return self.config.get_bool("followEvents", True)

    @property
    def follow_agent_visibility(self) -> bool:
        cfg = getattr(self, "config", None)
        return cfg.get_bool("followAgentVisibility", False) if cfg is not None else False

    @property
    def hermes_file(self) -> Path:
        return self.root / "hermes-fallback.json"

    @property
    def hermes_fallback(self) -> str:
        try:
            obj = json.loads(self.hermes_file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return ""
        cid = obj.get("character") if isinstance(obj, dict) else None
        return cid if isinstance(cid, str) and cid in self.character_ids else ""

    def _get_sounds(self) -> PetSounds:
        s = getattr(self, "sounds", None)
        if s is None:
            s = PetSounds(self.config.get_bool)
            self.sounds = s
        return s

    @property
    def app_click_mode(self) -> str:
        v = self.config.get_str("appClick")
        return v if v in ("off", "double", "single") else "double"

    @property
    def app_targets(self) -> dict[str, dict[str, Any]]:
        """打开哪个应用：{ 角色 id: { id: 桌面项文件名, name } }，没选过的不在里面"""
        return {k: v for k, v in self.config.get_dict("appTargets").items() if isinstance(v, dict) and v.get("id")}

    @property
    def eggs_enabled(self) -> bool:
        return self.config.get_bool("eggs", True)

    @property
    def layer_mode(self) -> str:
        v = self.config.get_str("layer", "always")
        return v if v in ("always", "ai", "normal") else "always"

    @property
    def hide_in_fullscreen(self) -> bool:
        return self.config.get_bool("hideFullscreen", True)

    @property
    def edge_dock_enabled(self) -> bool:
        return self.config.get_bool("edgeDock", True)

    @property
    def edge_dock_interact(self) -> bool:
        return self.config.get_bool("edgeDockInteract", True)

    @property
    def ds_quota_enabled(self) -> bool:
        return self.config.get_bool("dsQuota", True)

    @property
    def quota_aggregate(self) -> bool:
        return self.config.get_bool("quotaAggregate", False)

    @property
    def quota_style(self) -> str:
        return "bars" if self.config.get_str("quotaStyle") == "bars" else "text"

    @property
    def peak_style(self) -> str:
        v = self.config.get_str("peakStyle", "bar")
        return v if v in ("text", "off") else "bar"

    @staticmethod
    def clean_mini_slots(v: Any) -> dict[str, list[str]]:
        """小帮手的格子（设置「外观」页）：{ 角色 id: 六个小帮手 id，空着是 "" }；下标的意思见 mini-helper.js 的 SPOTS"""
        if not isinstance(v, dict):
            return {}
        return {
            cid: list(ids)
            for cid, ids in v.items()
            if isinstance(cid, str) and isinstance(ids, list) and len(ids) == 6 and all(isinstance(x, str) for x in ids)
        }

    @property
    def mini_slots(self) -> dict[str, list[str]]:
        return self.clean_mini_slots(self.config.get("miniSlots"))

    @staticmethod
    def clean_mini_skip(v: Any) -> dict[str, list[str]]:
        """自动排小帮手时不带谁（设置「外观」页）：{ 角色 id: [小帮手 id] }"""
        if not isinstance(v, dict):
            return {}
        return {
            cid: list(ids)
            for cid, ids in v.items()
            if isinstance(cid, str) and isinstance(ids, list) and ids and all(isinstance(x, str) for x in ids)
        }

    @property
    def mini_skip(self) -> dict[str, list[str]]:
        return self.clean_mini_skip(self.config.get("miniSkip"))

    @staticmethod
    def clean_peak_skins(v: Any) -> dict[str, dict[str, str]]:
        if not isinstance(v, dict):
            return {}
        out: dict[str, dict[str, str]] = {}
        for cid, d in v.items():
            if not isinstance(cid, str) or not isinstance(d, dict):
                continue
            entry = {k: d[k] for k in ("peak", "valley") if isinstance(d.get(k), str)}
            if entry:
                out[cid] = entry
        return out

    @property
    def peak_skins(self) -> dict[str, dict[str, str]]:
        return self.clean_peak_skins(self.config.get("peakSkins"))

    @property
    def peak_skins_json(self) -> str:
        return json.dumps(self.peak_skins, ensure_ascii=False)

    @property
    def codex_resets(self) -> bool:
        return self.config.get_bool("codexResets", False)

    @property
    def gemini_resets(self) -> bool:
        return self.config.get_bool("geminiResets", False)

    @property
    def random_outfit(self) -> bool:
        return self.config.get_bool("randomOutfit", False)

    @property
    def power_save(self) -> bool:
        return self.config.get_bool("powerSave", False)

    @property
    def click_effects(self) -> bool:
        return self.config.get_bool("clickEffects", True)

    @property
    def no_sleep(self) -> bool:
        return self.config.get_bool("noSleep", False)

    @property
    def aura_mode(self) -> str:
        v = self.config.get_str("auraMode", "auto")
        return v if v in ("auto", "on", "off") else "auto"

    def break_every(self, key: str, fallback: int) -> int:
        v = self.config.get_int(key, fallback)
        return v if v in self.BREAK_CHOICES else fallback

    @property
    def break_reminders_js(self) -> str:
        sit = str(self.config.get_bool("sitRemind", False)).lower()
        water = str(self.config.get_bool("waterRemind", False)).lower()
        return (
            f"setBreakReminders({{ sit: {sit}, sitEvery: {self.break_every('sitEvery', 45)}, "
            f"water: {water}, waterEvery: {self.break_every('waterEvery', 60)} }})"
        )

    @property
    def multi_pets_on(self) -> bool:
        return self.config.get_bool("multiPets", False)

    @property
    def pets_rest(self) -> str:
        r = self.config.get_str("petsRest", "auto")
        return r if r in ("stay", "open") else "auto"

    @property
    def main_pet(self) -> str:
        v = self.config.get_str("mainPet", "") or ""
        return v if v in self.character_ids else ""

    @property
    def solo_pet(self) -> str:
        """固定一个角色演所有 AI（设置「谁来演」）：空 = 跟着 AI 换人；几个 AI 各显示一只时不生效，角色不在了当没固定"""
        v = self.config.get_str("soloPet", "") or ""
        return v if not self.multi_pets_on and v in self.character_ids else ""

    @property
    def companions_forwarding(self) -> bool:
        return self.multi_pets_on or self.page_gathering

    @property
    def hide_hotkey(self) -> str:
        return self.config.get_str("hideHotkey", "p") or "p"

    def _mark_launched(self) -> None:
        try:
            self.user_quit_flag.unlink()
        except OSError:
            pass
        try:
            self.state_dir.mkdir(parents=True, exist_ok=True)
            (self.state_dir / "pet.pid").write_text(str(os.getpid()), encoding="utf-8")
        except OSError:
            pass
        launcher = self.root / "launcher"
        if not launcher.exists():
            for cand in (self.src_root / "crosspet", self.src_root / "app" / "linux" / "crosspet"):
                if cand.is_file() and os.access(cand, os.X_OK):
                    try:
                        launcher.parent.mkdir(parents=True, exist_ok=True)
                        if launcher.is_symlink():
                            launcher.unlink()
                        launcher.symlink_to(cand)
                    except OSError:
                        pass
                    break

    def _cleanup_on_exit(self) -> None:
        if getattr(self, "plugin_panels", None):
            self.plugin_panels.reset()
        try:
            (self.state_dir / "pet.pid").unlink()
        except OSError:
            pass
        packs = getattr(self, "card_packs", None)
        if packs is not None:
            packs.drop()
        sounds = getattr(self, "sounds", None)
        if sounds is not None:
            sounds.stop()
        self.wm.stop()
        self.ipc.stop()

    def quit(self, _item: Any = None) -> None:
        try:
            self.user_quit_flag.write_bytes(b"")
        except OSError:
            pass
        hint = self.ai_autostart and not self.config.get_bool("quitHinted", False)
        if hint:
            self.config.set("quitHinted", True)
        ms = 5000 if hint else 2000
        if self.ready:
            if hint:
                self.js("farewell('我先走啦～下次重新打开 AI 我再出来', 5000)")
            else:
                self.js("farewell(null, 2000)")
            self.companions_js(f"farewell(null, {ms})")
        else:
            ms = 50

        def finish() -> bool:
            self._cleanup_on_exit()
            Gtk.main_quit()
            return False

        GLib.timeout_add(ms, finish)

    def _initial_origin(self, w: float, h: float) -> tuple[float, float]:
        saved = self.config.get_list("origin")
        if len(saved) == 2 and all(isinstance(v, (int, float)) for v in saved):
            x, y = float(saved[0]), float(saved[1])
            mons = self.wm.monitors()
            r = Rect(x, y, w, h).inset(40, 40)
            if not mons or any(m.work_area.intersects(r) for m in mons):
                return x, y
        wa = self._primary_work_area()
        return wa.max_x - w - 40.0, wa.max_y - h - 100.0

    def _primary_work_area(self) -> Rect:
        mons = self.wm.monitors()
        if mons:
            focused = next((m for m in mons if m.focused), mons[0])
            return focused.work_area
        return Rect(0, 0, 1920, 1080)

    def _top_room(self) -> float:
        if not self.hit_rects:
            return 0.0
        return min(r.min_y for r in self.hit_rects) * self.surface.zoom

    def js(self, code: str, callback: Callable[[Any], None] | None = None) -> None:
        self.surface.js(code, callback)

    def dev_js(self, code: str) -> None:
        eval_js(self.dev_web, code)

    def play_task_sound(self, asking: bool = False, preview: bool = False) -> None:
        cue = "ask" if asking else "done"
        self._get_sounds().play(cue, self.root, preview=preview)

    def _handle_ipc_command(self, cmd: str) -> dict[str, Any]:
        c = cmd.strip().lower()
        if c == "toggle":
            self.toggle_hidden()
            return {"ok": True, "hidden": self.user_hidden}
        if c == "show":
            self.set_user_hidden(False)
            return {"ok": True, "hidden": self.user_hidden}
        if c == "hide":
            self.set_user_hidden(True)
            return {"ok": True, "hidden": self.user_hidden}
        if c == "bring-to-front":
            self.bring_to_front()
            return {"ok": True}
        if c == "settings":
            self.open_settings_at(None)
            return {"ok": True}
        if c == "quit":
            self.quit()
            return {"ok": True}
        if c == "wm-info" and self.wm.name == "kwin":
            return {"ok": True, "info": self.wm.info()}
        if c == "status":
            return {
                "ok": True,
                "pid": os.getpid(),
                "wm": self.wm.name,
                "character": self.current_id,
                "hidden": self.user_hidden,
                "fullscreen_hidden": self.hidden_for_fullscreen,
                "layer": self.surface.layer_mode,
            }
        return {"ok": True, "pid": os.getpid()}

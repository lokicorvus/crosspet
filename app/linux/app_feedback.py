"""Feedback collection/submission and release update checks (mirrors App+Feedback.swift / App+Update.swift / Pet.Feedback.cs / Pet.Update.cs)."""

from __future__ import annotations

from pathlib import Path
import json
import re
import threading
import time
import urllib.error
import urllib.request
import uuid
from typing import Any, Callable

import gi

from gi.repository import GLib

from .app_helpers import _app_dep, _clock, _js_quote, _os_summary
from .paths import Ledger, app_log, log_path
from .placement import is_newer
from .window import eval_js


class AppFeedbackMixin:
    """Feedback collection/submission and release update checks (mirrors App+Feedback.swift / App+Update.swift / Pet.Feedback.cs / Pet.Update.cs)."""

    @property
    def install_id(self) -> str:
        iid = self.config.get_str("installId")
        if iid:
            return iid
        iid = str(uuid.uuid4())
        self.config.set("installId", iid)
        return iid

    @staticmethod
    def redact(text: str) -> str:
        s = text.replace(str(Path.home()), "~")
        s = re.sub(r"\x1B\[[0-9;]*[A-Za-z]", "", s)
        s = re.sub(r"(/home/|/Users/|\\Users\\)[^/\\\s]+", r"\1<user>", s)
        s = re.sub(r"sk-[A-Za-z0-9_\-]{8,}", "sk-***", s)
        s = re.sub(r"(?i)(bearer|token|key|secret|password)([\s\"':=]+)[A-Za-z0-9_\-\.]{8,}", r"\1\2***", s)
        return s

    def feedback_facts(self, sections: dict[str, str], key: str | None = None) -> dict[str, Any]:
        skins = self.config.get_dict("skins")
        quotas = []
        if self.config.get_bool("gptQuota", False):
            quotas.append("gpt")
        if self.config.get_bool("agyQuota", False):
            quotas.append("gemini")
        if self.ds_quota_enabled:
            quotas.append("deepseek")
        header = {
            "version": self.version,
            "platform": "linux",
            "os": f"{_os_summary()} ({self.wm.name})",
            "install": self.install_id,
            "character": self.current_id or "",
            "skin": skins.get(self.current_id or "", ""),
            "uptimeMin": int((time.time() - self.launched_at) / 60),
        }
        chars = [{"id": cid, "name": self.display_names.get(cid, cid)} for cid in self.character_ids]
        facts: dict[str, Any] = {
            "header": header,
            "integrations": self.integrated or [],
            "characters": chars,
            "quotas": quotas,
            "sections": {k: self.redact(v) for k, v in sections.items()},
        }
        if key is not None:
            facts["key"] = key
        return facts

    def displays_summary(self) -> str:
        mons = self.wm.monitors()
        if not mons:
            return f"WM：{self.wm.name}；层级 {self.layer_mode}"
        cur = self.surface.current_monitor()
        parts = []
        for i, m in enumerate(mons):
            here = "（桌宠在这）" if cur and m.name == cur.name else ""
            parts.append(f"{m.name} {int(m.w)}×{int(m.h)}@{m.scale:g}x{here}")
        flags = [f"WM {self.wm.name}", f"层级 {self.layer_mode}", "全屏隐藏" if self.hide_in_fullscreen else "全屏不隐藏"]
        if self.dock:
            flags.append(f"贴{'左' if self.dock == 'left' else '右'}边")
        return f"{len(mons)} 块：" + "、".join(parts) + "；" + "，".join(flags)

    def collect_feedback(self, want: list[str], done: Callable[[dict[str, str]], None]) -> None:
        out: dict[str, str] = {}
        pending: set[str] = set()
        finished = False

        def finish_if_ready() -> None:
            nonlocal finished
            if not finished and not pending:
                finished = True
                done(out)

        def read_file(p: Path) -> str:
            try:
                return p.read_text(encoding="utf-8")
            except OSError:
                return ""

        for sid in want:
            if sid == "window":
                f = self.surface.rect
                mons = self.wm.monitors()
                on_screen = not mons or any(m.work_area.intersects(f.inset(40, 40)) for m in mons)
                out[sid] = (
                    f"位置 {int(f.x)},{int(f.y)} {int(f.w)}×{int(f.h)}"
                    f"{'' if on_screen else '（不在任何屏幕里）'}；"
                    f"层级 {self.layer_mode}（现在 {self.surface.layer_mode}）；"
                    f"贴边 {self.dock or '无'}"
                    f"{('·跑出来了' if self.dock_out else '·缩着') if self.dock else ''}；"
                    f"大小 {int(self.pet_scale * 100)}%"
                )
            elif sid == "displays":
                out[sid] = self.displays_summary()
            elif sid == "dpi":
                out[sid] = self.displays_summary() + f"\n人物大小 {int(self.pet_scale * 100)}%，文字大小 {int(self.text_scale * 100)}%"
            elif sid == "front":
                win = self.wm.active_window()
                out[sid] = f"前台 {win.win_class if win else '-'}（{win.title if win else '-'}）；WM {self.wm.name}"
            elif sid == "hidden":
                out[sid] = (
                    f"因全屏收着 {'是' if self.hidden_for_fullscreen else '否'}，"
                    f"快捷键藏着 {'是' if self.user_hidden else '否'}，"
                    f"等待 AI {'是' if getattr(self, 'agent_standby', False) else '否'}，"
                    f"从菜单退出的标记 {'有' if self.user_quit_flag.exists() else '无'}，"
                    f"全屏时被叫出来 {'是' if self.fullscreen_override else '否'}"
                )
            elif sid == "install":
                missing = [x for x in ("web", "characters") if not (self.root / x).exists()]
                out[sid] = (
                    f"数据目录 {self.root}；源码 {self.src_root}；缺少 {'、'.join(missing) if missing else '无'}；"
                    f"检查更新 {self.last_update_check}"
                )
            elif sid == "log":
                out[sid] = Ledger.tail(log_path(), 400)
            elif sid == "seen":
                seen = self.last_seen
                out[sid] = json.dumps({k: seen.get(v, 0) for k, v in self.SEEN_KEYS.items()}, ensure_ascii=False)
            elif sid == "petEvents":
                out[sid] = Ledger.tail(self.pet_events_url, 200)
            elif sid == "switches":
                out[sid] = Ledger.tail(self.switches_url, 200)
            elif sid == "settings":
                skins = self.config.get_dict("skins")
                out[sid] = (
                    f"跟随前台 {'开' if self.follow_apps else '关'}，跟随事件 {'开' if self.follow_events else '关'}，固定一个角色 {self.solo_pet or '无'}，"
                    f"AI 干活自动出现 {'开' if self.ai_autostart else '关'}，衣服 {skins or '无'}，"
                    f"省电 {'开' if self.power_save else '关'}，彩蛋 {'开' if self.eggs_enabled else '关'}"
                )
            elif sid == "quota:gpt":
                out[sid] = f"最近一次 {self.last_gpt_quota}\n额度文件 {read_file(self.state_dir / 'gpt-quota.json')}"
            elif sid == "quota:gemini":
                out[sid] = f"找服务 {self.last_agy_note}\n额度文件 {read_file(self.state_dir / 'gemini-quota.json')}"
            elif sid == "quota:deepseek":
                out[sid] = (
                    f"插件自检 {read_file(self.state_dir / 'deepseek-plugin.json')}\n"
                    f"余额文件 {read_file(self.state_dir / 'deepseek-quota.json')}"
                )
            elif sid == "page":
                pending.add("page")
                def on_page(val: Any) -> None:
                    if "page" in pending:
                        pending.remove("page")
                        out["page"] = val if isinstance(val, str) else "网页没有回应"
                        finish_if_ready()

                self.js("JSON.stringify(diagnoseDisplay())", on_page)
                GLib.timeout_add(2000, lambda: (on_page("网页没有回应"), False)[1])
            elif sid == "pets":
                pending.add("pets")
                wins = [{"id": k, "character": v.character} for k, v in self.companions.items()]
                def on_pets(val: Any) -> None:
                    if "pets" in pending:
                        pending.remove("pets")
                        out["pets"] = val if isinstance(val, str) else "网页没有回应"
                        finish_if_ready()

                self.js(f"JSON.stringify(diagnosePets({json.dumps(wins, ensure_ascii=False)}))", on_pets)
                GLib.timeout_add(2000, lambda: (on_pets("网页没有回应"), False)[1])
            elif sid == "diag":
                if not self.diag_text and self.integrate_script is not None:
                    pending.add("diag")

                    def finish_diag(text: str) -> None:
                        if "diag" in pending:
                            pending.remove("diag")
                            out["diag"] = text
                            finish_if_ready()

                    def on_diag(txt: str, _code: int) -> None:
                        self.diag_text = txt.strip()
                        finish_diag(self.diag_text)

                    self.run_integrate(["diagnose"], on_diag)
                    GLib.timeout_add(6000, lambda: (finish_diag("诊断超时（6 秒内没跑完）"), False)[1])
                else:
                    out[sid] = self.diag_text
            elif sid.startswith("events:"):
                out[sid] = Ledger.tail(self.events_dir / f"{sid[7:]}.jsonl", 200)
            elif sid.startswith("state:"):
                c, _, host = sid[6:].partition("|")
                host = host or c
                parts = []
                for kind in ("state", "sessions", "turns", "host"):
                    stem = host if kind in ("turns", "host") else c
                    t = read_file(self.state_dir / f"{stem}-{kind}.json").strip()
                    if t:
                        parts.append(f"{kind}：{t[:800]}")
                out[sid] = "\n".join(parts)

        finish_if_ready()

    def push_facts(self, sections: dict[str, str], key: str | None = None) -> None:
        if self.settings_web is None:
            return
        _app_dep("eval_js", eval_js)(self.settings_web, f"setFacts({json.dumps(self.feedback_facts(sections, key), ensure_ascii=False)})")

    def handle_feedback(self, msg: Any) -> None:
        if not isinstance(msg, dict) or not isinstance(msg.get("cmd"), str):
            return
        cmd = msg["cmd"]

        def on_done(ok: bool, text: str) -> None:
            if self.settings_web is not None:
                _app_dep("eval_js", eval_js)(self.settings_web, f"onSent({str(ok).lower()}, {_js_quote(text)})")
            if ok:
                self.js("show('happy', true); say('收到反馈啦，谢谢你！')")

        if cmd == "send":
            endpoint = self.config.get_str("feedbackURL") or self.FEEDBACK_ENDPOINT
            body_text = msg.get("body")
            if not isinstance(body_text, str) or len(body_text.encode("utf-8")) > 20_000:
                on_done(False, "内容太长了，删短一点再发")
                return
            now = time.time()
            recent = [float(t) for t in self.config.get_list("feedbackTimes") if isinstance(t, (int, float)) and now - float(t) < 3600]
            if len(recent) >= 5:
                on_done(False, "发得有点多啦，过一会儿再发")
                return

            def worker() -> None:
                req = urllib.request.Request(
                    endpoint,
                    data=body_text.encode("utf-8"),
                    method="POST",
                    headers={"Content-Type": "application/json"},
                )
                try:
                    with urllib.request.urlopen(req, timeout=15) as resp:
                        reply = json.loads(resp.read().decode("utf-8", errors="replace"))
                        code = reply.get("code", -1) if isinstance(reply, dict) else -1
                except Exception:
                    GLib.idle_add(lambda: (on_done(False, "连不上网络，稍后再试试"), False)[1])
                    return
                if code == 0:
                    def ok_cb() -> bool:
                        self.config.set("feedbackTimes", recent + [now])
                        on_done(True, "")
                        return False
                    GLib.idle_add(ok_cb)
                elif code == 11232:
                    GLib.idle_add(lambda: (on_done(False, "反馈的人有点多，过一会儿再发"), False)[1])
                else:
                    GLib.idle_add(lambda: (on_done(False, f"没发出去（{code}），稍后再试试"), False)[1])

            threading.Thread(target=worker, name="crosspet-feedback", daemon=True).start()
        elif cmd == "collect":
            want = [str(w) for w in (msg.get("want") or [])]
            key = str(msg.get("key") or "")
            self.collect_feedback(want, lambda sections: self.push_facts(sections, key))
        else:
            self.push_facts({})
            self.diag_text = ""
            if self.integrated is None and self.integrate_script is not None:
                self.refresh_integrated()

    def _timer_update_check(self) -> bool:
        try:
            self.check_for_update(manual=False)
        except Exception as exc:
            _app_dep("app_log", app_log)(f"定时任务出错（update_check）：{exc!r}")
        return True

    def check_for_update(self, manual: bool = False) -> None:
        def worker() -> None:
            tag = ""
            page = f"https://github.com/{self.REPO_SLUG}/releases"
            try:
                req = urllib.request.Request(
                    f"https://api.github.com/repos/{self.REPO_SLUG}/releases/latest",
                    headers={"Accept": "application/vnd.github+json", "User-Agent": "CrossPet-Linux"},
                )
                with urllib.request.urlopen(req, timeout=15) as resp:
                    obj = json.loads(resp.read().decode("utf-8"))
                    if isinstance(obj, dict) and isinstance(obj.get("tag_name"), str):
                        tag = obj["tag_name"]
                        page = obj.get("html_url") or page
            except Exception:
                pass
            GLib.idle_add(lambda: (self._got_latest(tag, page, manual), False)[1])

        threading.Thread(target=worker, name="crosspet-update", daemon=True).start()

    def _got_latest(self, tag: str, page: str, manual: bool) -> None:
        self.last_update_check = f"{_clock()} " + (f"最新 {tag}" if tag else "没拿到版本号")
        if tag and is_newer(tag, self.version):
            fresh = (self.latest_release is None) or (self.latest_release[0] != tag)
            self.latest_release = (tag, page)
            if fresh or manual:
                msg = f"有新版本 {tag} 啦～右键菜单里点「点这里下载」，或在源码目录运行 ./update.sh 更新"
                self.js(f"notifyUpdate({_js_quote(tag)}, {_js_quote(msg)})")
            self.push_settings()
            self.tray.refresh_menu()
        elif manual:
            self._show_dialog("检查更新", "暂时连不上 GitHub" if not tag else f"已经是最新版（{self.version}）")

    def open_release(self) -> None:
        url = self.latest_release[1] if self.latest_release else f"https://github.com/{self.REPO_SLUG}/releases"
        self._open_external(url)

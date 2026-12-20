"""社区插件外壳薄层（阶段 2 最小）：目录扫描、事件流透传、storage 代办、旁边桌宠事件转发。

铁律：只搬数据，不做判断（清单合法性/权限/启停归网页运行时）；轮询失败静默；
扫描走独立 2s 计时器，事件增量读挂在现有 0.3s 状态轮询末尾（单轮 ≤256KB）。
契约与 mac App+Plugins.swift / win Pet.Plugins.cs 逐条对齐（见 03 草稿 §0.4）。
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import TYPE_CHECKING, Any

from gi.repository import GLib

if TYPE_CHECKING:
    from .app import CrossPetApp

# 插件 id 规则（规范 §3.1）：只做路径安全校验，天然排除 ../ 等穿越
_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{1,63}$")
# 事件流单轮读取上限（耗时预算：毫秒级，不拖慢 0.3s 状态轮询）
_EVENT_CHUNK = 256 * 1024
# storage 整文件配额（与仓库现有 1_000_000 上限口径一致）
_STORAGE_LIMIT = 1_000_000


class PluginHost:
    """插件薄层宿主：扫描 plugins/、增量读 events.jsonl、代办 storage、转发 companion 事件。"""

    def __init__(self, app: CrossPetApp) -> None:
        """输入：app —— CrossPetApp 实例（用它的 root/state_dir/js）。副作用：仅初始化内存状态。"""
        self.app = app
        self.dir = app.root / "plugins"
        self.scan_sig = ""          # 上次报给网页的整份目录指纹：没变就不打扰
        self.events_offset = 0      # events.jsonl 已读到的字节偏移（hello 时归零）
        self.snapshot: list[Any] = []   # 运行间快照镜像（store_state 写，app.settings_state 读）；主页面是事实源，内存即可
        self._timer: int | None = None

    def start(self) -> None:
        """启动 2 秒扫描计时器。输入：无。输出：无。副作用：建 plugins/ 目录、注册 GLib 定时器。"""
        try:
            self.dir.mkdir(parents=True, exist_ok=True)
        except OSError:
            pass
        self._timer = GLib.timeout_add(2000, self._tick)

    def _tick(self) -> bool:
        """定时器回调：扫一遍，失败静默。输入：无。输出：True（保持定时器）。副作用：可能上报扫描结果。"""
        try:
            self.scan()
        except Exception:
            pass   # 轮询失败静默：下一轮 2s 后再试
        return True

    # ---- 目录扫描（M16） ----

    def scan(self, force: bool = False) -> None:
        """全量扫描 plugins/，指纹有变化（或 force）时经 js 桥调网页 pluginHostScan(list)。

        输入：force —— True 时即使指纹没变也上报（hello/rescan 用）。
        输出：无。副作用：更新 scan_sig；顺带复制/更新 _sdk.js 与各插件入口页；失败静默。
        """
        try:
            self.dir.mkdir(parents=True, exist_ok=True)
            web = self.app.root / "web"   # 启动时已由 sync_bundled_resources 同步（paths.py:225）
            self._copy_if_changed(web / "plugin-sdk.js", self.dir / "_sdk.js")
            entries: list[dict[str, Any]] = []
            stamps: dict[str, str] = {}
            for pd in sorted(self.dir.iterdir()):
                if not pd.is_dir() or pd.name.startswith("."):
                    continue   # 隐藏目录不算插件
                # 入口页先补齐再取指纹：避免外壳自己的写入触发下一轮「变更」来回抖
                self._copy_if_changed(web / "plugins-entry.html", pd / "plugins-entry.html")
                d_mtime = pd.stat().st_mtime
                mf = pd / "plugin.json"
                try:
                    ms = mf.stat()
                    m_mtime, m_size = ms.st_mtime, ms.st_size
                except OSError:
                    m_mtime, m_size = 0.0, -1
                # 指纹 = 目录 mtime + 清单 mtime + 清单大小：发现/变更/消失都会让它变
                stamps[pd.name] = f"{d_mtime}:{m_mtime}:{m_size}"
                manifest: dict[str, Any] | None = None
                error: str | None = None
                version: str | None = None
                # 清单解析失败也要上报（manifestError 字符串），让设置页能显示错误
                if m_size < 0:
                    error = "缺少 plugin.json"
                else:
                    try:
                        obj = json.loads(mf.read_text(encoding="utf-8"))
                        if isinstance(obj, dict):
                            manifest = obj
                            if isinstance(obj.get("version"), str):
                                version = obj["version"]
                        else:
                            error = "plugin.json 不是 JSON 对象"
                    except (OSError, ValueError) as exc:
                        error = f"plugin.json 解析失败：{exc}"
                entries.append({
                    "id": pd.name, "dir": str(pd), "manifest": manifest,
                    "manifestError": error, "version": version, "mtime": d_mtime,
                })
            sig = "|".join(f"{k}={v}" for k, v in sorted(stamps.items()))
            if not force and sig == self.scan_sig:
                return   # 没变就不打扰网页（含「消失」：整份 list 里少了它）
            self.scan_sig = sig
            # 传参照 applyCharState 现有方式：json.dumps 结果直接内嵌
            self.app.js(f"pluginHostScan({json.dumps(entries, ensure_ascii=False)})")
        except OSError:
            pass   # 扫描失败静默

    def _copy_if_changed(self, src: Path, dst: Path) -> None:
        """源文件存在且与目标内容不同时才复制（KB 级小文件）。输入：src/dst。输出：无。副作用：可能写 dst；失败静默。"""
        try:
            data = src.read_bytes()
            if dst.exists() and dst.read_bytes() == data:
                return
            dst.write_bytes(data)
        except OSError:
            pass

    # ---- 事件流透传（M15） ----

    def poll_events(self) -> None:
        """增量读 <状态目录>/events.jsonl，新增完整行解析成 JSON 数组经 js 桥调 pluginInjectEvents(lines)。

        输入：无（读 self.events_offset）。输出：无。
        副作用：推进偏移；文件变小（滚动截断）时归零从头读；首行解析失败（截断后又追加
        回涨、seek 落在半行中间）也归零重读，只重试一次防死循环；读失败静默、偏移不动。
        """
        path = self.app.state_dir / "events.jsonl"
        try:
            size = path.stat().st_size
            if size < self.events_offset:
                self.events_offset = 0   # 被滚动截断：从头读
            if size == self.events_offset:
                return                   # 没有新增（文件不存在时上面 stat 已抛 OSError → 静默）
            retried = False              # 半行兜底只重试一次，防死循环
            while True:
                with open(path, "rb") as f:
                    f.seek(self.events_offset)
                    chunk = f.read(_EVENT_CHUNK)   # 单轮 ≤256KB：毫秒级，读不完下轮接着读
                nl = chunk.rfind(b"\n")
                if nl < 0:
                    return               # 还没有完整行（写了一半）：下轮再来
                rows = chunk[: nl + 1].decode("utf-8", errors="ignore").splitlines()
                # 半行兜底（P09）：轮询间隔内「滚动截断→又追加回涨超过旧偏移」时 seek 会落在
                # 半行中间，表现为首行 JSON 解析失败——此时归零从头重读一次，而不是只跳过该行白丢事件
                first = next((r.strip() for r in rows if r.strip()), "")
                first_bad = False
                if first:
                    try:
                        json.loads(first)
                    except ValueError:
                        first_bad = True   # 首行解析失败：疑似半行
                if first_bad and self.events_offset > 0 and not retried:
                    retried = True         # 只重试一次：重读后首行仍坏就当普通坏行跳过
                    self.events_offset = 0   # 归零：从头重读
                    continue
                self.events_offset += nl + 1   # 确认不是半行后才推进偏移（只消费到最后一个换行符）
                lines: list[dict[str, Any]] = []
                for raw in rows:
                    raw = raw.strip()
                    if not raw:
                        continue
                    try:
                        obj = json.loads(raw)
                        if isinstance(obj, dict):
                            lines.append(obj)
                    except ValueError:
                        pass   # 坏行静默跳过
                if lines:
                    self.app.js(f"pluginInjectEvents({json.dumps(lines, ensure_ascii=False)})")
                return               # 本轮消费完毕
        except OSError:
            pass   # 读失败静默：偏移不动，下一轮再试

    # ---- 上行消息 ----

    def handle(self, d: dict[str, Any]) -> bool:
        """处理 plugin:* 上行消息。输入：d —— toShell/post 消息字典（setEnabled 来自设置页，见 §3.1 插入段 E）。
        输出：True 表示已消费（调用方提前返回）。

        副作用：hello 重置偏移并强制全扫；rescan 强制全扫；storage 读写 data.json 并回执；
        setEnabled 校验后转主 webview 执行 pluginSetEnabled（P03）。
        """
        t = d.get("type")
        if not isinstance(t, str) or not t.startswith("plugin:"):
            return False
        if t == "plugin:hello":
            self.events_offset = 0      # 网页（重）就绪：事件流从头补一遍
            self.scan(force=True)       # 启动全扫
        elif t == "plugin:rescan":
            self.scan(force=True)
        elif t == "plugin:storage":
            self._storage(d)
        elif t == "plugin:companionEvent":
            self.forward_companion_event(d.get("cpe"))   # 主页面自己发的也照转（行为三端一致）
        elif t == "plugin:setEnabled":
            self.forward_set_enabled(d.get("id"), d.get("on"))   # 设置页开关：转给主 webview（P03）
        elif t == "plugin:state":
            self.store_state(d.get("list"))
        # 未知 plugin:* 子类型：静默忽略（向前兼容）
        return True

    def forward_companion_event(self, cpe: Any) -> None:
        """把旁边桌宠页面产生的事件转给主 webview（U7 最小转发）。

        输入：cpe —— 单个事件对象（非字典静默丢弃）。输出：无。副作用：经 app.js 调 pluginInjectEvents([cpe])。
        """
        if not isinstance(cpe, dict):
            return
        self.app.js(f"pluginInjectEvents({json.dumps([cpe], ensure_ascii=False)})")

    def forward_set_enabled(self, pid: Any, on: Any) -> None:
        """把设置页的启用/禁用开关转给主 webview（P03：设置页是独立窗口，够不到主页面 window 上的 pluginSetEnabled）。

        输入：pid —— 插件目录名（按规范 §3.1 白名单校验）；on —— 目标状态（必须布尔）。输出：无。
        副作用：经 app.js 调主页面 pluginSetEnabled(id,on)；非法载荷静默丢弃。
        """
        if not isinstance(pid, str) or not _ID_RE.match(pid):
            return   # id 白名单校验（复用 storage 同款正则，防注入/穿越）
        if not isinstance(on, bool):
            return   # on 必须布尔，其余类型静默丢弃
        # 传参照现有 js 桥写法：字符串经 json.dumps 转义成带引号的 JSON 字面量，布尔直接内嵌 true/false
        self.app.js(f"pluginSetEnabled({json.dumps(pid)},{'true' if on else 'false'})")

    def store_state(self, rows: Any) -> None:
        """运行间快照镜像（P1-5）：存内存 + 推设置页 + 薄转发控制台。

        输入：rows —— plugin:state 消息里的快照数组（非数组静默丢弃）。输出：无。
        副作用：更新 self.snapshot；push_settings 自带窗口守卫；控制台开着才 dev_js。
        """
        if not isinstance(rows, list):
            return   # 非数组静默丢弃
        self.snapshot = rows
        self.app.push_settings()   # 设置页没开时 push_settings 自己会 return（app.py:3642-3643）
        if self.app.dev_web is not None:
            self.app.dev_js(f"pluginDevPush({json.dumps({'type': 'plugin:state', 'list': rows}, ensure_ascii=False)})")

    # ---- storage 代办（运行时必需：沙箱 iframe 没有 localStorage） ----

    def _storage(self, d: dict[str, Any]) -> None:
        """读写 plugins/<id>/data.json（整文件 JSON，1MB 上限），经 pluginShellReply({reqId,result}) 回执。

        输入：d —— {reqId, op, plugin, key, value}。输出：无。
        副作用：set/delete 原子写；写失败/超配额回 {ok:false,error}（契约）。
        """
        req_id = d.get("reqId")   # reqId 原样回传

        def reply(result: dict[str, Any]) -> None:
            self.app.js(f"pluginShellReply({json.dumps({'reqId': req_id, 'result': result}, ensure_ascii=False)})")

        op = d.get("op")
        pid = d.get("plugin")
        if op not in ("get", "set", "delete", "keys") or not isinstance(pid, str) or not _ID_RE.match(pid):
            reply({"ok": False, "error": "非法 op 或插件 id"})
            return
        file = self.dir / pid / "data.json"
        store: dict[str, Any] = {}
        if file.exists():
            try:
                store = json.loads(file.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                store = None
            # 损坏的整文件不静默重建（免得一笔 set 抹掉用户数据）：回错误
            if not isinstance(store, dict):
                reply({"ok": False, "error": "data.json 无法解析"})
                return
        key = d.get("key")
        if op in ("get", "set", "delete") and not isinstance(key, str):
            reply({"ok": False, "error": "缺少 key"})
            return
        if op == "get":
            reply({"ok": True, "value": store.get(key)})
            return
        if op == "keys":
            reply({"ok": True, "value": sorted(store.keys())})
            return
        if op == "delete":
            store.pop(key, None)
        else:   # set
            if "value" not in d:
                reply({"ok": False, "error": "缺少 value"})
                return
            store[key] = d["value"]   # value 可以是任意 JSON 值（含 None）
        # 写回：照 paths._atomic_write_text 的 tmp+replace 原子写法
        try:
            text = json.dumps(store, ensure_ascii=False)
            if len(text.encode("utf-8")) > _STORAGE_LIMIT:
                reply({"ok": False, "error": "超出 1MB 存储配额"})
                return
            file.parent.mkdir(parents=True, exist_ok=True)
            tmp = file.with_name(f".{file.name}.{os.getpid()}.tmp")
            tmp.write_text(text, encoding="utf-8")
            tmp.replace(file)
            reply({"ok": True})
        except (OSError, TypeError, ValueError) as exc:
            reply({"ok": False, "error": f"写入失败：{exc}"})
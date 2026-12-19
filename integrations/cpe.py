#!/usr/bin/env python3
"""CrossPet 统一事件流（CPE，CrossPet Event）共享追加模块。

往 <状态目录>/events.jsonl 追加一条统一事件（一行一条 JSON，即 JSONL）。
供 Cursor 桥与测试 import；钩子装机是单文件复制，钩子内联同逻辑、不 import 本模块。

铁律（与 docs/架构.md 一致）：
- 隐私：绝不写 prompt / 工具参数与结果 / 对话内容 / 工作目录；session 只写 sha1 前 6 位。
- 不拖住 AI：独立锁 .events-stream.lock，0.15 秒拿不到就放弃；任何写入异常静默跳过。
- 滚动：只保留最近 400 行（超过 480 行时截回 400，仿账本 200/240 的留余量写法）。
- 未知事件名不进流；已被丢弃的事件由调用方保证不调用本函数。
"""
import hashlib
import json
import os
import time
from pathlib import Path

# 滚动保留最近 400 行；超过 480 行才截（不是每条都整读整写，省 IO），仿 hook.py 账本 200/240
CPE_KEEP, CPE_MAX = 400, 480

# raw（宿主原始事件名）→ name（统一事件名）。Claude Code 风格 + Cursor 驼峰补充。
# 词表外的名字 cpe_name() 返回 None，调用方据此不进流。
RAW_TO_CPE = {
    # —— Claude Code 风格（公共钩子 / mod 翻译后的名字）——
    "SessionStart": "session.start",
    "SessionEnd": "session.end",
    "UserPromptSubmit": "session.prompt",
    "BeforeAgent": "session.prompt",
    "PreToolUse": "tool.pre",
    "BeforeTool": "tool.pre",
    "PostToolUse": "tool.post",
    "AfterTool": "tool.post",
    "PostToolUseFailure": "tool.fail",
    "Stop": "session.turnEnd",
    "AfterAgent": "session.turnEnd",
    "StopFailure": "session.turnError",
    "Interrupt": "session.interrupt",
    "StopCancelled": "session.interrupt",
    "PreCompact": "session.compactStart",
    "PreCompress": "session.compactStart",
    "PostCompact": "session.compactEnd",
    "ModelChanged": "session.modelChanged",
    "BeforeModel": "session.modelChanged",
    "PreInvocation": "session.modelChanged",
    "PermissionRequest": "session.waitUser",
    "Elicitation": "session.waitUser",
    "Notification": "session.waitUser",
    "PermissionResult": "session.userReplied",
    "ElicitationResult": "session.userReplied",
    "SubagentStart": "subagent.start",
    "SubagentStop": "subagent.stop",
    # —— Cursor 驼峰补充（raw 用 Cursor 原名；afterAgentThought/afterAgentResponse 不在表内 → 不进流）——
    "sessionStart": "session.start",
    "sessionEnd": "session.end",
    "beforeSubmitPrompt": "session.prompt",
    "postToolUse": "tool.post",
    "postToolUseFailure": "tool.fail",
    "afterShellExecution": "tool.post",
    "afterMCPExecution": "tool.post",
    "afterFileEdit": "tool.post",
    "subagentStop": "subagent.stop",
    "preCompact": "session.compactStart",
    "stop": "session.turnEnd",
}

# data（事件专属附加字段）白名单：只允许这些键落盘，其余（prompt/tool_input/cwd/message…）一律丢弃。
# 这是隐私红线在共享模块层的兜底：就算调用方误传了内容，也写不进事件流。
_DATA_WHITELIST = {"tools", "big", "via", "source", "model", "reason"}

_seq = 0  # 进程内自增序号，拼进 id 用于去重


def cpe_name(raw):
    """
    raw（原始事件名）→ 统一事件名；词表外返回 None（调用方据此不进流）。
    :param raw: 字符串。
    :return: str 或 None。无副作用。
    """
    return RAW_TO_CPE.get(raw)


def short_sid(sid):
    """会话 id → sha1 十六进制前 6 位（对外只给哈希短码，绝不落原始会话 id）。
    :param sid: 字符串（可空）。
    :return: 6 位短码；空输入返回 ""。无副作用。
    """
    sid = str(sid or "")
    return hashlib.sha1(sid.encode("utf-8")).hexdigest()[:6] if sid else ""


def _lock(f, timeout=.15):
    """排队写共享文件的占用牌（文件锁）。等不到就抛 TimeoutError，调用方跳过这条记录。
    :param f: 已打开的文件对象。
    :param timeout: 超时秒数。
    :return: None（拿到锁）；超时抛 TimeoutError。
    :side_effect: 对 f 加内核锁（Windows msvcrt / POSIX fcntl）。0.15s 上限保证不拖住 AI。
    """
    deadline = time.monotonic() + timeout
    while True:
        try:
            f.seek(0)
            if os.name == "nt":
                import msvcrt
                msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)  # 非阻塞锁 1 字节
            else:
                import fcntl
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)  # 非阻塞独占锁
            return
        except OSError:
            if time.monotonic() >= deadline:
                raise TimeoutError("cpe stream lock busy")  # 超时放弃：宁可丢一条，不拖慢 AI
            time.sleep(.005)


def append_cpe(state_dir, *, raw, host, client, character, pose="", tool="",
               session="", turn="", model="", ok=None, data=None, name=None):
    """构造一条 CPE 信封并追加到 <state_dir>/events.jsonl（加锁、滚动 400、异常静默）。
    :param state_dir: 状态目录。
    :param raw: 原始事件名。
    :param host: 接入名。
    :param client: 客户端。
    :param character: 角色 id。
    :param pose: pose 元数据（可空）。
    :param tool: tool 元数据（可空）。
    :param session: session 元数据（可空）。
    :param turn: turn 元数据（可空）。
    :param model: model 元数据（可空）。
    :param ok: 成败（None=省略）。
    :param data: 附加字段 dict。
    :param name: 可选统一名覆写（缺省按 RAW_TO_CPE 推导，供 status/reason 依赖场景用）。
    :return: bool——成功追加 True；未知事件 / 锁超时 / 任何写入异常 False（绝不抛错）。
    :side_effect: 追加一行 JSONL；超 480 行截回 400；session 哈希化；data 按白名单过滤。"""
    global _seq
    # 统一名：优先用覆写，否则查词表；两者都没有 → 未知事件，不进流
    cname = name or cpe_name(raw)
    if not cname:
        return False
    try:
        _seq += 1                                   # 进程内自增序号
        now = time.time()                           # Unix 秒浮点（与状态文件一致）
        # data 白名单过滤：只留白名单键，杜绝 prompt/工具参数/工作目录等落盘
        safe = {k: v for k, v in (data or {}).items() if k in _DATA_WHITELIST} if isinstance(data, dict) else {}
        env = {
            "v": 1,
            "id": f"{int(now * 1000)}-{os.getpid()}-{_seq}",  # 毫秒时间戳-pid-序号
            "ts": now,
            "name": cname,
            "raw": raw,
            "host": host,
            "client": client,
            "character": character,
            "model": model or "",
            "session": short_sid(session),          # 只写 sha1 前 6 位
            "turn": turn or "",
            "tool": str(tool or "").lower(),        # 工具名小写
            "pose": pose or "",
        }
        if ok is not None:                          # ok 只在明确知道成败时写入
            env["ok"] = bool(ok)
        env["data"] = safe
        line = json.dumps(env, ensure_ascii=False)
        state_dir = Path(state_dir)
        state_dir.mkdir(parents=True, exist_ok=True)
        path = state_dir / "events.jsonl"
        # 独立锁文件（不是账本锁、不是事件处理锁）：好几个钩子/桥进程可能同时写
        with open(state_dir / ".events-stream.lock", "a+") as lock:
            _lock(lock)                             # 0.15s 拿不到抛 TimeoutError → 下面 except 兜住
            with open(path, "a", encoding="utf-8") as f:
                f.write(line + "\n")                # 追加一行
            rows = path.read_text(encoding="utf-8").splitlines()
            if len(rows) > CPE_MAX:                 # 超 480 行才截回最近 400 行
                tmp = state_dir / f".events-stream.{os.getpid()}.tmp"
                tmp.write_text("\n".join(rows[-CPE_KEEP:]) + "\n", encoding="utf-8")
                tmp.replace(path)                   # 原子替换
            if os.name == "nt":                     # Windows 显式解锁（POSIX 关句柄即释放）
                try:
                    import msvcrt
                    lock.seek(0)
                    msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)
                except Exception:
                    pass
        return True
    except Exception:
        return False                                # 任何写入异常静默跳过：绝不让钩子/桥报错退出
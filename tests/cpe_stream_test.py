"""CPE 共享模块（integrations/cpe.py）单元测试。只用临时目录，不打开桌宠、不碰真实数据目录。
    python3 -m unittest tests.cpe_stream_test
风格参考 tests/cursor_bridge_test.py；锁占用写法参考 tests/hook_lock_timeout_test.py。
"""
import hashlib
import importlib.util
import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

# 直接按路径加载 integrations/cpe.py（新文件，无导入副作用，只有函数定义）
CPE_PATH = Path(__file__).resolve().parent.parent / "integrations" / "cpe.py"
_spec = importlib.util.spec_from_file_location("cpe_under_test", CPE_PATH)
cpe = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(cpe)

# 信封顶层白名单字段（ok 视情况省略）
ENVELOPE_KEYS = {"v", "id", "ts", "name", "raw", "host", "client", "character",
                 "model", "session", "turn", "tool", "pose", "data"}


def hold(f):
    """占住文件锁（模拟别的进程正在写）。Windows msvcrt / POSIX fcntl。"""
    f.seek(0)
    if os.name == "nt":
        import msvcrt
        msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
    else:
        import fcntl
        fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)


def release(f):
    """释放文件锁。"""
    f.seek(0)
    if os.name == "nt":
        import msvcrt
        msvcrt.locking(f.fileno(), msvcrt.LK_UNLCK, 1)
    else:
        import fcntl
        fcntl.flock(f, fcntl.LOCK_UN)


class CpeStreamTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.state = Path(self.temp.name) / "state"
        self.state.mkdir(parents=True)

    def tearDown(self):
        self.temp.cleanup()

    def lines(self):
        """读 events.jsonl 的所有行（解析成 dict 列表）；文件不存在返回 []。"""
        p = self.state / "events.jsonl"
        return [json.loads(l) for l in p.read_text(encoding="utf-8").splitlines() if l.strip()] if p.exists() else []

    def fire(self, **kw):
        """追加一条默认 PreToolUse 事件，可用关键字覆写。返回 append_cpe 的 bool。"""
        args = dict(raw="PreToolUse", host="claude-hooks", client="claude-cli", character="claude")
        args.update(kw)
        return cpe.append_cpe(self.state, **args)

    # ---- 1. 字段白名单：构造含 prompt/工具参数/工作目录的输入，确认都不落盘 ----
    def test_field_whitelist_drops_content(self):
        ok = self.fire(session="s1", tool="Read", ok=True,
                       data={"prompt": "绝密提示词", "tool_input": {"path": "/secret"},
                             "cwd": "/home/user", "message": "对话内容", "tools": 3, "big": True})
        self.assertTrue(ok)
        rows = self.lines()
        self.assertEqual(len(rows), 1)
        row = rows[0]
        # 顶层字段恰好是白名单（+ok），没有任何多余字段
        self.assertEqual(set(row.keys()), ENVELOPE_KEYS | {"ok"})
        # data 只留白名单键，内容键全被丢弃
        self.assertEqual(row["data"], {"tools": 3, "big": True})
        # 整份文件文本里不出现任何内容字样
        text = (self.state / "events.jsonl").read_text(encoding="utf-8")
        for secret in ("绝密提示词", "/secret", "/home/user", "对话内容", "prompt", "tool_input", "cwd"):
            self.assertNotIn(secret, text)

    # ---- 2. sha1 短 sid：会话 id 只落 sha1 前 6 位 ----
    def test_session_is_sha1_short(self):
        self.fire(session="conversation-abc-123")
        row = self.lines()[0]
        self.assertEqual(row["session"], hashlib.sha1(b"conversation-abc-123").hexdigest()[:6])
        self.assertNotIn("conversation-abc-123", (self.state / "events.jsonl").read_text(encoding="utf-8"))
        # 空会话 → 空短码
        self.fire(session="")
        self.assertEqual(self.lines()[-1]["session"], "")

    # ---- 3. 滚动 400：超 480 截回最近 400 ----
    def test_rolling_keeps_last_400(self):
        for i in range(1, 482):                      # 追加 481 条，第 481 条触发截断
            self.assertTrue(self.fire(data={"tools": i}))
        rows = self.lines()
        self.assertEqual(len(rows), 400)             # 截回最近 400 行
        self.assertEqual(rows[0]["data"]["tools"], 82)    # 481-400+1=82
        self.assertEqual(rows[-1]["data"]["tools"], 481)  # 最新一条仍在
        # 再多追加也不超过 480（滚动上限）
        for i in range(482, 600):
            self.fire(data={"tools": i})
        self.assertLessEqual(len(self.lines()), 480)

    # ---- 4. 锁占用：放弃不抛错，返回 False，不写坏文件 ----
    def test_lock_busy_returns_false_without_raising(self):
        self.fire()                                  # 先写一条
        before = (self.state / "events.jsonl").read_text(encoding="utf-8")
        lock_path = self.state / ".events-stream.lock"
        with open(lock_path, "a+b") as lock:
            lock.write(b"0")
            lock.flush()
            hold(lock)                               # 占住锁
            try:
                start = time.monotonic()
                ok = self.fire(raw="PostToolUse")    # 锁被占 → 应放弃
                self.assertFalse(ok)                 # 返回 False，不抛错
                self.assertLess(time.monotonic() - start, 1.0)   # 0.15s 级放弃，不拖住
            finally:
                release(lock)
        self.assertEqual((self.state / "events.jsonl").read_text(encoding="utf-8"), before)  # 文件没变

    # ---- 5. 未知事件不进流 ----
    def test_unknown_event_not_appended(self):
        self.assertFalse(self.fire(raw="TotallyUnknownEvent"))
        self.assertFalse((self.state / "events.jsonl").exists())
        # 名字覆写也救不了未知 raw 之外的非法名：cpe_name 返回 None
        self.assertIsNone(cpe.cpe_name("TotallyUnknownEvent"))
        # 已知事件正常进流（对照）
        self.assertTrue(self.fire(raw="Stop"))
        self.assertEqual(self.lines()[-1]["name"], "session.turnEnd")


if __name__ == "__main__":
    unittest.main(verbosity=2)
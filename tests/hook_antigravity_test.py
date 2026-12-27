# Antigravity 钩子：工具名怎么算、压缩上下文认不认得出来。python3 tests/hook_antigravity_test.py
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HOOK = Path(__file__).resolve().parents[1] / 'integrations/crosspet-hook.py'


class AntigravityHookTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.state = self.root / 'state'

    def tearDown(self):
        self.tmp.cleanup()

    def fire(self, name, **event):
        env = dict(os.environ, CROSSPET_DATA_DIR=str(self.root / 'data'), CROSSPET_STATE_DIR=str(self.state))
        p = subprocess.run([sys.executable, str(HOOK), 'gemini', name], capture_output=True, env=env,
                           input=json.dumps({'conversationId': 'c1', **event}).encode())
        self.assertEqual((p.returncode, p.stderr.decode()), (0, ''))
        self.assertEqual(p.stdout.decode().strip(), '{}')
        try:
            return json.loads((self.state / 'gemini-state.json').read_text())['pose']
        except FileNotFoundError:
            return None

    def transcript(self, *rows, tail=''):
        f = self.root / 'transcript.jsonl'
        f.write_text('\n'.join(json.dumps(r) for r in rows) + '\n' + tail, encoding='utf-8')
        return str(f)

    def think(self, *rows, tail='', **event):
        return self.fire('PreInvocation', transcriptPath=self.transcript(*rows, tail=tail), invocationNum=3, **event)

    @staticmethod
    def call(used, model='gemini-4-neon-high'):
        return {'type': 'PLANNER_RESPONSE', 'input_tokens': 1000, 'cache_read_tokens': used - 1500, 'output_tokens': 500, 'model': model}

    def tool(self, name):
        return self.fire('PostToolUse', toolCall={'name': name, 'args': {}})

    # #86：写进度、进出计划模式不是在干活，不换动作、不算进「干了个大活」
    def test_progress_tools_are_ignored(self):
        self.assertEqual(self.fire('PreInvocation'), 'thinking')
        for name in ('update_focus', 'update_steps', 'enter_plan_mode', 'exit_plan_mode'):
            for _ in range(3):
                self.assertEqual(self.tool(name), 'thinking', name)
        self.assertEqual(self.fire('Stop', fullyIdle=True), 'happy')

    def test_new_tool_names(self):
        for name, pose in (('read_file', 'reading'), ('write_file', 'writing'), ('edit_file', 'writing'), ('run_workflow', 'delegating')):
            self.assertEqual(self.tool(name), pose, name)

    def test_near_limit_means_compacting(self):
        self.assertEqual(self.think(self.call(511000)), 'compact')
        self.assertEqual(self.think(self.call(511000, 'gemini-helium-high')), 'compact')
        self.assertEqual(self.think(self.call(255500, 'gemini-3.8-flash-high')), 'compact')
        # 还差一点，但刚读进来一大段：加起来到了
        self.assertEqual(self.think(self.call(500000), {'type': 'GENERIC', 'content': 'x' * 60000}), 'compact')
        # 最后一行正在写、还不完整：跳过它
        self.assertEqual(self.think(self.call(511000), tail='{"type": "GEN'), 'compact')
        self.assertEqual(self.tool('run_command'), 'running')   # 压完接着干活

    def test_not_compacting(self):
        self.assertEqual(self.think(self.call(490000)), 'thinking')
        self.assertEqual(self.think(self.call(300000)), 'thinking')   # gemini-4 的上限是 51.2 万，不是 25.6 万
        self.assertEqual(self.think(self.call(300000, 'gemini-helium-high')), 'thinking')   # gemini-helium 上限也是 51.2 万
        self.assertEqual(self.think(self.call(345000, 'gemini-helium-high')), 'thinking')
        self.assertEqual(self.think(self.call(300000, 'gemini-5-pro')), 'thinking')         # 未测过的 Gemini 新模型不猜
        self.assertEqual(self.think(self.call(600000, 'gemini-carbon-high')), 'thinking')   # 未测过的 Gemini 新模型不猜
        self.assertEqual(self.think(self.call(300000, '')), 'thinking')                     # 空模型名不猜
        self.assertEqual(self.think(self.call(511000), {'type': 'CHECKPOINT', 'content': ''}), 'thinking')   # 刚压完
        self.assertEqual(self.think(self.call(600000, 'claude-opus-5-5-high')), 'thinking')   # 别家模型不猜
        self.assertEqual(self.think({'type': 'USER_INPUT', 'content': 'hi'}, 7), 'thinking')
        self.assertEqual(self.fire('PreInvocation', transcriptPath=str(self.root / 'none.jsonl')), 'thinking')

    def test_manual_compact(self):
        self.assertEqual(self.fire('PreInvocation', lastUserInput='/compact 留下接口', invocationNum=0), 'compact')
        self.assertEqual(self.fire('PreInvocation', lastUserInput='/compact 留下接口', invocationNum=1), 'thinking')
        self.assertEqual(self.fire('PreInvocation', lastUserInput='说说 /compact', invocationNum=0), 'thinking')


if __name__ == '__main__':
    unittest.main()

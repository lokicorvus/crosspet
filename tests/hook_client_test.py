# 钩子按客户端记状态的回归测试：python3 -m unittest tests.hook_client_test -v
# 多桌宠按「角色 + 客户端」各站一只：会话条目带 client，另外写一份 <角色>@<客户端>-state.json。
# 设计见 docs/superpowers/specs/2026-10-31-multi-pets-design.md 第一节、第六节「接入层」。
# 和 tests/hook_test.py 一样用沙箱数据 / 状态目录跑真的 crosspet-hook.py，不碰本机配置，也不开桌宠
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
HOOK = REPO / 'integrations/crosspet-hook.py'
# 跑测试的终端本身可能就在 Claude Code / Grok Build 里，这些环境变量会被子进程继承，先清掉
INHERITED = ('CLAUDE_CODE_ENTRYPOINT', 'GROK_HOOK_EVENT', 'ANTHROPIC_MODEL', 'ANTHROPIC_BASE_URL', 'CROSSPET_CLIENT')


class HookClientBase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.data = Path(self.tmp.name) / 'data'
        self.state = Path(self.tmp.name) / 'state'
        self.data.mkdir()
        self.state.mkdir()
        (self.data / 'ai-autostart-off').write_text('test')   # 不让钩子顺手打开真的桌宠
        self.transcript = Path(self.tmp.name) / 'rollout.jsonl'   # Codex 的事件要有对话记录文件才算数
        self.transcript.write_text('')
    def tearDown(self):
        self.tmp.cleanup()
    def fire(self, host, event, entrypoint=None, extra_env=None, extra_args=()):
        env = {k: v for k, v in os.environ.items() if k not in INHERITED}
        env.update(CROSSPET_DATA_DIR=str(self.data), CROSSPET_STATE_DIR=str(self.state),
                   CODEX_HOME=str(Path(self.tmp.name, 'no-codex')))
        if entrypoint:
            env['CLAUDE_CODE_ENTRYPOINT'] = entrypoint
        if extra_env:
            env.update(extra_env)
        p = subprocess.run([sys.executable, str(HOOK), host, *extra_args], input=json.dumps(event).encode(),
                           capture_output=True, env=env, timeout=10)
        out = p.stderr.decode('utf-8', 'replace')
        self.assertNotIn('Traceback', out)
        self.assertEqual(p.returncode, 0, out)
    def read(self, name):
        try:
            return json.loads((self.state / name).read_text(encoding='utf-8'))
        except FileNotFoundError:
            return None
    def ledger(self, integration):
        p = self.data / 'events' / f'{integration}.jsonl'
        return [json.loads(l) for l in p.read_text(encoding='utf-8').splitlines() if l.strip()]


class HookClientTests(HookClientBase):
    def test_task_identity_matches_primary_and_session_card(self):
        self.fire('gpt', {'hook_event_name':'UserPromptSubmit', 'turn_id':'turn-a', 'session_id':'session-a',
                          'transcript_path':str(self.transcript), 'cwd':'/tmp'})
        main = self.read('gpt-state.json')
        card = self.read('gpt-sessions.json')[main['session']]
        self.assertEqual((main['source'], main['originClient'], main['turn']), ('codex', 'codex', 'turn-a'))
        self.assertEqual((card['source'], card['client'], card['turn']), ('codex', 'codex', 'turn-a'))

    def test_no_session_identifies_client_for_auto_hide(self):
        event = {'hook_event_name': 'PreToolUse', 'tool_name': 'Bash'}
        self.fire('claude', event, entrypoint='claude-desktop')
        self.assertEqual(self.read('claude-state.json')['client'], 'claude-desktop')
        self.fire('claude', event)
        self.assertEqual(self.read('claude-state.json')['client'], 'claude-cli')
        self.fire('gpt', dict(event, transcript_path=str(self.transcript), cwd='/tmp'))
        self.assertEqual(self.read('gpt-state.json')['client'], 'codex')

    def test_claude_desktop_entrypoint(self):
        self.fire('claude', {'hook_event_name': 'PreToolUse', 'session_id': 's1', 'tool_name': 'Bash'},
                  entrypoint='claude-desktop')
        self.assertEqual(self.read('claude-sessions.json')['s1']['client'], 'claude-desktop')
        own = self.read('claude@claude-desktop-state.json')
        self.assertIsNotNone(own)
        self.assertEqual(own['pose'], 'running')
        self.assertEqual(own['client'], 'claude-desktop')
        # 原来的主文件照写，内容和按客户端那份一样（只是少个 client）
        main = self.read('claude-state.json')
        self.assertEqual(main['pose'], 'running')
        self.assertEqual({k: v for k, v in own.items() if k != 'client'}, main)
        # 事件记录每行带上 client，反馈排查用
        self.assertEqual(self.ledger('claude-hooks')[-1]['client'], 'claude-desktop')

    def test_claude_cli_default(self):
        self.fire('claude', {'hook_event_name': 'PreToolUse', 'session_id': 's1', 'tool_name': 'Bash'})
        self.assertEqual(self.read('claude-sessions.json')['s1']['client'], 'claude-cli')
        self.assertEqual(self.read('claude@claude-cli-state.json')['pose'], 'running')
        self.assertIsNone(self.read('claude@claude-desktop-state.json'))
        # 别的入口（IDE 插件、SDK）也算终端
        self.fire('claude', {'hook_event_name': 'PreToolUse', 'session_id': 's2', 'tool_name': 'Read'},
                  entrypoint='claude-vscode')
        self.assertEqual(self.read('claude-sessions.json')['s2']['client'], 'claude-cli')
        self.assertEqual(self.read('claude@claude-cli-state.json')['pose'], 'reading')
        self.assertEqual(self.ledger('claude-hooks')[-1]['client'], 'claude-cli')

    def add_character(self, cid):
        d = self.data / 'characters' / cid
        d.mkdir(parents=True, exist_ok=True)
        (d / 'character.json').write_text('{"name": "X"}', encoding='utf-8')
        (d / 'idle.webp').write_bytes(b'x')

    def test_session_moves_to_new_character_when_model_changes(self):
        # ZCode 旧对话里把模型从 DeepSeek 换成 GLM：这个会话只能算 GLM 的，不能在 DeepSeek 名下还算「干活中」，
        # 不然多桌宠同时冒出 GLM 和 DeepSeek 两只（用户反馈，1.3.10）
        for c in ('deepseek', 'glm'):
            self.add_character(c)
        self.fire('zcode', {'hook_event_name': 'PreToolUse', 'session_id': 'z1', 'model': 'deepseek-v3', 'tool_name': 'Bash'})
        self.assertEqual(self.read('deepseek-sessions.json')['z1']['client'], 'zcode')
        # 别的会话、别的客户端的同一角色不受影响
        self.fire('zcode', {'hook_event_name': 'PreToolUse', 'session_id': 'z2', 'model': 'deepseek-v3', 'tool_name': 'Read'})
        self.fire('zcode', {'hook_event_name': 'PreToolUse', 'session_id': 'z1', 'model': 'glm-4.6', 'tool_name': 'Bash'})
        self.assertEqual(self.read('glm-sessions.json')['z1']['client'], 'zcode')
        self.assertNotIn('z1', self.read('deepseek-sessions.json'))
        self.assertIn('z2', self.read('deepseek-sessions.json'))
        # 宿主自己记模型的表（zcode-sessions.json，值是模型名）原样留着
        self.assertEqual(self.read('zcode-sessions.json')['z1'], 'glm-4.6')
        # 换回来也一样
        self.fire('zcode', {'hook_event_name': 'PreToolUse', 'session_id': 'z1', 'model': 'deepseek-v3', 'tool_name': 'Bash'})
        self.assertNotIn('z1', self.read('glm-sessions.json'))
        self.assertIn('z1', self.read('deepseek-sessions.json'))

    def test_kimi_code_events(self):
        # Kimi Code：多模型宿主，模型名只在 SessionStart 里给（真机收到的格式：kimi-code/<模型别名>），默认演 Kimi
        for c in ('kimi', 'claude'):
            self.add_character(c)
        base = {'session_id': 'k1', 'cwd': '/tmp', 'client_type': 'kimi_code_cli'}
        self.fire('kimi', {**base, 'hook_event_name': 'SessionStart', 'source': 'startup', 'model': 'kimi-code/kimi-for-coding-highspeed', 'profile': 'agent'})
        self.fire('kimi', {**base, 'hook_event_name': 'UserPromptSubmit', 'prompt': [{'type': 'text', 'text': 'hi'}], 'is_steer': False})
        self.assertEqual(self.read('kimi-state.json')['pose'], 'listening')
        self.fire('kimi', {**base, 'hook_event_name': 'PreToolUse', 'tool_name': 'Read', 'tool_input': {'path': 'a.txt'}, 'tool_call_id': 't1'})
        self.assertEqual(self.read('kimi-state.json')['pose'], 'reading')
        self.assertEqual(self.read('kimi-sessions.json')['k1']['client'], 'kimi')
        self.assertEqual(self.read('kimi-models.json')['k1'], 'kimi-code/kimi-for-coding-highspeed')   # 不和会话状态抢同一个文件
        self.fire('kimi', {**base, 'hook_event_name': 'PermissionRequest', 'tool_name': 'Bash'})
        self.assertEqual(self.read('kimi-state.json')['pose'], 'asking')
        self.fire('kimi', {**base, 'hook_event_name': 'PermissionResult', 'tool_name': 'Bash'})
        self.assertEqual(self.read('kimi-state.json')['pose'], 'thinking')
        self.fire('kimi', {**base, 'hook_event_name': 'PreCompact', 'trigger': 'auto', 'token_count': 1})
        self.assertEqual(self.read('kimi-state.json')['pose'], 'compact')
        self.fire('kimi', {**base, 'hook_event_name': 'StopFailure', 'error_type': 'APIStatusError', 'error_message': 'x'})
        self.assertEqual(self.read('kimi-state.json')['pose'], 'oops')
        # 同一个 Kimi Code 里换成 Claude 的模型：新会话由 Claude 来演
        self.fire('kimi', {**base, 'session_id': 'k2', 'hook_event_name': 'SessionStart', 'source': 'startup', 'model': 'my-anthropic/claude-sonnet-5'})
        self.fire('kimi', {**base, 'session_id': 'k2', 'hook_event_name': 'PreToolUse', 'tool_name': 'Bash', 'tool_input': {'command': 'ls'}})
        self.assertEqual(self.read('claude-state.json')['pose'], 'running')
        self.assertEqual(self.read('claude-sessions.json')['k2']['client'], 'kimi')
        self.assertIsNotNone((self.state / 'seen-kimi').exists() or None)

    def test_opencode_model_routing_and_client(self):
        for c in ('claude', 'gpt'):
            self.add_character(c)
        self.fire('opencode', {'hook_event_name': 'SessionStart', 'session_id': 'oc1',
                               'model': 'anthropic/claude-sonnet-5'})
        self.fire('opencode', {'hook_event_name': 'PreToolUse', 'session_id': 'oc1', 'tool_name': 'Read'})
        own = self.read('claude@opencode-state.json')
        self.assertEqual((own['pose'], own['client'], own['host']), ('reading', 'opencode', 'opencode'))
        self.assertEqual(self.read('claude-sessions.json')['oc1']['client'], 'opencode')
        self.assertEqual(self.read('opencode-sessions.json')['oc1'], 'anthropic/claude-sonnet-5')
        self.assertTrue((self.state / 'seen-opencode').exists())
        self.fire('opencode', {'hook_event_name': 'ModelChanged', 'session_id': 'oc1', 'model': 'openai/gpt-6'})
        self.assertEqual(self.read('opencode-host.json')['character'], 'gpt')
        self.assertEqual(self.read('opencode-host.json')['model'], 'openai/gpt-6')
        self.fire('opencode', {'hook_event_name': 'PreToolUse', 'session_id': 'oc1', 'tool_name': 'Bash'})
        self.assertEqual(self.read('gpt@opencode-state.json')['pose'], 'running')
        self.assertNotIn('oc1', self.read('claude-sessions.json'))
        self.assertEqual(self.ledger('opencode')[-1]['client'], 'opencode')

    def test_codex_client(self):
        self.fire('gpt', {'hook_event_name': 'PreToolUse', 'session_id': 's1', 'turn_id': 'T1', 'cwd': '/tmp',
                          'model': 'gpt-test', 'tool_name': 'exec_command', 'transcript_path': str(self.transcript)})
        self.assertEqual(self.read('gpt@codex-state.json')['pose'], 'running')
        self.assertEqual(self.read('gpt@codex-state.json')['client'], 'codex')
        self.assertEqual(self.read('gpt-sessions.json')['s1']['client'], 'codex')
        self.assertEqual(self.ledger('codex')[-1]['client'], 'codex')

    def test_after_carried_per_client(self):
        # 同一客户端：工具开始后马上结束，按客户端那份也捎带上刚才的动作
        self.fire('claude', {'hook_event_name': 'PreToolUse', 'session_id': 'd1', 'tool_name': 'Read'},
                  entrypoint='claude-desktop')
        self.fire('claude', {'hook_event_name': 'PostToolUse', 'session_id': 'd1', 'tool_name': 'Read'},
                  entrypoint='claude-desktop')
        own = self.read('claude@claude-desktop-state.json')
        self.assertEqual((own['pose'], own.get('after')), ('thinking', 'reading'))

        # 两边交错：桌面开始读文件 → 终端开始跑命令（主文件被终端盖掉）→ 桌面工具结束。
        # 桌面那份要从自己的上一条捎带 reading；终端的 PostToolUse 只捎带自己的 running，不捎带桌面的
        self.fire('claude', {'hook_event_name': 'PreToolUse', 'session_id': 'd1', 'tool_name': 'Read'},
                  entrypoint='claude-desktop')
        self.fire('claude', {'hook_event_name': 'PreToolUse', 'session_id': 'c1', 'tool_name': 'Bash'})
        self.fire('claude', {'hook_event_name': 'PostToolUse', 'session_id': 'd1', 'tool_name': 'Read'},
                  entrypoint='claude-desktop')
        self.assertEqual(self.read('claude@claude-desktop-state.json').get('after'), 'reading')
        self.fire('claude', {'hook_event_name': 'PostToolUse', 'session_id': 'c1', 'tool_name': 'Bash'})
        cli = self.read('claude@claude-cli-state.json')
        self.assertEqual((cli['pose'], cli.get('after')), ('thinking', 'running'))
        # 桌面那份没被终端的事件改动
        self.assertEqual(self.read('claude@claude-desktop-state.json')['session'], 'd1')

    def test_other_client_post_does_not_carry_this_after(self):
        # 终端还没写过自己那份（退回读主文件）：主文件里是桌面的工具动作，会话不同，不能捎带
        self.fire('claude', {'hook_event_name': 'PreToolUse', 'session_id': 'd1', 'tool_name': 'Read'},
                  entrypoint='claude-desktop')
        self.fire('claude', {'hook_event_name': 'PostToolUse', 'session_id': 'c1', 'tool_name': 'Bash'})
        cli = self.read('claude@claude-cli-state.json')
        self.assertEqual(cli['pose'], 'thinking')
        self.assertNotIn('after', cli)


class AntigravitySubagentTests(HookClientBase):
    # Antigravity 派子代理：子代理是新的会话 id，开始思考时不能把主对话刚写的「派小帮手」盖掉
    def agy(self, kind, sid, tool=None):
        env = {k: v for k, v in os.environ.items() if k not in INHERITED}
        env.update(CROSSPET_DATA_DIR=str(self.data), CROSSPET_STATE_DIR=str(self.state))
        event = {'conversationId': sid, **({'toolCall': {'name': tool, 'args': {}}} if tool else {})}
        p = subprocess.run([sys.executable, str(HOOK), 'gemini', kind], input=json.dumps(event).encode(), capture_output=True, env=env, timeout=10)
        self.assertEqual(p.returncode, 0, p.stderr.decode('utf-8', 'replace'))
        return self.read('gemini-state.json')

    def test_subagents_keep_delegating(self):
        at = self.agy('PostToolUse', 'main', 'invoke_subagent')['ts']
        for sid in ('sub1', 'sub2', 'main'):   # 一次派两个，主对话也接着想：都捎带同一次派活，桌宠只演一遍
            s = self.agy('PreInvocation', sid)
            self.assertEqual((s['pose'], s.get('after'), s.get('afterTs')), ('thinking', 'delegating', at), sid)
        # 子代理自己的卡片是思考，不是派活
        self.assertEqual(self.read('gemini-sessions.json')['sub1']['pose'], 'thinking')

    def test_other_actions_do_not_cross_sessions(self):
        self.agy('PostToolUse', 'main', 'run_command')
        self.assertNotIn('after', self.agy('PreInvocation', 'other'))

    def test_old_delegating_is_not_carried(self):
        self.agy('PostToolUse', 'main', 'invoke_subagent')
        for p in self.state.glob('gemini*-state.json'):
            p.write_text(json.dumps({**json.loads(p.read_text()), 'ts': 1}))
        self.assertNotIn('after', self.agy('PreInvocation', 'sub1'))

    def test_message_to_subagent_is_delegating(self):
        self.assertEqual(self.agy('PostToolUse', 'main', 'send_message')['pose'], 'delegating')


class CustomClientTests(HookClientBase):
    def add_character(self, cid):
        d = self.data / 'characters' / cid
        d.mkdir(parents=True, exist_ok=True)
        (d / 'character.json').write_text('{"name": "X"}', encoding='utf-8')
        (d / 'idle.webp').write_bytes(b'x')

    def test_isolated_from_codex_and_claude_code(self):
        for cid in ('gpt', 'claude', 'gemini'):
            self.add_character(cid)
        codex_home = Path(self.tmp.name, 'no-codex')
        # 仅先由自定义客户端上报：不碰 Codex / Claude Code 的心跳、宿主路由、计数和事件账本
        self.fire(
            'gpt',
            {
                'hook_event_name': 'PreToolUse',
                'session_id': 'pi-s1',
                'model': 'claude-sonnet-4-6',   # 传了 CROSSPET_CLIENT 后直接按第一个参数演，不按模型改角
                'tool_name': 'Bash',
                'cwd': str(codex_home / 'memories'),
                'transcript_path': str(Path(self.tmp.name, 'missing.jsonl')),
            },
            extra_env={'CROSSPET_CLIENT': 'pi', 'ANTHROPIC_MODEL': 'claude-opus'},
        )
        own = self.read('gpt@pi-state.json')
        self.assertIsNotNone(own)
        self.assertEqual((own['pose'], own['client'], own['originClient'], own['source'], own['host']),
                         ('running', 'pi', 'pi', 'pi', 'pi'))
        self.assertTrue((self.state / 'seen-pi').exists())
        self.assertFalse((self.state / 'seen-gpt').exists())
        self.assertIsNone(self.read('gpt-host.json'))
        self.assertIsNone(self.read('gpt-models.json'))
        self.assertIsNone(self.read('gpt-turn-tools.json'))
        self.assertIsNotNone(self.read('pi-turn-tools.json'))
        self.assertFalse((self.data / 'events' / 'codex.jsonl').exists())
        self.assertEqual(self.ledger('pi')[-1]['client'], 'pi')

        # 与 Codex 和 Claude Code 并发交错干活：各自状态、会话卡片、计数、账本和快工具捎带完全独立
        self.fire('gpt', {'hook_event_name': 'PreToolUse', 'session_id': 'codex-s1', 'turn_id': 'T1',
                          'cwd': '/tmp', 'model': 'gpt-5', 'tool_name': 'Read',
                          'transcript_path': str(self.transcript)})
        self.fire('claude', {'hook_event_name': 'PreToolUse', 'session_id': 'claude-s1', 'tool_name': 'Edit'})
        self.fire('gpt', {'hook_event_name': 'PostToolUse', 'session_id': 'pi-s1', 'tool_name': 'Bash'},
                  extra_env={'CROSSPET_CLIENT': 'pi'})
        self.fire('gpt', {'hook_event_name': 'PostToolUse', 'session_id': 'codex-s1', 'turn_id': 'T1',
                          'cwd': '/tmp', 'model': 'gpt-5', 'tool_name': 'Read',
                          'transcript_path': str(self.transcript)})

        self.assertEqual(self.read('gpt@pi-state.json').get('after'), 'running')
        self.assertEqual(self.read('gpt@codex-state.json').get('after'), 'reading')
        self.assertEqual(self.read('claude@claude-cli-state.json')['pose'], 'writing')
        gpt_sessions = self.read('gpt-sessions.json')
        self.assertEqual(gpt_sessions['pi-s1']['client'], 'pi')
        self.assertEqual(gpt_sessions['codex-s1']['client'], 'codex')
        self.assertEqual(self.read('claude-sessions.json')['claude-s1']['client'], 'claude-cli')
        self.assertEqual(self.ledger('codex')[-1]['client'], 'codex')
        self.assertEqual(self.ledger('claude-hooks')[-1]['client'], 'claude-cli')
        self.assertEqual(self.ledger('pi')[-1]['client'], 'pi')

    def test_same_session_role_switch_retires_old_character_only(self):
        for cid in ('gpt', 'claude', 'gemini'):
            self.add_character(cid)
        # Codex 占着 gpt 的一个会话，不能被 pi 换角色误删
        self.fire('gpt', {'hook_event_name': 'PreToolUse', 'session_id': 'codex-s1', 'turn_id': 'T1',
                          'cwd': '/tmp', 'model': 'gpt-5', 'tool_name': 'Read',
                          'transcript_path': str(self.transcript)})
        self.fire('gpt', {'hook_event_name': 'PreToolUse', 'session_id': 'pi-s1', 'tool_name': 'Bash'},
                  extra_env={'CROSSPET_CLIENT': 'pi'})
        self.assertIn('pi-s1', self.read('gpt-sessions.json'))
        self.assertIn('codex-s1', self.read('gpt-sessions.json'))

        # 同一会话从 gpt 换到 claude：旧角色 gpt 名下只清掉 pi-s1，Codex 的 codex-s1 留着
        self.fire('claude', {'hook_event_name': 'PreToolUse', 'session_id': 'pi-s1', 'tool_name': 'Read'},
                  extra_env={'CROSSPET_CLIENT': 'pi'})
        self.assertNotIn('pi-s1', self.read('gpt-sessions.json'))
        self.assertIn('codex-s1', self.read('gpt-sessions.json'))
        self.assertEqual(self.read('claude-sessions.json')['pi-s1']['client'], 'pi')

        # 再换到 gemini：claude 名下的 pi-s1 也被清掉
        self.fire('gemini', {'hook_event_name': 'PreToolUse', 'session_id': 'pi-s1', 'tool_name': 'find'},
                  extra_env={'CROSSPET_CLIENT': 'pi'})
        self.assertNotIn('pi-s1', self.read('claude-sessions.json'))
        self.assertEqual(self.read('gemini-sessions.json')['pi-s1']['client'], 'pi')

    def test_missing_invalid_or_reserved_custom_client_keeps_default_behavior(self):
        self.add_character('gpt')
        bad_values = (None, '', 'Pi', 'my_ai', 'pi/1', '../pi', 'codex', 'claude-cli',
                      'claude-desktop', 'claude-hooks', 'antigravity', 'deepseek', 'opencode', 'current')
        for val in bad_values:
            with self.subTest(client=val):
                extra_env = {'CROSSPET_CLIENT': val} if val is not None else None
                self.fire('gpt', {'hook_event_name': 'PreToolUse', 'session_id': 's1', 'turn_id': 'T1',
                                  'cwd': '/tmp', 'model': 'gpt-5', 'tool_name': 'Read',
                                  'transcript_path': str(self.transcript)}, extra_env=extra_env)
                own = self.read('gpt@codex-state.json')
                self.assertEqual((own['client'], own['source']), ('codex', 'codex'))
                self.assertEqual(self.read('gpt-sessions.json')['s1']['client'], 'codex')
                self.assertEqual(self.read('gpt-host.json')['character'], 'gpt')
                self.assertEqual(self.ledger('codex')[-1]['client'], 'codex')
                if val:
                    self.assertFalse((self.state / f'seen-{val}').exists())

    def test_find_tool_exact_match_only(self):
        self.fire('gemini', {'hook_event_name': 'PreToolUse', 'session_id': 's1', 'tool_name': 'find'},
                  extra_env={'CROSSPET_CLIENT': 'my-agent-1'})
        self.assertEqual(self.read('gemini@my-agent-1-state.json')['pose'], 'reading')

        self.fire('gemini', {'hook_event_name': 'PreToolUse', 'session_id': 's1', 'tool_name': 'FIND'},
                  extra_env={'CROSSPET_CLIENT': 'my-agent-1'})
        self.assertEqual(self.read('gemini@my-agent-1-state.json')['pose'], 'reading')

        self.fire('gemini', {'hook_event_name': 'PreToolUse', 'session_id': 's1', 'tool_name': 'find_by_name'},
                  extra_env={'CROSSPET_CLIENT': 'my-agent-1'})
        self.assertEqual(self.read('gemini@my-agent-1-state.json')['pose'], 'reading')

        for tool in ('pathfinder', 'find_and_delete', 'my_finder'):
            with self.subTest(tool=tool):
                self.fire('gemini', {'hook_event_name': 'PreToolUse', 'session_id': 's1', 'tool_name': tool},
                          extra_env={'CROSSPET_CLIENT': 'my-agent-1'})
                self.assertEqual(self.read('gemini@my-agent-1-state.json')['pose'], 'running')


if __name__ == '__main__':
    unittest.main()

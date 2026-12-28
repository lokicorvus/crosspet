# 钩子脚本的回归测试：python tests/hook_test.py
# 用沙箱数据目录跑真的 crosspet-hook.py，只看它写出了什么、花了多久、有没有报错，不碰本机任何配置
#
# 多模型宿主（claude / gpt / qwen）按模型选角色、模型表与会话状态分开存，以及角色还没画立绘时的降级。
# #19 的 stdin 读取回归测试在上游的 tests/hook_stdin_test.py 里，这里不再重复一份。
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
HOOK = REPO / 'integrations/crosspet-hook.py'


class HookModelHostTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.data = Path(self.tmp.name) / 'data'
        self.state = Path(self.tmp.name) / 'state'
        self.data.mkdir()
        self.state.mkdir()
    def tearDown(self):
        self.tmp.cleanup()
    def add_character(self, cid, idle=True):
        d = self.data / 'characters' / cid
        d.mkdir(parents=True)
        (d / 'character.json').write_text('{"name": "X"}', encoding='utf-8')
        if idle:
            (d / 'idle.webp').write_bytes(b'x')   # installed() 只看这张在不在，内容无所谓
        return d
    def fire(self, character, event):
        env = dict(os.environ, CROSSPET_DATA_DIR=str(self.data), CROSSPET_STATE_DIR=str(self.state))
        p = subprocess.run([sys.executable, str(HOOK), character], input=json.dumps(event).encode(),
                           capture_output=True, env=env)
        out = p.stderr.decode('utf-8', 'replace')
        self.assertNotIn('Traceback', out)
        self.assertEqual(p.returncode, 0, out)
        return p
    def read(self, name):
        try:
            return json.loads((self.state / name).read_text(encoding='utf-8'))
        except FileNotFoundError:
            return None

    def test_recent_phases_survive_later_events(self):
        """压缩、子任务连着来，后一条不盖掉前一条；只记事件名和时间"""
        self.add_character('claude')
        base = {'session_id': 's'}
        for name, extra in (('PreToolUse', {'tool_name': 'Task', 'tool_input': {'prompt': 'secret'}}), ('PreToolUse', {'tool_name': 'Agent'}),
                            ('PreToolUse', {'tool_name': 'TaskList'}), ('SubagentStop', {}), ('PreCompact', {}),
                            ('PostCompact', {'trigger': 'manual'}), ('PostToolUse', {'tool_name': 'Read'})):
            self.fire('claude', {**base, 'hook_event_name': name, **extra})
        card = self.read('claude-sessions.json')['s']
        self.assertEqual([r['event'] for r in card['recent']],
                         ['SubagentStart', 'SubagentStart', 'SubagentStop', 'PreCompact', 'PostCompact'])
        self.assertTrue(all(set(r) == {'event', 'ts', 'turn'} for r in card['recent']))
        self.assertNotIn('recent', self.read('claude-state.json'))   # 最后一条不是这类事件
        self.assertNotIn('child', card)
        self.fire('claude', {**base, 'hook_event_name': 'PreToolUse', 'tool_name': 'Read', 'agent_id': 'x'})
        self.assertTrue(self.read('claude-state.json')['child'] and self.read('claude-sessions.json')['s']['child'])
        # 过了 5 秒的不再带着
        path = self.state / 'claude-sessions.json'
        known = json.loads(path.read_text())
        for r in known['s']['recent']:
            r['ts'] -= 6
        path.write_text(json.dumps(known))
        self.fire('claude', {**base, 'hook_event_name': 'PostToolUse', 'tool_name': 'Read'})
        self.assertNotIn('recent', self.read('claude-sessions.json')['s'])

    def test_codex_choice_tools(self):
        self.add_character('gpt')
        for tool in ('request_user_input', 'request_user_input_async', 'functions.request_user_input_async'):
            event = {'session_id': 'choice', 'tool_name': tool}
            self.fire('gpt', {**event, 'hook_event_name': 'PreToolUse'})
            ask = self.read('gpt-state.json')
            self.assertEqual(ask['pose'], 'asking', tool)
            self.fire('gpt', {**event, 'hook_event_name': 'PostToolUse'})
            self.assertEqual(self.read('gpt-state.json')['pose'], 'thinking', tool)
            self.fire('gpt', {**event, 'hook_event_name': 'PreToolUse', 'tool_name': 'Bash'})
            expected = ask['ts'] if tool.endswith('_async') else None
            self.assertEqual(self.read('gpt-sessions.json')['choice'].get('asyncAskTs'), expected)

    # 宿主名同时也是角色名的多模型宿主（qwen）：<名字>-sessions.json 归多会话状态用，
    # 模型必须另记 <名字>-models.json。混在一起时第二条事件会把会话状态当模型名读，直接崩
    def test_named_multi_model_host_keeps_models_and_sessions_apart(self):
        self.add_character('qwen')
        self.fire('qwen', {'hook_event_name': 'SessionStart', 'session_id': 's1', 'model': 'qwen3.8-max', 'source': 'startup'})
        self.assertEqual(self.read('qwen-host.json')['character'], 'qwen')
        # 第二条事件不带模型名：要按会话记住的模型继续判角色，而不是崩掉
        self.fire('qwen', {'hook_event_name': 'PreToolUse', 'session_id': 's1', 'tool_name': 'bash'})
        self.assertEqual(self.read('qwen-host.json')['character'], 'qwen')
        self.assertEqual(self.read('qwen-host.json')['model'], 'qwen3.8-max')
        self.assertEqual(self.read('qwen-state.json')['pose'], 'running')
        # 两个文件各管各的：会话状态是 {pose,event,ts}，模型表是 {会话: 模型名}
        self.assertIn('pose', self.read('qwen-sessions.json')['s1'])
        self.assertEqual(self.read('qwen-models.json'), {'s1': 'qwen3.8-max'})
    def test_named_multi_model_host_survives_many_events(self):
        # 崩在「第二条事件」上，所以多来几条
        self.add_character('qwen')
        self.fire('qwen', {'hook_event_name': 'SessionStart', 'session_id': 's1', 'model': 'qwen3.8-max', 'source': 'startup'})
        for event in ('PreToolUse', 'PostToolUse', 'PreToolUse', 'Stop', 'UserPromptSubmit'):
            self.fire('qwen', {'hook_event_name': event, 'session_id': 's1', 'tool_name': 'read_file'})
    # 用仓库里真实的 characters/qwen/ 验证交付物，而不只依赖 add_character 的占位图。
    # 立绘和接入是分开提交的：只有接入、还没合入素材时，这里就没有可读的角色文件，跳过而不是失败。
    @unittest.skipUnless((REPO / 'characters' / 'qwen' / 'idle.webp').exists(),
                         '需要 characters/qwen/ 里的真实立绘')
    def test_bundled_qwen_character_is_selected(self):
        source = REPO / 'characters' / 'qwen'
        target = self.data / 'characters' / 'qwen'
        target.mkdir(parents=True)
        shutil.copy2(source / 'character.json', target / 'character.json')
        shutil.copy2(source / 'idle.webp', target / 'idle.webp')
        self.fire('qwen', {'hook_event_name': 'SessionStart', 'session_id': 's1', 'model': 'qwen3.8-max'})
        self.assertEqual(self.read('qwen-host.json')['character'], 'qwen')
        self.assertEqual(self.read('qwen-state.json')['pose'], 'idle')
    def test_parallel_qwen_sessions_keep_each_model(self):
        # 并行钩子不能争用同一个临时文件，也不能在读旧表、写新表时丢掉别的会话。
        self.add_character('qwen')
        def start(i):
            self.fire('qwen', {'hook_event_name': 'SessionStart', 'session_id': f's{i}', 'model': f'qwen3.8-max-{i}'})
        with ThreadPoolExecutor(max_workers=8) as pool:
            list(pool.map(start, range(8)))
        self.assertEqual(self.read('qwen-models.json'), {f's{i}': f'qwen3.8-max-{i}' for i in range(8)})
    def test_model_without_character_falls_back_to_current(self):
        # 目标安装目录没有立绘时：别报错，交给当前角色来演
        self.fire('qwen', {'hook_event_name': 'SessionStart', 'session_id': 's1', 'model': 'qwen3.8-max', 'source': 'startup'})
        self.assertIsNone(self.read('qwen-host.json')['character'])
        self.assertEqual(self.read('current-state.json')['event'], 'SessionStart')
    def test_other_provider_in_qwen_code_maps_to_its_character(self):
        self.add_character('qwen')
        self.add_character('glm')
        self.fire('qwen', {'hook_event_name': 'SessionStart', 'session_id': 's1', 'model': 'glm-4.6', 'source': 'startup'})
        self.assertEqual(self.read('qwen-host.json')['character'], 'glm')
    # Qoder 认不出的模型（促销期的匿名模型）由千问来演（#57）
    def test_unknown_model_in_qoder_is_played_by_qwen(self):
        self.add_character('qwen')
        self.fire('qoder', {'hook_event_name': 'SessionStart', 'session_id': 's1', 'model': 'HungerG', 'source': 'startup'})
        self.assertEqual(self.read('qoder-host.json')['character'], 'qwen')
        self.assertEqual(self.read('qwen-state.json')['event'], 'SessionStart')
    def test_qoder_model_names_pick_their_characters(self):
        # 0.6.2 自带模型的显示名；没读到模型表时报的是内部代号
        for who in ('qwen', 'glm', 'kimi', 'deepseek', 'minimax'):
            self.add_character(who)
        for model, who in {'Qwen4-Max': 'qwen', 'GLM-5.3-Flash': 'glm', 'Kimi-K3.1-Pro': 'kimi', 'DeepSeek-V4-Pro': 'deepseek',
                           'MiniMax-M3.1-Flash': 'minimax', 'Auto': 'qwen', 'Cantus': 'qwen', 'Step-5': 'qwen',
                           'qfmodel': 'qwen', 'qmodel_latest': 'qwen', 'gmodel': 'glm', 'gmodel_latest': 'glm', 'gfmodel': 'glm', 'gm51model': 'glm',
                           'kmodel': 'kimi', 'kmodel_latest': 'kimi', 'dmodel': 'deepseek', 'dfmodel': 'deepseek', 'mmodel': 'minimax',
                           'cmodel': 'qwen', 'hmodel': 'qwen'}.items():
            with self.subTest(model):
                self.fire('qoder', {'hook_event_name': 'SessionStart', 'session_id': 's-' + model, 'model': model, 'source': 'startup'})
                self.assertEqual(self.read('qoder-host.json')['character'], who)
    def test_qoder_prompt_reads_switched_model_from_transcript(self):
        # 发消息的事件不带模型名，但会话文件里 Qoder 已经先写好了换过的模型：发出那一刻就换人
        for who in ('qwen', 'minimax', 'kimi'):
            self.add_character(who)
        log = self.data / 'talk.jsonl'
        config = lambda m: json.dumps({'type': 'runtime-config', 'model': m}) + '\n'
        chat = json.dumps({'type': 'user', 'message': {'content': '"runtime-config" kmodel ' + '长' * 200000}}, ensure_ascii=False) + '\n'
        prompt = {'hook_event_name': 'UserPromptSubmit', 'session_id': 's1', 'transcript_path': str(log)}
        start = {'hook_event_name': 'SessionStart', 'session_id': 's1', 'model': 'Qwen3.8-Flash', 'transcript_path': str(log)}
        self.fire('qoder', start)   # 文件还没有
        self.fire('qoder', prompt)
        self.assertEqual(self.read('qoder-host.json')['character'], 'qwen')
        log.write_text(config('qfmodel') + chat + config('mmodel_latest') + '{"type": "active-leaf"}\n{"type": "runtime-con', encoding='utf-8')
        self.fire('qoder', prompt)
        self.assertEqual(self.read('qoder-host.json')['character'], 'minimax')
        self.assertEqual(self.read('minimax-state.json')['pose'], 'listening')
        with log.open('a', encoding='utf-8') as f:
            f.write('\n' + config('auto'))
        self.fire('qoder', prompt)
        self.assertEqual(self.read('qoder-host.json')['character'], 'qwen')
        # 认不出的代号（自己接的模型）：沿用上次报的模型名
        self.fire('qoder', {**start, 'hook_event_name': 'Stop', 'model': 'Kimi-K3.1-Pro'})
        with log.open('a', encoding='utf-8') as f:
            f.write(config('custom-8f2a'))
        self.fire('qoder', prompt)
        self.assertEqual(self.read('qoder-host.json')['character'], 'kimi')
    def test_claude_code_on_minimax_endpoint(self):
        # 模型名认不出时看接口地址；国内、国际两个域名
        self.add_character('minimax')
        for url in ('https://api.minimaxi.com/anthropic', 'https://api.minimax.io/anthropic'):
            with mock.patch.dict(os.environ, {'ANTHROPIC_BASE_URL': url, 'ANTHROPIC_MODEL': ''}):
                self.fire('claude', {'hook_event_name': 'SessionStart', 'session_id': url, 'model': 'M3'})
            self.assertEqual(self.read('claude-host.json')['character'], 'minimax')
    def test_qoder_switching_model_mid_session(self):
        # 发消息的事件不带模型名，沿用上次的；工具、答完的事件带，换了模型从那时起换人
        self.add_character('qwen')
        self.add_character('kimi')
        for event, model, who in (('SessionStart', 'Qwen3.8-Flash', 'qwen'), ('UserPromptSubmit', None, 'qwen'),
                                  ('PreToolUse', 'Kimi-K3.1-Pro', 'kimi'), ('Stop', 'Kimi-K3.1-Pro', 'kimi'), ('UserPromptSubmit', None, 'kimi')):
            self.fire('qoder', {'hook_event_name': event, 'session_id': 's1', 'tool_name': 'Read', **({'model': model} if model else {})})
            self.assertEqual(self.read('qoder-host.json')['character'], who, event)
    # 有自家模型的宿主，认不出的模型由自家角色来演（#108）；自家角色没装才由当前角色来演
    def test_unknown_model_goes_to_the_hosts_own_character(self):
        own = {'workbuddy': 'hunyuan', 'zcode': 'glm', 'qwen': 'qwen', 'qoder': 'qwen', 'kimi': 'kimi', 'trae': 'doubao', 'minimax': 'minimax'}
        for who in set(own.values()):
            self.add_character(who)
        for host, who in own.items():
            with self.subTest(host):
                self.fire(host, {'hook_event_name': 'SessionStart', 'session_id': 's1', 'model': 'HungerG', 'source': 'startup'})
                self.assertEqual(self.read(f'{host}-host.json')['character'], who)
                self.assertEqual(self.read(f'{who}-state.json')['event'], 'SessionStart')
    def test_unknown_model_without_own_character_goes_to_current(self):
        for host in ('zcode', 'workbuddy', 'opencode'):   # GLM、混元没装；OpenCode 没有自家角色
            with self.subTest(host):
                self.fire(host, {'hook_event_name': 'SessionStart', 'session_id': 's1', 'model': 'HungerG', 'source': 'startup'})
                self.assertIsNone(self.read(f'{host}-host.json')['character'])
                self.assertEqual(self.read('current-state.json')['event'], 'SessionStart')
    # 混元 2026 年起的模型名是 Hy3、hy4.1-flash（WorkBuddy 实际报的），不带 hunyuan；腾讯云托管的别家模型不能算她
    def test_hunyuan_model_names(self):
        for who in ('hunyuan', 'deepseek'):
            self.add_character(who)
        for model, who in (('hunyuan-turbos-latest', 'hunyuan'), ('Hy3', 'hunyuan'), ('hy3-preview', 'hunyuan'), ('tencent/hy3-20260706', 'hunyuan'),
                           ('hy4.1-flash', 'hunyuan'), ('openrouter/hy5', 'hunyuan'), ('why3-large', None), ('hyper-1', None),
                           ('tencent/deepseek-v3', 'deepseek'), ('tencent-other', None)):
            self.fire('opencode', {'hook_event_name': 'SessionStart', 'session_id': model, 'model': model})
            self.assertEqual(self.read('opencode-host.json')['character'], who, model)
    # MiniMax Code：宿主名就是角色名（同 qwen），按模型选角色；角色没装（立绘还没导入）时由当前角色来演
    def test_minimax_code_plays_minimax_and_keeps_models_apart(self):
        self.add_character('minimax')
        self.fire('minimax', {'hook_event_name': 'SessionStart', 'session_id': 's1', 'cwd': '/tmp', 'model': 'MiniMax-M2.5'})
        self.fire('minimax', {'hook_event_name': 'PreToolUse', 'session_id': 's1', 'cwd': '/tmp', 'tool_name': 'bash', 'tool_input': {'command': 'ls'}})
        self.assertEqual(self.read('minimax-host.json')['character'], 'minimax')
        self.assertEqual(self.read('minimax-state.json')['pose'], 'running')
        self.assertEqual(self.read('minimax-models.json'), {'s1': 'MiniMax-M2.5'})
    def test_minimax_code_without_artwork_goes_to_current(self):
        self.fire('minimax', {'hook_event_name': 'SessionStart', 'session_id': 's1', 'cwd': '/tmp', 'model': 'MiniMax-M2.5'})
        self.assertIsNone(self.read('minimax-host.json')['character'])
        self.assertEqual(self.read('current-state.json')['event'], 'SessionStart')
    def test_minimax_code_other_provider_maps_to_its_character(self):
        self.add_character('minimax'); self.add_character('glm')
        self.fire('minimax', {'hook_event_name': 'SessionStart', 'session_id': 's1', 'cwd': '/tmp', 'model': 'glm-4.6'})
        self.assertEqual(self.read('minimax-host.json')['character'], 'glm')
    def test_minimax_models_elsewhere(self):
        self.add_character('minimax')
        for model in ('MiniMax-M2.5', 'minimax/minimax-m2', 'abab6.5s-chat'):
            self.fire('qwen', {'hook_event_name': 'SessionStart', 'session_id': model, 'model': model})
            self.assertEqual(self.read('qwen-host.json')['character'], 'minimax', model)
    def test_minimax_code_tool_names_map_to_poses(self):
        self.add_character('minimax')
        self.fire('minimax', {'hook_event_name': 'SessionStart', 'session_id': 's1', 'cwd': '/tmp', 'model': 'MiniMax-M2.5'})
        for tool, pose in (('read', 'reading'), ('grep', 'reading'), ('write', 'writing'), ('edit', 'writing'), ('bash', 'running'),
                           ('web_search', 'searching'), ('browser_navigate', 'searching'), ('ask_user', 'asking'),
                           ('image_synthesize', 'drawing'), ('gen_videos', 'drawing'), ('images_understand', 'reading'),
                           ('workspace_semantic_search', 'reading'), ('assignment_create', 'delegating'), ('task', 'delegating')):
            self.fire('minimax', {'hook_event_name': 'PreToolUse', 'session_id': 's1', 'cwd': '/tmp', 'tool_name': tool, 'tool_input': {}})
            self.assertEqual(self.read('minimax-state.json')['pose'], pose, tool)
    # Qwen Code 的工具 id（来自它自带的 docs/features/hooks.md 和工具名常量）：常用的都要演对动作
    def test_qwen_code_tool_ids_map_to_poses(self):
        self.add_character('qwen')
        self.fire('qwen', {'hook_event_name': 'SessionStart', 'session_id': 's1', 'model': 'qwen3.8-max', 'source': 'startup'})
        expect = {'read_file': 'reading', 'grep_search': 'reading', 'glob': 'reading', 'list_directory': 'reading',
                  'zoom_image': 'reading', 'write_file': 'writing', 'edit': 'writing', 'run_shell_command': 'running',
                  'web_fetch': 'searching', 'web_search': 'searching', 'agent': 'delegating',
                  'ask_user_question': 'asking', 'image_gen': 'drawing'}
        got = {}
        for tool in expect:
            self.fire('qwen', {'hook_event_name': 'PreToolUse', 'session_id': 's1', 'tool_name': tool, 'tool_input': {}})
            got[tool] = self.read('qwen-state.json')['pose']
        self.assertEqual(got, expect)

    # 用千问账号登录时，Qwen Code 报的模型名是别名 coder-model（它的 QWEN_OAUTH_MODELS，实为 Qwen 3.7 Max），10-19 本机实测收到
    def test_qwen_oauth_alias_coder_model_is_qwen(self):
        self.add_character('qwen')
        self.fire('qwen', {'hook_event_name': 'SessionStart', 'session_id': 's1', 'model': 'coder-model', 'source': 'startup'})
        self.assertEqual(self.read('qwen-host.json')['character'], 'qwen')

    # 别的宿主里用 Grok 模型（OpenRouter 的 x-ai/grok-…、xAI 自家的 grok-…）时换成 Grok
    def test_grok_model_is_grok(self):
        self.add_character('qwen')
        self.add_character('grok')
        for sid, model in (('s1', 'grok-4.7'), ('s2', 'x-ai/grok-code-fast-2')):
            self.fire('qwen', {'hook_event_name': 'SessionStart', 'session_id': sid, 'model': model, 'source': 'startup'})
            self.assertEqual(self.read('qwen-host.json')['character'], 'grok', model)

    def test_session_start_writes_heartbeat(self):
        self.add_character('qwen')
        self.fire('qwen', {'hook_event_name': 'SessionStart', 'session_id': 's1', 'model': 'qwen3.8-max', 'source': 'startup'})
        self.assertTrue((self.state / 'seen-qwen').exists())



class HookGrokTests(unittest.TestCase):
    """Grok Build：字段是驼峰写法（sessionId / toolName / toolInput），每个钩子进程都带 GROK_HOOK_EVENT；
    它还会读 ~/.claude/settings.json 里的钩子，那边的 CrossPet 钩子会被它以 claude 的名义触发"""
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.data, self.state, self.grok_home = root / 'data', root / 'state', root / 'grok'
        for d in (self.data, self.state, self.grok_home):
            d.mkdir()
        for cid in ('grok', 'claude'):
            c = self.data / 'characters' / cid
            c.mkdir(parents=True)
            (c / 'character.json').write_text('{}', encoding='utf-8')
            (c / 'idle.webp').write_bytes(b'x')
    def tearDown(self):
        self.tmp.cleanup()
    def fire(self, character, event, grok=True):
        env = dict(os.environ, CROSSPET_DATA_DIR=str(self.data), CROSSPET_STATE_DIR=str(self.state), GROK_HOME=str(self.grok_home))
        env.pop('GROK_HOOK_EVENT', None)
        if grok:
            env['GROK_HOOK_EVENT'] = 'pre_tool_use'
        p = subprocess.run([sys.executable, str(HOOK), character], input=json.dumps(event).encode(), capture_output=True, env=env)
        self.assertEqual(p.returncode, 0, p.stderr.decode('utf-8', 'replace'))
    def read(self, name):
        try:
            return json.loads((self.state / name).read_text(encoding='utf-8'))
        except FileNotFoundError:
            return None

    def test_camel_case_tools(self):
        for tool, pose in (('run_terminal_command', 'running'), ('read_file', 'reading'), ('search_replace', 'writing'), ('web_search', 'searching')):
            self.fire('grok', {'hook_event_name': 'PreToolUse', 'sessionId': 's1', 'toolName': tool, 'toolInput': {}})
            self.assertEqual(self.read('grok-state.json')['pose'], pose, tool)

    def test_stop_cancelled_is_interrupt(self):
        self.fire('grok', {'hook_event_name': 'StopCancelled', 'sessionId': 's1', 'reason': 'user_interrupt'})
        self.assertEqual((self.read('grok-state.json')['pose'], self.read('grok-state.json')['event']), ('surprised', 'Stop'))

    def test_shutdown_stop_after_session_end_is_ignored(self):
        # 10-27 实测：会话关闭（SessionEnd）后 Grok 还会补发一个 reason=shutdown 的 Stop，不能把睡着的她拉回「开心」
        self.fire('grok', {'hook_event_name': 'SessionEnd', 'session_id': 's1', 'reason': 'shutdown'})
        self.fire('grok', {'hook_event_name': 'Stop', 'session_id': 's1', 'reason': 'shutdown', 'stop_hook_active': False})
        self.assertEqual(self.read('grok-state.json')['pose'], 'sleeping')
        # 真正的一轮结束（reason=end_turn）照常开心
        self.fire('grok', {'hook_event_name': 'Stop', 'session_id': 's2', 'reason': 'end_turn', 'promptId': 'p1'})
        self.assertEqual(self.read('grok-state.json')['pose'], 'happy')

    def test_permission_notification_is_asking(self):
        self.fire('grok', {'hook_event_name': 'Notification', 'sessionId': 's1', 'notificationType': 'permission_prompt'})
        self.assertEqual(self.read('grok-state.json')['pose'], 'asking')

    def test_claude_hook_fired_by_grok_plays_grok(self):
        # 只接了 Claude 钩子、没单独接 Grok：Grok 干活时由 Grok 来演，不能当成 Claude
        self.fire('claude', {'hook_event_name': 'PreToolUse', 'sessionId': 's1', 'toolName': 'read_file', 'toolInput': {}})
        self.assertEqual(self.read('grok-state.json')['pose'], 'reading')
        self.assertIsNone(self.read('claude-state.json'))

    def test_claude_hook_fired_by_grok_is_dropped_when_grok_is_integrated(self):
        # 两边都接了：Grok 自己那份会演，Claude 那份丢掉，免得演两遍
        (self.grok_home / 'hooks').mkdir()
        (self.grok_home / 'hooks' / 'crosspet.json').write_text('{"hooks": {}}', encoding='utf-8')
        self.fire('claude', {'hook_event_name': 'PreToolUse', 'sessionId': 's1', 'toolName': 'read_file', 'toolInput': {}})
        self.assertIsNone(self.read('grok-state.json'))
        self.assertIsNone(self.read('claude-state.json'))

    def test_real_claude_is_untouched(self):
        self.fire('claude', {'hook_event_name': 'PreToolUse', 'session_id': 's1', 'tool_name': 'Read', 'tool_input': {}}, grok=False)
        self.assertEqual(self.read('claude-state.json')['pose'], 'reading')


class HookTraeTests(unittest.TestCase):
    """TRAE（字节）：事件格式和 Claude Code 一样，但没有模型名（2026-11-22 TRAE CN 3.4.22 实测），默认由豆包来演；
    每个钩子进程都带 TRAE_PROJECT_DIR。打开「导入 CLAUDE 中的 Hooks 配置」后它也会以 claude 的名义触发 CrossPet 的 Claude 钩子"""
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.data, self.state, self.home = root / 'data', root / 'state', root / 'home'
        for d in (self.data, self.state, self.home):
            d.mkdir()
    def tearDown(self):
        self.tmp.cleanup()
    def add_character(self, cid):
        c = self.data / 'characters' / cid
        c.mkdir(parents=True)
        (c / 'character.json').write_text('{}', encoding='utf-8')
        (c / 'idle.webp').write_bytes(b'x')
    def fire(self, character, event, trae=True):
        env = dict(os.environ, CROSSPET_DATA_DIR=str(self.data), CROSSPET_STATE_DIR=str(self.state),
                   HOME=str(self.home), USERPROFILE=str(self.home))
        for k in ('TRAE_PROJECT_DIR', 'GROK_HOOK_EVENT', 'ANTHROPIC_MODEL', 'ANTHROPIC_BASE_URL'):
            env.pop(k, None)
        if trae:
            env['TRAE_PROJECT_DIR'] = str(self.home / 'proj')
        p = subprocess.run([sys.executable, str(HOOK), character], input=json.dumps(event).encode(), capture_output=True, env=env)
        self.assertEqual(p.returncode, 0, p.stderr.decode('utf-8', 'replace'))
    def read(self, name):
        try:
            return json.loads((self.state / name).read_text(encoding='utf-8'))
        except FileNotFoundError:
            return None
    def ev(self, name, **kw):
        return dict(kw, hook_event_name=name, session_id='6b02', agent_id='solo_agent', agent_type='solo_agent')

    def test_doubao_plays_by_default(self):
        self.add_character('doubao')
        for tool, pose in (('Glob', 'reading'), ('LS', 'reading'), ('Read', 'reading'), ('Write', 'writing'),
                           ('RunCommand', 'running'), ('WebSearch', 'searching'), ('AskUserQuestion', 'asking')):
            self.fire('trae', self.ev('PreToolUse', tool_name=tool, tool_input={}))
            self.assertEqual(self.read('doubao-state.json')['pose'], pose, tool)
        self.assertEqual(self.read('trae-host.json')['character'], 'doubao')

    def test_without_doubao_current_plays(self):
        self.fire('trae', self.ev('PreToolUse', tool_name='Read', tool_input={}))
        self.assertEqual(self.read('current-state.json')['pose'], 'reading')
        self.assertIsNone(self.read('doubao-state.json'))

    def test_asking_notifications(self):
        self.add_character('doubao')
        for kind in ('permission_prompt', 'ask_user_question', 'document_review', 'browser_interaction'):
            self.fire('trae', self.ev('UserPromptSubmit', prompt='x'))
            self.fire('trae', self.ev('Notification', notification_type=kind, message='m'))
            self.assertEqual(self.read('doubao-state.json')['pose'], 'asking', kind)
        # 一轮做完后的 idle_prompt 不算在等你
        self.fire('trae', self.ev('Stop', stop_hook_active=False))
        self.fire('trae', self.ev('Notification', notification_type='idle_prompt', message='Agent has completed the task'))
        self.assertEqual(self.read('doubao-state.json')['pose'], 'happy')

    def test_claude_hook_fired_by_trae_plays_trae(self):
        self.add_character('doubao')
        self.add_character('claude')
        self.fire('claude', self.ev('PreToolUse', tool_name='Read', tool_input={}))
        self.assertEqual(self.read('doubao-state.json')['pose'], 'reading')
        self.assertIsNone(self.read('claude-state.json'))

    def test_claude_hook_fired_by_trae_is_dropped_when_trae_is_integrated(self):
        self.add_character('doubao')
        (self.home / '.trae-cn').mkdir()
        (self.home / '.trae-cn' / 'hooks.json').write_text('{"version": 1, "hooks": {"Stop": [{"hooks": [{"type": "command", "command": "python3 crosspet-hook.py trae"}]}]}}', encoding='utf-8')
        self.fire('claude', self.ev('PreToolUse', tool_name='Read', tool_input={}))
        self.assertIsNone(self.read('doubao-state.json'))
        self.assertIsNone(self.read('claude-state.json'))

    def test_real_claude_is_untouched(self):
        self.add_character('claude')
        self.fire('claude', {'hook_event_name': 'PreToolUse', 'session_id': 's1', 'tool_name': 'Read', 'tool_input': {}}, trae=False)
        self.assertEqual(self.read('claude-state.json')['pose'], 'reading')

    def test_sandbox_does_not_touch_data_dir(self):
        # TRAE 的沙箱只许写 /tmp：碰数据目录（事件记录和它的锁文件）整个钩子就被判出错
        self.add_character('doubao')
        before = sorted(p.relative_to(self.data) for p in self.data.rglob('*'))
        env = dict(os.environ, CROSSPET_DATA_DIR=str(self.data), CROSSPET_STATE_DIR=str(self.state),
                   HOME=str(self.home), USERPROFILE=str(self.home),
                   TRAE_PROJECT_DIR=str(self.home), TRAE_SANDBOX_SBOX_ID='x')
        p = subprocess.run([sys.executable, str(HOOK), 'trae'], input=json.dumps(self.ev('PreToolUse', tool_name='Read', tool_input={})).encode(),
                           capture_output=True, env=env)
        self.assertEqual(p.returncode, 0)
        self.assertEqual(self.read('doubao-state.json')['pose'], 'reading')
        self.assertEqual(sorted(p.relative_to(self.data) for p in self.data.rglob('*')), before)

if __name__ == '__main__':
    unittest.main()

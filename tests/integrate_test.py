import ast
import contextlib
import os
import importlib.util
import io
import json
import shlex
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock
from pathlib import Path

spec = importlib.util.spec_from_file_location('integrate', Path(__file__).resolve().parents[1] / 'tools/integrate.py')
integrate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(integrate)

class IntegrationTests(unittest.TestCase):
    # 插件版本检查（只读）：自带的 / 装到 Harness 那边的 / Harness 里正在跑的，设置页和桌宠据此提醒用户点「更新」
    def _plugin_dirs(self, tmp, bundled='1.3.5', installed='1.3.4', running='1.3.2'):
        b = Path(tmp) / 'bundled.js'; b.write_text(f'const PLUGIN_VERSION = "{bundled}";')
        d = Path(tmp) / 'plugin'
        if installed:
            (d / 'lib').mkdir(parents=True); (d / 'lib/index.js').write_text(f'const PLUGIN_VERSION = "{installed}";  // x')
        st = Path(tmp) / 'state'; st.mkdir()
        if running: (st / 'deepseek-plugin.json').write_text('{"plugin": "%s", "apiKey": "ok"}' % running)
        return b, d, st
    def test_plugin_status_reports_three_versions(self):
        with tempfile.TemporaryDirectory() as tmp:
            b, d, st = self._plugin_dirs(tmp)
            got = integrate.plugin_status(['deepseek'], bundled=b, plugin_dir=d, state_dir=st)
        self.assertEqual(got, [{'id': 'deepseek', 'label': 'DeepSeek Harness', 'bundled': '1.3.5', 'installed': '1.3.4', 'running': '1.3.2'}])
    def test_plugin_status_only_for_integrated(self):
        with tempfile.TemporaryDirectory() as tmp:
            b, d, st = self._plugin_dirs(tmp)
            self.assertEqual(integrate.plugin_status(['codex'], bundled=b, plugin_dir=d, state_dir=st), [])
    def test_plugin_status_missing_files_are_none(self):
        with tempfile.TemporaryDirectory() as tmp:
            b, d, st = self._plugin_dirs(tmp, installed=None, running=None)
            got = integrate.plugin_status(['deepseek'], bundled=b, plugin_dir=d, state_dir=st)
        self.assertEqual(got[0]['installed'], None); self.assertEqual(got[0]['running'], None); self.assertEqual(got[0]['bundled'], '1.3.5')
    def test_plugin_status_writes_nothing(self):
        with tempfile.TemporaryDirectory() as tmp:
            b, d, st = self._plugin_dirs(tmp)
            before = sorted((p, p.stat().st_mtime_ns) for p in Path(tmp).rglob('*'))
            integrate.plugin_status(['deepseek'], bundled=b, plugin_dir=d, state_dir=st)
            self.assertEqual(sorted((p, p.stat().st_mtime_ns) for p in Path(tmp).rglob('*')), before)
    def test_codex_programs_skips_desktop_gui_exe(self):
        # Codex 桌面版的图形界面程序旁边有 resources.pak 等文件：不能当命令行跑 --version（会弹窗口）
        with tempfile.TemporaryDirectory() as tmp:
            exe = Path(tmp) / 'codex'
            exe.write_text('#!/bin/sh\necho should-not-run\n'); exe.chmod(0o755)
            (Path(tmp) / 'resources.pak').write_text('')
            with mock.patch.dict(os.environ, {'CROSSPET_CODEX_BIN': str(exe)}):
                found = integrate.codex_programs()
        self.assertFalse(any(str(exe) in f for f in found), found)
    def test_codex_programs_lists_override_with_version(self):
        script = Path(__file__).resolve().parent / 'fake_codex.py'
        with tempfile.TemporaryDirectory() as tmp:
            fake = script
            if os.name == 'nt':
                # Windows 不能按 shebang 直接执行 .py：用临时 cmd 模拟安装的 Codex 命令。
                fake = Path(tmp) / 'fake_codex.cmd'
                fake.write_text(f'@echo off\n"{sys.executable}" "{script}" %*\n', encoding='utf-8')
            else:
                # Windows 工作树挂载进 WSL 后可能是 CRLF；显式用测试 Python，不依赖 .py 的 shebang。
                fake = Path(tmp) / 'fake_codex'
                fake.write_text('#!/bin/sh\nexec ' + shlex.join([sys.executable, str(script)]) + ' "$@"\n', encoding='utf-8')
                fake.chmod(0o755)
            with mock.patch.dict(os.environ, {'CROSSPET_CODEX_BIN': str(fake)}):
                found = integrate.codex_programs()
        self.assertTrue(found and found[0].startswith(str(fake)), found)
        self.assertIn('codex-cli 0.0.0-fake', found[0])
    def test_preserve_other_hook_in_same_group(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / 'settings.json'
            other = {'type': 'command', 'command': 'echo keep-me'}
            integrate.save_json(p, {'theme': 'dark', 'hooks': {'Stop': [{'matcher': '*', 'hooks': [other, {'command': 'python crosspet-hook.py'}]}]}})
            integrate.remove_hooks(p)
            self.assertEqual(integrate.load_json(p), {'theme': 'dark', 'hooks': {'Stop': [{'matcher': '*', 'hooks': [other]}]}})
    def test_repeated_install_is_idempotent(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / 'settings.json'
            template = integrate.REPO / 'integrations/codex/hooks.json'
            integrate.merge_hooks(p, template)
            first = integrate.load_json(p)
            integrate.merge_hooks(p, template)
            self.assertEqual(first, integrate.load_json(p))

    def test_codex_interrupt_timeout_within_codex_limit(self):
        # Codex 只给 Interrupt 钩子最多 3 秒，写 5 秒会在它的钩子页面报「加载问题」
        hooks = integrate.load_json(integrate.REPO / 'integrations/codex/hooks.json')['hooks']
        self.assertEqual([h['timeout'] for g in hooks['Interrupt'] for h in g['hooks']], [3])

    def test_diagnose_does_not_wait_for_slow_probes(self):
        # 查版本要开别的程序，慢的机器上会拖过反馈窗口的时限：到点写「没查完」，别的内容照样有
        with mock.patch.object(integrate, 'codex_programs', lambda: time.sleep(5)), \
             mock.patch.object(integrate, 'claude_cli_version', lambda: None), \
             mock.patch.object(integrate, 'PROBE_SECONDS', .2):
            t = time.monotonic()
            text = integrate.diagnose()
        self.assertLess(time.monotonic() - t, 3)
        self.assertIn('[Codex]', text)
        self.assertIn('没查完', text)
        self.assertIn('[Grok Build]', text)

    # ---- Qwen Code ----
    # 每条事件必须是同一个命令：Windows 上 load_template 靠「命令以 macOS 那串开头」来改写成随包 Python，
    # 写法稍有出入就改写不到，接上去等于没接
    def test_qwen_template_uses_one_command_everywhere(self):
        hooks = integrate.load_json(integrate.REPO / 'integrations/qwen/hooks.json')['hooks']
        entries = [c for gs in hooks.values() for g in gs for c in g['hooks']]
        self.assertTrue(entries)
        self.assertEqual({e['command'] for e in entries}, {'python3 "$HOME/Library/Application Support/CrossPet/crosspet-hook.py" qwen'})
        self.assertTrue(all(e['type'] == 'command' for e in entries))
        # Qwen 的 timeout 是「秒」（Gemini CLI 才是毫秒）：抄 Gemini 模板的 5000 会被当成毫秒兼容值
        self.assertEqual({e['timeout'] for e in entries}, {5})
    @unittest.skipUnless(os.name == 'nt', '只在 Windows 上改写路径')
    def test_qwen_template_rewritten_on_windows(self):
        hooks = integrate.load_template(integrate.REPO / 'integrations/qwen/hooks.json')['hooks']
        entries = [c for gs in hooks.values() for g in gs for c in g['hooks']]
        self.assertTrue(entries)
        for e in entries:
            self.assertTrue(e['command'].startswith(integrate.win_arg(Path(sys.executable)) + ' '))  # 换成本机 Python
            self.assertNotIn('$HOME', e['command'])          # 换成绝对路径
            self.assertIn('crosspet-hook.py', e['command'])
            self.assertTrue(e['command'].endswith(' qwen'))  # 角色参数不能被改写吃掉
        self.assertEqual(len({e['command'] for e in entries}), 1)
    def test_qwen_install_is_idempotent_and_reversible(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / 'settings.json'
            other = {'type': 'command', 'command': 'echo keep-me'}
            integrate.save_json(p, {'theme': 'dark', 'hooks': {'Stop': [{'hooks': [other]}]}})
            integrate.merge_hooks(p, integrate.REPO / 'integrations/qwen/hooks.json')
            first = integrate.load_json(p)
            integrate.merge_hooks(p, integrate.REPO / 'integrations/qwen/hooks.json')
            self.assertEqual(first, integrate.load_json(p))                  # 重复接入不叠加
            self.assertEqual(first['hooks']['Stop'][0]['hooks'], [other])     # 同一事件下别人的钩子不动
            self.assertTrue(integrate.has_hooks(p))
            integrate.remove_hooks(p)
            self.assertEqual(integrate.load_json(p), {'theme': 'dark', 'hooks': {'Stop': [{'hooks': [other]}]}})
    # MiniMax Code：用户级钩子 ~/.minimax/hooks.json，顶层 "enabled": true 才跑；撤销后 "hooks" 字段要留着（它要求一直有）
    def test_minimax_install_turns_switch_on_and_keeps_others(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp) / '.minimax'; (home / 'v2').mkdir(parents=True)
            cfg = home / 'hooks.json'
            other = {'type': 'command', 'command': 'echo mine'}
            cfg.write_text(json.dumps({'hooks': {'Stop': [{'hooks': [other]}]}}), encoding='utf-8')
            with mock.patch.object(integrate, 'MINIMAX_HOME', home), mock.patch.object(integrate, 'MINIMAX_HOOKS', cfg), \
                    contextlib.redirect_stdout(io.StringIO()):
                integrate.minimax(True)
                integrate.minimax(True)   # 再接一次不重复
                data = integrate.load_json(cfg)
                self.assertIs(data['enabled'], True)
                self.assertEqual(set(data['hooks']), set(integrate.load_json(integrate.REPO / 'integrations/minimax/hooks.json')['hooks']))
                self.assertEqual(sum(integrate.ours(g) for g in data['hooks']['Stop']), 1)
                self.assertIn({'hooks': [other]}, data['hooks']['Stop'])
                self.assertTrue(integrate.has_minimax())
                self.assertIn('minimax', integrate.installed())
                integrate.minimax(False)
                self.assertEqual(integrate.load_json(cfg)['hooks'], {'Stop': [{'hooks': [other]}]})
                self.assertFalse(integrate.has_minimax())
    def test_minimax_install_respects_switch_turned_off(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp) / '.minimax'; (home / 'v2').mkdir(parents=True)
            cfg = home / 'hooks.json'
            cfg.write_text(json.dumps({'enabled': False, 'hooks': {}}), encoding='utf-8')
            with mock.patch.object(integrate, 'MINIMAX_HOME', home), mock.patch.object(integrate, 'MINIMAX_HOOKS', cfg), \
                    contextlib.redirect_stdout(io.StringIO()) as out:
                integrate.minimax(True)
            self.assertIs(integrate.load_json(cfg)['enabled'], False)
            self.assertIn('总开关', out.getvalue())
            # 只有 CrossPet 自己的东西（或者目录都没有）：不算装过 MiniMax Code
            with mock.patch.object(integrate, 'MINIMAX_HOME', Path(tmp) / 'none'), \
                    mock.patch.object(integrate, 'MINIMAX_HOOKS', Path(tmp) / 'none' / 'hooks.json'), contextlib.redirect_stdout(io.StringIO()):
                integrate.minimax(True)
            self.assertFalse((Path(tmp) / 'none' / 'hooks.json').exists())
    def test_minimax_template_uses_its_events_and_hook_knows_them(self):
        events = {'SessionStart', 'SessionEnd', 'UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'PostToolUse',
                  'SubagentStart', 'SubagentStop', 'Stop', 'PreCompact', 'PostCompact'}   # MiniMax Code 3.1 的 PLUGIN_HOOK_EVENTS
        doc = integrate.load_json(integrate.REPO / 'integrations/minimax/hooks.json')
        self.assertIs(doc['enabled'], True)
        self.assertLessEqual(set(doc['hooks']), events)
        hook = (integrate.REPO / 'integrations/crosspet-hook.py').read_text(encoding='utf-8')
        for event in doc['hooks']:
            self.assertIn(f'"{event}"', hook, event)
        self.assertEqual(integrate.SEEN_KEY['minimax'], 'minimax')
    def test_qoder_registered_as_target(self):
        self.assertIn('qoder', integrate.TARGETS)
        self.assertEqual(integrate.SEEN_KEY['qoder'], 'qoder')
    def test_qoder_only_writes_where_installed(self):
        # ~/.qoder-cn 里只有别的工具放的 skills：没装国内版，不写；桌面版的 ~/.qoder 照写，原有设置保留
        with tempfile.TemporaryDirectory() as tmp:
            cn, intl = Path(tmp) / '.qoder-cn', Path(tmp) / '.qoder'
            (cn / 'skills').mkdir(parents=True)
            (intl / 'logs').mkdir(parents=True)
            (intl / 'settings.json').write_text('{"enabledPlugins": {"a": true}}', encoding='utf-8')
            with mock.patch.object(integrate, 'QODER_HOMES', (cn, intl)), mock.patch.dict(os.environ):
                os.environ.pop('QODERCN_CONFIG_DIR', None)
                integrate.qoder(True)
                self.assertFalse((cn / 'settings.json').exists())
                self.assertTrue(integrate.has_hooks(intl / 'settings.json'))
                integrate.qoder(False)
            self.assertEqual(integrate.load_json(intl / 'settings.json')['enabledPlugins'], {'a': True})
            self.assertFalse(integrate.has_hooks(intl / 'settings.json'))

    def test_qoder_template_covers_events_the_hook_understands(self):
        for event in integrate.load_json(integrate.REPO / 'integrations/qoder/hooks.json')['hooks']:
            self.assertIn(event, integrate.load_json(integrate.REPO / 'integrations/qwen/hooks.json')['hooks'])
    def test_qwen_registered_as_target(self):
        self.assertIn('qwen', integrate.TARGETS)
        self.assertEqual(integrate.SEEN_KEY['qwen'], 'qwen')
        self.assertEqual(integrate.QWEN_SETTINGS.name, 'settings.json')
        self.assertEqual(integrate.QWEN_SETTINGS.parent.name, '.qwen')
    def test_qwen_template_covers_events_the_hook_understands(self):
        # 模板里的事件名必须都是钩子脚本认得的，否则加了也只会走到兜底分支
        hook = (integrate.REPO / 'integrations/crosspet-hook.py').read_text(encoding='utf-8')
        for event in integrate.load_json(integrate.REPO / 'integrations/qwen/hooks.json')['hooks']:
            self.assertIn(f'"{event}"', hook, event)

    # ---- TRAE（字节）----
    # 全局钩子写在 ~/.trae-cn/hooks.json（国际版 ~/.trae），格式和 Claude Code 一样，外面要有 "version": 1
    def test_trae_template(self):
        data = integrate.load_json(integrate.REPO / 'integrations/trae/hooks.json')
        self.assertEqual(data['version'], 1)
        entries = [c for gs in data['hooks'].values() for g in gs for c in g['hooks']]
        self.assertEqual({e['command'] for e in entries}, {'python3 "$HOME/Library/Application Support/CrossPet/crosspet-hook.py" trae'})
        hook = (integrate.REPO / 'integrations/crosspet-hook.py').read_text(encoding='utf-8')
        for event in data['hooks']:
            self.assertIn(f'"{event}"', hook, event)
    def test_trae_install_and_uninstall(self):
        with tempfile.TemporaryDirectory() as tmp:
            cn, intl = Path(tmp) / '.trae-cn', Path(tmp) / '.trae'
            cn.mkdir(); intl.mkdir()
            (cn / 'argv.json').write_text('{}')
            (intl / 'skills').mkdir()   # 只有别的工具装的 skills、没打开过国际版：不往这里写
            with mock.patch.object(integrate, 'TRAE_HOMES', (cn, intl)), contextlib.redirect_stdout(io.StringIO()):
                integrate.trae(True)
                self.assertEqual(integrate.load_json(cn / 'hooks.json')['version'], 1)
                self.assertTrue(integrate.has_trae())
                self.assertFalse((intl / 'hooks.json').exists())
                integrate.trae(False)
                self.assertFalse((cn / 'hooks.json').exists())   # 只剩 CrossPet 写的空壳：删掉
                # 用户自己也有钩子：撤销时只拿掉 CrossPet 的
                other = {'type': 'command', 'command': 'echo keep-me'}
                integrate.save_json(cn / 'hooks.json', {'version': 1, 'hooks': {'Stop': [{'hooks': [other]}]}})
                integrate.trae(True)
                integrate.trae(True)
                self.assertEqual(len(integrate.load_json(cn / 'hooks.json')['hooks']['Stop']), 2)   # 重复接入不叠加
                integrate.trae(False)
                self.assertEqual(integrate.load_json(cn / 'hooks.json'), {'version': 1, 'hooks': {'Stop': [{'hooks': [other]}]}})
    def test_trae_registered_as_target(self):
        self.assertIn('trae', integrate.TARGETS)
        self.assertEqual(integrate.SEEN_KEY['trae'], 'trae')

    # Kimi Code：钩子写在 ~/.kimi-code/config.toml 的 [[hooks]] 表里，CrossPet 的条目整段夹在两行标记之间
    KIMI_TOML = 'default_model = "kimi-code/k3"\n\n[[hooks]]\nevent = "Notification"\ncommand = "terminal-notifier -message done"\n\n[thinking]\nenabled = true\n'
    def run_kimi(self, tmp, install, text=None):
        home = Path(tmp) / '.kimi-code'; home.mkdir(exist_ok=True)
        (home / 'device_id').write_text('x')   # Kimi Code 自己的文件：只有 config.toml 不算装过
        cfg = home / 'config.toml'
        if text is not None:
            cfg.write_text(text, encoding='utf-8')
        with mock.patch.object(integrate, 'KIMI_HOME', home), mock.patch.object(integrate, 'KIMI_CONFIG', cfg), \
             contextlib.redirect_stdout(io.StringIO()):
            integrate.kimi(install)
        return cfg.read_text(encoding='utf-8') if cfg.exists() else None
    def test_kimi_install_is_idempotent_and_reversible(self):
        import tomllib
        with tempfile.TemporaryDirectory() as tmp:
            first = self.run_kimi(tmp, True, self.KIMI_TOML)
            self.assertEqual(self.run_kimi(tmp, True), first)                      # 重复接入不叠加
            data = tomllib.loads(first)                                            # 还是合法的 TOML
            ours = [h for h in data['hooks'] if 'crosspet-hook.py' in h['command']]
            self.assertEqual({h['event'] for h in ours}, set(integrate.KIMI_EVENTS))
            for h in data['hooks']:
                self.assertLessEqual(set(h), {'event', 'matcher', 'command', 'timeout'})   # 多一个字段整个配置读不进去
            self.assertTrue(all(h['command'].endswith(' kimi') for h in ours))
            self.assertIn({'event': 'Notification', 'command': 'terminal-notifier -message done'}, data['hooks'])   # 别人的不动
            self.assertEqual(data['thinking'], {'enabled': True})
            self.assertEqual(self.run_kimi(tmp, False).strip(), self.KIMI_TOML.strip())   # 撤销后和原来一样
    def test_kimi_uninstall_removes_entries_without_markers(self):
        # 标记被人删了、只剩条目：按 [[hooks]] 表认出命令里有 crosspet-hook.py 的
        loose = self.KIMI_TOML + '\n[[hooks]]\nevent = "Stop"\ncommand = \'python3 "x/crosspet-hook.py" kimi\'\n'
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(self.run_kimi(tmp, False, loose).strip(), self.KIMI_TOML.strip())
    def test_kimi_uninstall_leaves_untouched_config_alone(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(self.run_kimi(tmp, False, self.KIMI_TOML), self.KIMI_TOML)
            self.assertEqual(list((Path(tmp) / '.kimi-code').glob('*.bak-crosspet-*')), [])   # 没改就不备份
    def test_kimi_skips_when_not_installed(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp) / '.kimi-code'
            with mock.patch.object(integrate, 'KIMI_HOME', home), mock.patch.object(integrate, 'KIMI_CONFIG', home / 'config.toml'), \
                 contextlib.redirect_stdout(io.StringIO()):
                integrate.kimi(True)
            self.assertFalse(home.exists())
    def test_kimi_registered_and_events_known_to_hook(self):
        self.assertIn('kimi', integrate.TARGETS)
        self.assertEqual(integrate.SEEN_KEY['kimi'], 'kimi')
        hook = (integrate.REPO / 'integrations/crosspet-hook.py').read_text(encoding='utf-8')
        for event in integrate.KIMI_EVENTS:
            self.assertIn(f'"{event}"', hook, event)
    def test_toml_str_quotes(self):
        import tomllib
        for value in ['python3 "$HOME/a b/crosspet-hook.py" kimi', "C:/it's/py.exe x kimi", 'C:\\x\\y "z"']:
            self.assertEqual(tomllib.loads('v = ' + integrate.toml_str(value))['v'], value)


class WindowsClaudeExecFormTests(unittest.TestCase):
    # #45：Windows 上 Claude Code 的钩子写成 exec 形式（command 是随包 Python、args 是参数），不经过命令行壳；
    # 在 macOS 上假装成 Windows 跑一遍 load_template（os 换成只把 name 改成 nt 的代理，SUPPORT 指到临时目录）
    class _Os:
        name = 'nt'
        def __getattr__(self, k): return getattr(os, k)
    def _template(self, tmp):
        with mock.patch.object(integrate, 'os', self._Os()), mock.patch.object(integrate, 'SUPPORT', Path(tmp)):
            return integrate.load_template(integrate.REPO / 'integrations/claude-code/hooks.json')
    def test_claude_hooks_are_exec_form(self):
        with tempfile.TemporaryDirectory() as tmp:
            hooks = [h for groups in self._template(tmp)['hooks'].values() for g in groups for h in g['hooks']]
            self.assertTrue(hooks)
            for h in hooks:
                self.assertEqual(h['command'], str(Path(sys.executable)))
                self.assertEqual(h['args'], ['-I', str(Path(tmp) / integrate.MARK), 'claude'])
                self.assertNotIn('onFailure', h)   # 不写：默认就不拦，旧版 Claude Code 也不认这个字段
                self.assertEqual(h['timeout'], 5)
    def test_exec_form_entries_are_ours_and_user_hooks_kept(self):
        with tempfile.TemporaryDirectory() as tmp:
            ours = self._template(tmp)['hooks']['PreToolUse'][0]
            mine = {'matcher': 'Bash', 'hooks': [{'type': 'command', 'command': 'node', 'args': ['check.js']}]}
            mixed = {'matcher': '*', 'hooks': [ours['hooks'][0], {'type': 'command', 'command': 'echo hi'}]}
            kept = integrate.without_ours([mine, ours, mixed])
            self.assertEqual(kept, [mine, {'matcher': '*', 'hooks': [{'type': 'command', 'command': 'echo hi'}]}])


class SeenTests(unittest.TestCase):
    # #44：增强版 mod 的心跳写成了带引号的字符串（"1793979559"），诊断读不出、一直「没有记录」；旧 mod 写的文件也要认
    def test_seen_reads_plain_and_quoted(self):
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(integrate, 'STATE_DIR', Path(tmp)):
            now = int(integrate.time.time()) if hasattr(integrate, 'time') else int(__import__('time').time())
            (Path(tmp) / 'seen-claude-mod').write_text(f'"{now}"')
            self.assertNotEqual(integrate.seen('claude-mod'), '没有记录')
            (Path(tmp) / 'seen-claude-mod').write_text(str(now))
            self.assertNotEqual(integrate.seen('claude-mod'), '没有记录')


class CursorIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='crosspet-cursor-integration-')
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.home = self.root / 'profile'
        self.target = self.home / '.cursor/hooks.json'
        self.target.parent.mkdir(parents=True)
        (self.target.parent / 'user-settings.json').write_text('{}', encoding='utf-8')
        self.support = self.root / 'data'
        patch = mock.patch.multiple(integrate, HOME=self.home, CURSOR_HOOKS=self.target, SUPPORT=self.support)
        patch.start()
        self.addCleanup(patch.stop)

    def run_merge(self):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            success = integrate.merge_cursor_hooks(self.target)
        return success, out.getvalue()

    def ours(self, data):
        return [entry for entries in data['hooks'].values() if isinstance(entries, list)
                for entry in entries if integrate.cursor_ours(entry)]

    def test_default_install_idempotent_and_uninstall_preserves_user_hooks(self):
        other = {'type': 'command', 'command': 'echo keep-user-hook'}
        original = {'version': 1, 'userOption': {'keep': True}, 'hooks': {'stop': [other], 'userEmptyEvent': []}}
        integrate.save_json(self.target, original)
        self.assertTrue(self.run_merge()[0])
        first = integrate.load_json(self.target)
        # 默认不带角色参数：认不出的模型由当前角色来演
        self.assertEqual({integrate.cursor_character(entry) for entry in self.ours(first)}, {''})
        self.assertEqual(len(self.ours(first)), 13)
        self.assertTrue(self.run_merge()[0])
        self.assertEqual(integrate.load_json(self.target), first)
        integrate.remove_cursor_hooks(self.target)
        self.assertEqual(integrate.load_json(self.target), original)

    def test_refresh_preserves_custom_role_and_cleans_retired_events(self):
        command = 'python3 "old/crosspet-cursor-bridge.py" grok'
        other = {'type': 'command', 'command': 'echo keep-user-hook'}
        integrate.save_json(self.target, {'version': 1, 'hooks': {
            'stop': [{'command': command}, other],
            'retired': [{'command': command}],
            'retiredMixed': [{'command': command}, other],
        }})
        with contextlib.redirect_stdout(io.StringIO()):
            integrate.cursor(True)
        first = integrate.load_json(self.target)
        self.assertNotIn('retired', first['hooks'])
        self.assertEqual(first['hooks']['retiredMixed'], [other])
        self.assertIn(other, first['hooks']['stop'])
        self.assertEqual({integrate.cursor_character(entry) for entry in self.ours(first)}, {'grok'})
        self.assertEqual(len(self.ours(first)), 13)
        self.assertTrue((self.support / integrate.CURSOR_MARK).exists())
        self.assertTrue(self.run_merge()[0])
        self.assertEqual(integrate.load_json(self.target), first)

    def test_conflicting_roles_leave_config_and_bridge_untouched(self):
        integrate.save_json(self.target, {'version': 1, 'hooks': {
            'stop': [{'command': 'python crosspet-cursor-bridge.py grok'}],
            'sessionStart': [{'command': 'python crosspet-cursor-bridge.py gpt'}],
        }})
        before = self.target.read_bytes()
        success, output = self.run_merge()
        self.assertFalse(success)
        self.assertIn('保留原配置', output)
        self.assertEqual(self.target.read_bytes(), before)
        self.assertFalse((self.support / integrate.CURSOR_MARK).exists())
        self.assertFalse(list(self.target.parent.glob('*.bak-crosspet-*')))

    def test_unrecognized_command_leaves_config_untouched(self):
        integrate.save_json(self.target, {'version': 1, 'hooks': {'stop': [
            {'command': 'python crosspet-cursor-bridge.py grok --custom-wrapper'}]}})
        before = self.target.read_bytes()
        success, output = self.run_merge()
        self.assertFalse(success)
        self.assertIn('无法识别', output)
        self.assertEqual(self.target.read_bytes(), before)

    def test_quoted_unicode_character_and_missing_argument(self):
        for role in ('"魅魔娘"', "'grok'", ''):
            with self.subTest(role=role):
                integrate.save_json(self.target, {'version': 1, 'hooks': {'stop': [
                    {'command': f'python "old/crosspet-cursor-bridge.py" {role}'}]}})
                self.assertTrue(self.run_merge()[0])
                expected = role.strip('"\'')
                self.assertEqual({integrate.cursor_character(entry) for entry in self.ours(integrate.load_json(self.target))}, {expected})

    def test_grouped_hook_format_is_diagnosed_without_partial_changes(self):
        integrate.save_json(self.target, {'version': 1, 'hooks': {
            'stop': [{'hooks': [{'command': 'echo keep-grouped'}]}]}})
        before = self.target.read_bytes()
        success, output = self.run_merge()
        self.assertFalse(success)
        self.assertIn('不是 Cursor', output)
        self.assertEqual(self.target.read_bytes(), before)
        self.assertFalse((self.support / integrate.CURSOR_MARK).exists())

    def test_cli_refresh_twice_uses_temp_profile_and_preserves_grok(self):
        other = {'command': 'echo keep-user-hook', 'type': 'command'}
        integrate.save_json(self.target, {'version': 1, 'userOption': True, 'hooks': {
            'stop': [{'command': 'python3 "old/crosspet-cursor-bridge.py" grok'}, other]}})
        env = dict(os.environ, HOME=str(self.home), USERPROFILE=str(self.home),
                   LOCALAPPDATA=str(self.home / 'AppData/Local'), APPDATA=str(self.home / 'AppData/Roaming'),
                   CROSSPET_DATA_DIR=str(self.support), CROSSPET_STATE_DIR=str(self.support / 'state'),
                   CODEX_HOME=str(self.home / '.codex'), CLAUDE_CONFIG_DIR=str(self.home / '.claude'),
                   DSH_PROFILE_DIR=str(self.home / 'dsh-profile'), DSH_HOME=str(self.home / 'dsh'),
                   WORKBUDDY_CONFIG_DIR=str(self.home / '.workbuddy'), HERMES_HOME=str(self.home / '.hermes'),
                   PYTHONIOENCODING='utf-8', PYTHONDONTWRITEBYTECODE='1')
        first = None
        for _ in range(2):
            result = subprocess.run([sys.executable, '-B', str(integrate.REPO / 'tools/integrate.py'), 'refresh'],
                                    env=env, capture_output=True, text=True, encoding='utf-8', timeout=30)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertEqual(result.stderr, '')
            self.assertIn('更新 cursor', result.stdout)
            after = integrate.load_json(self.target)
            self.assertEqual({integrate.cursor_character(entry) for entry in self.ours(after)}, {'grok'})
            self.assertEqual(len(self.ours(after)), 13)
            self.assertIn(other, after['hooks']['stop'])
            self.assertTrue(after['userOption'])
            if first is not None:
                self.assertEqual(after, first)
            first = after

# Harness 加的服务商写在文件末尾，也就是我们那段的两行注释中间
DSH_USER = """- insert:
    - id: hello
      name: '@deepseek-ai/hello'
"""
DSH_PROVIDER = """- insert:
    - id: provider-siliconflow
      name: '@deepseek-ai/dsh-provider-openai'
      config:
        baseURL: https://api.siliconflow.cn/v1
        apiKey: sk-xxx
"""
DSH_OURS_ONLY = "    - id: crosspet\n      name: '@local/dsh-plugin-crosspet'\n"


class OpenCodeIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='crosspet-opencode-integration-')
        self.addCleanup(self.tmp.cleanup)
        self.home = Path(self.tmp.name) / 'config'
        self.plugin = self.home / 'plugins/crosspet.js'
        patch = mock.patch.multiple(integrate, OPENCODE_HOME=self.home, OPENCODE_PLUGIN=self.plugin)
        patch.start()
        self.addCleanup(patch.stop)

    def run_target(self, install):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            integrate.opencode(install)
        return out.getvalue()

    def test_skips_when_opencode_has_not_run(self):
        self.assertIn('没找到 OpenCode', self.run_target(True))
        self.assertFalse(self.home.exists())
        self.assertFalse(integrate.has_opencode())

    def test_install_is_idempotent_and_uninstall_only_removes_ours(self):
        self.home.mkdir(parents=True)
        other = self.home / 'plugins/other.js'
        other.parent.mkdir()
        other.write_text('export default {}\n', encoding='utf-8')
        config = self.home / 'opencode.json'
        config.write_text('{"model":"keep/me"}\n', encoding='utf-8')
        self.run_target(True)
        self.assertTrue(integrate.has_opencode())
        self.assertEqual(self.plugin.read_bytes(), (integrate.REPO / 'integrations/opencode/crosspet.js').read_bytes())
        first = self.plugin.read_bytes()
        self.run_target(True)
        self.assertEqual(self.plugin.read_bytes(), first)
        self.assertEqual(other.read_text(encoding='utf-8'), 'export default {}\n')
        self.assertEqual(config.read_text(encoding='utf-8'), '{"model":"keep/me"}\n')
        self.assertIn('opencode', integrate.installed())
        self.run_target(False)
        self.assertFalse(self.plugin.exists())
        self.assertTrue(other.exists())
        self.assertTrue(config.exists())
        self.assertFalse(integrate.has_opencode())

    def test_uninstall_leaves_unrelated_same_name_plugin(self):
        self.plugin.parent.mkdir(parents=True)
        self.plugin.write_text('// user-owned plugin\n', encoding='utf-8')
        self.run_target(False)
        self.assertEqual(self.plugin.read_text(encoding='utf-8'), '// user-owned plugin\n')
        self.assertFalse(integrate.has_opencode())

    def test_registered_with_heartbeat_and_diagnostics(self):
        self.assertIn('opencode', integrate.TARGETS)
        self.assertEqual(integrate.SEEN_KEY['opencode'], 'opencode')
        self.home.mkdir(parents=True)
        self.run_target(True)
        with mock.patch.object(integrate, 'STATE_DIR', Path(self.tmp.name) / 'state'):
            text = integrate.diagnose()
        self.assertIn('[OpenCode]', text)
        self.assertIn('crosspet.js', text)


class GrokIntegrationTests(unittest.TestCase):
    """Grok Build：CrossPet 单独占 ~/.grok/hooks/crosspet.json，接入写它、撤销删它，用户自己的钩子文件不动"""
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='crosspet-grok-integration-')
        self.addCleanup(self.tmp.cleanup)
        self.grok_home = Path(self.tmp.name) / '.grok'
        patch = mock.patch.multiple(integrate, GROK_HOME=self.grok_home, GROK_HOOKS=self.grok_home / 'hooks/crosspet.json')
        patch.start()
        self.addCleanup(patch.stop)

    def run_target(self, install):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            integrate.grok(install)
        return out.getvalue()

    def test_skips_when_grok_build_is_not_installed(self):
        self.assertIn('没找到 Grok Build', self.run_target(True))
        self.assertFalse(self.grok_home.exists())
        self.assertFalse(integrate.has_grok())

    def test_install_idempotent_and_uninstall_keeps_user_hooks(self):
        (self.grok_home / 'hooks').mkdir(parents=True)
        (self.grok_home / 'config.toml').write_text('', encoding='utf-8')
        mine = self.grok_home / 'hooks/my-guard.json'
        mine.write_text('{"hooks": {"PreToolUse": []}}', encoding='utf-8')
        self.run_target(True)
        first = integrate.load_json(integrate.GROK_HOOKS)
        self.assertTrue(integrate.has_grok())
        self.assertIn('StopCancelled', first['hooks'])
        self.assertTrue(all(g['hooks'][0]['command'].endswith(' grok') for groups in first['hooks'].values() for g in groups))
        self.run_target(True)
        self.assertEqual(integrate.load_json(integrate.GROK_HOOKS), first)
        self.run_target(False)
        self.assertFalse(integrate.GROK_HOOKS.exists())
        self.assertFalse(integrate.has_grok())
        self.assertEqual(mine.read_text(encoding='utf-8'), '{"hooks": {"PreToolUse": []}}')


class DeepSeekPatchTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.profile = root / 'profile'
        self.profile.mkdir()
        self.patch = self.profile / 'cordis.patch.yml'
        integrate.save_json(self.profile / 'package.json', {'dependencies': {}})
        self.saved = {k: getattr(integrate, k) for k in ('DSH_PROFILE', 'DSH_PLUGIN_DIR', 'DSH_RESTORED')}
        integrate.DSH_PROFILE = self.profile
        integrate.DSH_PLUGIN_DIR = root / 'support/dsh-plugin-crosspet'
        integrate.DSH_RESTORED = root / 'support/dsh-patch-restored'

    def tearDown(self):
        for k, v in self.saved.items():
            setattr(integrate, k, v)
        self.tmp.cleanup()

    def run_dsh(self, install):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            integrate.deepseek(install)
        return out.getvalue()

    def test_fresh_profile_with_empty_array_stays_readable(self):
        # Harness 新建的 cordis.patch.yml 是几行注释加一个 []：直接在后面接条目，整个文件读不了，Harness 启动不了
        fresh = '# Your patch layer\n[]\n'
        broken = fresh + integrate.DSH_BLOCK   # 1.4.4 及以前写坏的，再点一次接入要能修好
        for before in (fresh, broken):
            self.patch.write_text(before, encoding='utf-8')
            self.run_dsh(True)
            text = self.patch.read_text(encoding='utf-8')
            self.assertNotIn('[]', text)
            self.assertEqual(text.count('- id: crosspet'), 1)
            self.run_dsh(False)
            self.assertEqual(self.patch.read_text(encoding='utf-8'), fresh)

    def test_empty_array_inside_user_config_is_kept(self):
        mine = "- id: x\n  config:\n    list:\n      []\n"
        self.patch.write_text(mine, encoding='utf-8')
        self.run_dsh(True)
        self.assertIn(mine, self.patch.read_text(encoding='utf-8'))

    def test_install_never_writes_an_invalid_plugin_version(self):
        # package.json 的版本号写错，Harness 装别的插件时会被拦住（1.3.8-beta.2 的 "1.3.8.1"）
        self.run_dsh(True)
        ver = integrate.load_json(integrate.DSH_PLUGIN_DIR / 'package.json')['version']
        self.assertRegex(ver, integrate.SEMVER)
        self.assertTrue(integrate.valid_version('1.3.9'))
        for bad in ('1.3.8.1', '1.3', 'v1.3.9', ''):
            self.assertFalse(integrate.valid_version(bad), bad)

    def test_strip_keeps_provider_between_markers(self):
        text = DSH_USER + integrate.DSH_BLOCK.replace(integrate.DSH_BLOCK_END, DSH_PROVIDER + integrate.DSH_BLOCK_END)
        self.assertEqual(integrate.dsh_strip(text), DSH_USER + DSH_PROVIDER)

    def test_strip_keeps_provider_hung_under_our_insert(self):
        text = DSH_USER + integrate.DSH_BLOCK.replace(DSH_OURS_ONLY, DSH_OURS_ONLY + DSH_PROVIDER.split('\n', 1)[1])
        self.assertEqual(integrate.dsh_strip(text), DSH_USER + DSH_PROVIDER)
        text = DSH_USER + integrate.DSH_BLOCK.replace(DSH_OURS_ONLY, DSH_PROVIDER.split('\n', 1)[1] + DSH_OURS_ONLY)
        self.assertEqual(integrate.dsh_strip(text), DSH_USER + DSH_PROVIDER)

    def test_refresh_keeps_user_config_on_our_item(self):
        # #55：用户在我们这一项下面加了 config（officialProviders 是个列表），点「更新插件」不能清掉
        config = "      config:\n        officialProviders:\n          - magpie\n        lowBalance: 5\n"
        self.patch.write_text(DSH_USER, encoding='utf-8')
        self.run_dsh(True)
        installed = self.patch.read_text(encoding='utf-8')
        self.patch.write_text(installed.replace(DSH_OURS_ONLY, DSH_OURS_ONLY + config) + DSH_PROVIDER, encoding='utf-8')
        out = self.run_dsh(True)
        text = self.patch.read_text(encoding='utf-8')
        self.assertIn(DSH_OURS_ONLY + config + integrate.DSH_BLOCK_END, text)
        self.assertEqual(text.count('- magpie'), 1)
        self.assertIn('provider-siliconflow', text)
        self.assertIn('保留了插件配置', out)
        self.run_dsh(True)   # 再更新一次也不重复、不丢
        self.assertEqual(self.patch.read_text(encoding='utf-8'), text)
        # 卸载时连同配置一起去掉，别人的不动
        self.run_dsh(False)
        text = self.patch.read_text(encoding='utf-8')
        self.assertNotIn('magpie', text)
        self.assertNotIn('crosspet', text)
        self.assertIn('provider-siliconflow', text)

    def test_refresh_keeps_config_with_blank_lines(self):
        # #55：手改 config 时中间空了行（也可能只有空格），空行后面的也是我们这一项的：不丢、不留残行，别人的不动
        config = "      config:\n        officialProviders: [ magpie ]\n\n   \n        lowBalance: 10\n"
        other = "    - id: someone-else\n      name: 'x'\n"
        self.patch.write_text(DSH_USER, encoding='utf-8')
        self.run_dsh(True)
        installed = self.patch.read_text(encoding='utf-8')
        self.patch.write_text(installed.replace(DSH_OURS_ONLY, DSH_OURS_ONLY + config + "\n" + other) + "\n" + DSH_PROVIDER, encoding='utf-8')
        self.run_dsh(True)
        text = self.patch.read_text(encoding='utf-8')
        self.assertIn(DSH_OURS_ONLY + config.replace("   \n ", "\n ") + integrate.DSH_BLOCK_END, text)
        self.assertEqual((text.count('lowBalance'), text.count('magpie'), text.count('someone-else')), (1, 1, 1))
        self.run_dsh(True)
        self.assertEqual(self.patch.read_text(encoding='utf-8'), text)
        self.run_dsh(False)
        text = self.patch.read_text(encoding='utf-8')
        self.assertNotIn('lowBalance', text)
        self.assertNotIn('crosspet', text)
        self.assertIn('someone-else', text)
        self.assertIn('provider-siliconflow', text)

    def test_strip_plain_block_restores_original(self):
        self.assertEqual(integrate.dsh_strip(DSH_USER + integrate.DSH_BLOCK), DSH_USER)
        self.assertEqual(integrate.dsh_strip(integrate.DSH_BLOCK), '')

    def test_refresh_and_uninstall_keep_provider(self):
        self.patch.write_text(DSH_USER, encoding='utf-8')
        self.run_dsh(True)
        installed = self.patch.read_text(encoding='utf-8')
        self.assertEqual(installed, DSH_USER + integrate.DSH_BLOCK)
        # 用户在 Harness 里加了服务商：落在我们两行注释中间
        self.patch.write_text(installed.replace(integrate.DSH_BLOCK_END, DSH_PROVIDER + integrate.DSH_BLOCK_END), encoding='utf-8')
        self.run_dsh(True)   # 更新时的刷新
        self.run_dsh(True)
        after = self.patch.read_text(encoding='utf-8')
        self.assertEqual(after, DSH_USER + DSH_PROVIDER + integrate.DSH_BLOCK)
        self.run_dsh(False)
        self.assertEqual(self.patch.read_text(encoding='utf-8'), DSH_USER + DSH_PROVIDER)

    def test_restore_provider_lost_by_old_version_once(self):
        # 1.3.0 刷新前留下的备份里，服务商夹在我们两行注释中间；刷新后文件里没了
        bak = self.profile / 'cordis.patch.yml.bak-crosspet-20261010-205029'
        bak.write_text(DSH_USER + integrate.DSH_BLOCK.replace(integrate.DSH_BLOCK_END, DSH_PROVIDER + integrate.DSH_BLOCK_END), encoding='utf-8')
        self.patch.write_text(DSH_USER + integrate.DSH_BLOCK, encoding='utf-8')
        out = self.run_dsh(True)
        self.assertIn('找回 1 条', out)
        self.assertEqual(self.patch.read_text(encoding='utf-8'), DSH_USER + DSH_PROVIDER + integrate.DSH_BLOCK)
        # 只找回一次：之后用户自己删掉的不再加回来
        self.patch.write_text(DSH_USER + integrate.DSH_BLOCK, encoding='utf-8')
        self.run_dsh(True)
        self.assertEqual(self.patch.read_text(encoding='utf-8'), DSH_USER + integrate.DSH_BLOCK)

    def test_restore_skips_provider_user_already_readded(self):
        bak = self.profile / 'cordis.patch.yml.bak-crosspet-20261010-205029'
        bak.write_text(DSH_USER + integrate.DSH_BLOCK.replace(integrate.DSH_BLOCK_END, DSH_PROVIDER + integrate.DSH_BLOCK_END), encoding='utf-8')
        readded = DSH_PROVIDER.replace('sk-xxx', 'sk-new')
        self.patch.write_text(DSH_USER + integrate.DSH_BLOCK + readded, encoding='utf-8')
        out = self.run_dsh(True)
        self.assertNotIn('找回', out)
        self.assertEqual(self.patch.read_text(encoding='utf-8'), DSH_USER + readded + integrate.DSH_BLOCK)


class WindowsSetupTests(unittest.TestCase):
    """1.4.4 Setup 实测发现：安装器的 RedirectionGuard 会传给接入工具；32 位 PowerShell 关不掉 64 位的桌宠"""

    def test_remove_link_never_looks_through_the_junction(self):
        with tempfile.TemporaryDirectory() as t:
            target, link = Path(t) / 'plugin', Path(t) / 'link'
            target.mkdir()
            (target / 'keep').write_text('x')
            link.symlink_to(target)
            blocked = OSError(448, 'untrusted mount point')
            with mock.patch.object(integrate.os, 'name', 'nt'), mock.patch.object(Path, 'is_dir', side_effect=blocked), \
                    mock.patch.object(Path, 'exists', side_effect=blocked), \
                    mock.patch.object(integrate.os, 'rmdir', side_effect=lambda p: p.unlink()) as rmdir:
                integrate.remove_link(link)
            rmdir.assert_called_once_with(link)
            self.assertFalse(link.is_symlink())
            self.assertTrue((target / 'keep').exists())

    def test_refresh_goes_on_after_one_ai_fails(self):
        tool = str(Path(integrate.__file__))
        with tempfile.TemporaryDirectory() as t:
            home = Path(t)
            for d in ('.gemini', '.qwen'):
                (home / d).mkdir()
                (home / d / 'installation_id').write_text('x')   # 只有设置文件的不算装过
            (home / '.gemini/settings.json').write_text('{}')
            (home / '.qwen/settings.json').write_text('{}')
            env = {'HOME': t, 'XDG_DATA_HOME': t, 'CROSSPET_DATA_DIR': str(home / 'data'), 'PATH': os.environ['PATH']}
            run = lambda *a: subprocess.run([sys.executable, tool, *a], env=env, capture_output=True, text=True)
            for ai in ('gemini', 'qwen'):
                self.assertEqual(run('install', ai).returncode, 0)
            got = json.loads(run('installed').stdout)
            self.assertEqual([x for x in got if x in ('gemini', 'qwen')], ['gemini', 'qwen'])
            # 让排在前面的 gemini 写不进去，后面的 qwen 照样要轮到
            code = ("import sys, runpy, pathlib; real = pathlib.Path.write_text\n"
                    "def w(self, *a, **k):\n"
                    "    if '.gemini' in str(self): raise OSError(448, 'blocked')\n"
                    "    return real(self, *a, **k)\n"
                    "pathlib.Path.write_text = w\n"
                    f"sys.argv = [{tool!r}, 'refresh']; runpy.run_path({tool!r}, run_name='__main__')")
            r = subprocess.run([sys.executable, '-c', code], env=env, capture_output=True, text=True)
            self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
            self.assertIn('更新 qwen', r.stdout)
            self.assertIn('gemini', r.stderr)
            self.assertNotIn('qwen', r.stderr)

    def test_setup_script_turns_off_guard_and_uses_64bit_powershell(self):
        iss = (Path(__file__).resolve().parents[1] / 'app/windows/setup.iss').read_text(encoding='utf-8-sig')
        self.assertIn('\nRedirectionGuard=no\n', iss)
        self.assertIn(r'{sysnative}\WindowsPowerShell', iss)
        self.assertNotIn(r'{sys}\WindowsPowerShell', iss)

    def test_uninstall_waits_for_the_pet_to_exit_before_giving_up(self):
        # 正在退出的进程会短暂读不到路径：要在循环里反复查，到时间才报失败
        ps = (Path(__file__).resolve().parents[1] / 'app/windows/uninstall.ps1').read_text(encoding='utf-8')
        loop = ps[ps.index('while ($true)'):ps.index("$run = 'HKCU:")]
        self.assertEqual(ps.count('Get-Process CrossPet'), loop.count('Get-Process CrossPet'))
        order = [loop.index(x) for x in ('Get-Process CrossPet', '!$_.HasExited', 'if ($left.Count -eq 0) { break }', '-ge $deadline', 'throw ', 'Stop-Process', 'Start-Sleep')]
        self.assertEqual(order, sorted(order))


class DeepSeekWebBundleTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.dsh_home = self.root / '.dsh'
        self.web = self.dsh_home / 'profiles' / 'web'
        self.desktop = self.dsh_home / 'profiles' / 'desktop'
        for name, p in (('web', self.web), ('desktop', self.desktop)):
            p.mkdir(parents=True)
            integrate.save_json(p / 'package.json', {
                'name': f'dsh-profile-{name}',
                'private': True,
                'dependencies': {'dsh-whale-widget': '1.0.0'},
                'dsh': {'profile': {'bundles': ['@deepseek-ai/dsh-base', 'dsh-whale-widget'], 'patchReload': 'live'}},
            })
            (p / 'cordis.patch.yml').write_text(DSH_USER, encoding='utf-8')
        self.plugin_dir = self.root / 'support' / 'dsh-plugin-crosspet'
        self.patches = [
            mock.patch.object(integrate, 'DSH_PLUGIN_DIR', self.plugin_dir),
            mock.patch.object(integrate, 'DSH_RESTORED', self.root / 'support' / 'dsh-patch-restored'),
            mock.patch.object(integrate, 'DSH_PROFILE', integrate._INITIAL_DSH_PROFILE),
            mock.patch.dict(integrate.os.environ, {'DSH_HOME': str(self.dsh_home)}, clear=False),
        ]
        for pt in self.patches:
            pt.start()
        for k in ('DSH_PROFILE', 'DSH_PROFILE_DIR'):
            integrate.os.environ.pop(k, None)

    def tearDown(self):
        for pt in reversed(self.patches):
            pt.stop()
        # Windows 清理前先拆掉 junction，避免 shutil.rmtree 跨目录
        for p in (self.web, self.desktop):
            integrate.remove_link(p / 'node_modules/@local/dsh-plugin-crosspet')
        self.tmp.cleanup()

    def run_dsh(self, install):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            integrate.deepseek(install)
        return out.getvalue()

    def test_install_both_desktop_and_web_as_bundles_and_migrates_old_patch(self):
        # 模拟 web 之前用旧版 patch 接入过：升级后应切到 bundle 并清掉旧 cordis.patch.yml 条目防止双实例
        (self.web / 'cordis.patch.yml').write_text(DSH_USER + integrate.DSH_BLOCK, encoding='utf-8')
        out = self.run_dsh(True)
        self.assertIn('Web 版', out)
        self.assertIn('桌面版', out)
        self.assertIn('deepseek', integrate.installed())
        for p in (self.desktop, self.web):
            pkg = integrate.load_json(p / 'package.json')
            bundles = pkg['dsh']['profile']['bundles']
            self.assertEqual(bundles.count(integrate.DSH_PLUGIN_NAME), 1)
            self.assertIn('dsh-whale-widget', bundles)
            self.assertEqual((p / 'cordis.patch.yml').read_text(encoding='utf-8'), DSH_USER)
            self.assertEqual(integrate.dsh_profile_mode(p), 'bundle')
            self.assertTrue((p / 'node_modules/@local/dsh-plugin-crosspet').exists())
        # 幂等：再装一次不会重复追加 bundle
        self.run_dsh(True)
        self.assertEqual(integrate.load_json(self.web / 'package.json')['dsh']['profile']['bundles'].count(integrate.DSH_PLUGIN_NAME), 1)

    def test_uninstall_single_profile_keeps_shared_plugin_dir_for_other(self):
        self.run_dsh(True)
        with mock.patch.dict(integrate.os.environ, {'DSH_PROFILE': 'web'}, clear=False):
            self.run_dsh(False)
        self.assertFalse(integrate.dsh_is_installed(self.web))
        self.assertTrue(integrate.dsh_is_installed(self.desktop))
        self.assertTrue(self.plugin_dir.exists())
        # 再卸载全部后，共享插件目录被清除
        self.run_dsh(False)
        self.assertFalse(integrate.has_deepseek())
        self.assertFalse(self.plugin_dir.exists())

    def test_bundle_migration_never_writes_empty_or_comment_only_patch_yml(self):
        (self.web / 'cordis.patch.yml').write_text(integrate.DSH_BLOCK, encoding='utf-8')
        (self.desktop / 'cordis.patch.yml').write_text('# header only\n' + integrate.DSH_BLOCK, encoding='utf-8')
        self.run_dsh(True)
        self.assertEqual((self.web / 'cordis.patch.yml').read_text(encoding='utf-8'), '[]\n')
        self.assertEqual((self.desktop / 'cordis.patch.yml').read_text(encoding='utf-8'), '# header only\n[]\n')

    def test_dsh_restore_recovers_backups_for_all_profiles_before_marking_done(self):
        web_prov = DSH_PROVIDER.replace('openai', 'web-only')
        for p, prov in ((self.desktop, DSH_PROVIDER), (self.web, web_prov)):
            bak = p / 'cordis.patch.yml.bak-crosspet-20261010-205029'
            bak.write_text(DSH_USER + integrate.DSH_BLOCK.replace(integrate.DSH_BLOCK_END, prov + integrate.DSH_BLOCK_END), encoding='utf-8')
            (p / 'cordis.patch.yml').write_text(DSH_USER + integrate.DSH_BLOCK, encoding='utf-8')
        self.run_dsh(True)
        self.assertIn('dsh-provider-openai', (self.desktop / 'cordis.patch.yml').read_text(encoding='utf-8'))
        self.assertIn('dsh-provider-web-only', (self.web / 'cordis.patch.yml').read_text(encoding='utf-8'))
        self.assertTrue(integrate.DSH_RESTORED.exists())

    def test_bundle_migration_preserves_user_config_as_top_level_override(self):
        cfg = "      config:\n        officialProviders:\n          - magpie\n"
        old = "[]\n" + integrate.DSH_BLOCK.replace(integrate.DSH_BLOCK_END, cfg + integrate.DSH_BLOCK_END)
        (self.web / 'cordis.patch.yml').write_text(old, encoding='utf-8')
        out = self.run_dsh(True)
        self.assertIn('保留了插件配置', out)
        after = (self.web / 'cordis.patch.yml').read_text(encoding='utf-8')
        self.assertIn('- id: crosspet\n  config:\n    officialProviders:\n      - magpie\n', after)
        self.assertNotIn('[]', after)
        self.assertNotIn(integrate.DSH_PLUGIN_NAME, after)


class AntigravityCliIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.home = Path(self.tmp.name)
        self.gemini_dir = self.home / '.gemini'
        self.hooks = self.gemini_dir / 'config' / 'hooks.json'
        self.patches = [
            mock.patch.object(integrate, 'HOME', self.home),
            mock.patch.object(integrate, 'ANTIGRAVITY_HOOKS', self.hooks),
            mock.patch.object(integrate, 'DSH_PROFILE', self.home / '.dsh' / 'profiles' / 'desktop'),
        ]
        for p in self.patches:
            p.start()

    def tearDown(self):
        for p in reversed(self.patches):
            p.stop()
        self.tmp.cleanup()

    def test_install_succeeds_with_only_antigravity_cli_dir(self):
        cli_dir = self.gemini_dir / 'antigravity-cli'
        cli_dir.mkdir(parents=True)
        with contextlib.redirect_stdout(io.StringIO()):
            integrate.antigravity(True)
        self.assertTrue(integrate.has_antigravity())
        self.assertIn('antigravity', integrate.installed())
        with contextlib.redirect_stdout(io.StringIO()):
            integrate.antigravity(False)
        self.assertFalse(integrate.has_antigravity())
        self.assertNotIn('antigravity', integrate.installed())

    def test_skips_when_neither_desktop_nor_cli_dir_exists(self):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            integrate.antigravity(True)
        self.assertIn('antigravity-cli', out.getvalue())
        self.assertFalse(integrate.has_antigravity())

    def t3_instance(self, name, root=None):
        d = (root or self.home / '.t3') / 'userdata/providers/antigravity' / name
        d.mkdir(parents=True)
        return d / 'config/hooks.json'

    def run_quiet(self, install):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            integrate.antigravity(install)
        return out.getvalue()

    def test_t3_code_instances_get_hooks_too(self):
        """T3 Code 给每个 Antigravity 实例单独的配置目录，不读 ~/.gemini（#88）"""
        (self.gemini_dir / 'antigravity').mkdir(parents=True)
        a, b = self.t3_instance('aaa'), self.t3_instance('bbb')
        a.parent.mkdir()
        a.write_text(json.dumps({'mine': {'Stop': []}}), encoding='utf-8')
        with mock.patch.dict(os.environ, {'T3CODE_HOME': ''}):
            self.run_quiet(True)
            ours = json.loads(self.hooks.read_text(encoding='utf-8'))['crosspet']
            for f in (a, b):
                self.assertEqual(json.loads(f.read_text(encoding='utf-8'))['crosspet'], ours)
            self.run_quiet(False)
            self.assertEqual(json.loads(a.read_text(encoding='utf-8')), {'mine': {'Stop': []}})
            self.assertFalse(integrate.has_antigravity())

    def test_t3_code_only_with_custom_home(self):
        """只装了 T3 Code、数据目录挪过：照样能接，不凭空建 ~/.gemini"""
        root = self.home / 'elsewhere'
        f = self.t3_instance('ccc', root)
        with mock.patch.dict(os.environ, {'T3CODE_HOME': str(root)}):
            self.run_quiet(True)
            self.assertIn('crosspet', json.loads(f.read_text(encoding='utf-8')))
            self.assertIn('antigravity', integrate.installed())
            self.assertFalse(self.gemini_dir.exists())

    def test_broken_t3_code_config_does_not_stop_the_rest(self):
        (self.gemini_dir / 'antigravity').mkdir(parents=True)
        bad, good = self.t3_instance('aaa'), self.t3_instance('bbb')
        bad.parent.mkdir()
        bad.write_text('{ 写坏了', encoding='utf-8')
        with mock.patch.dict(os.environ, {'T3CODE_HOME': ''}):
            out = self.run_quiet(True)
            self.assertIn('没接上', out)
            self.assertEqual(bad.read_text(encoding='utf-8'), '{ 写坏了')
            self.assertIn('crosspet', json.loads(good.read_text(encoding='utf-8')))
            self.assertTrue(integrate.has_antigravity())

    def test_agy_cli_path_finds_windows_localappdata_agy_bin(self):
        exe = self.home / 'agy' / 'bin' / 'agy.exe'
        exe.parent.mkdir(parents=True)
        exe.write_bytes(b'')
        with mock.patch.object(integrate.shutil, 'which', return_value=None), \
                mock.patch.dict(integrate.os.environ, {'LOCALAPPDATA': str(self.home)}, clear=False):
            self.assertEqual(integrate.agy_cli_path(is_win=True), str(exe))


class Python39CompatibilityTests(unittest.TestCase):
    BUNDLED_SCRIPTS = (
        'tools/integrate.py',
        'integrations/crosspet-hook.py',
        'integrations/cursor/crosspet-cursor-bridge.py',
        'integrations/hermes/crosspet/__init__.py',
    )

    @staticmethod
    def _has_bitor(node):
        return any(isinstance(sub, ast.BinOp) and isinstance(sub.op, ast.BitOr) for sub in ast.walk(node))

    def test_bundled_python_scripts_are_py39_safe(self):
        repo_root = Path(__file__).resolve().parents[1]
        for rel in self.BUNDLED_SCRIPTS:
            src = (repo_root / rel).read_text(encoding='utf-8')
            tree = ast.parse(src, filename=rel)
            has_future = any(
                isinstance(n, ast.ImportFrom)
                and n.module == '__future__'
                and any(alias.name == 'annotations' for alias in n.names)
                for n in tree.body
            )
            for node in ast.walk(tree):
                if not has_future:
                    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                        args = node.args.posonlyargs + node.args.args + node.args.kwonlyargs
                        annots = [a.annotation for a in args if a.annotation]
                        if node.args.vararg and node.args.vararg.annotation:
                            annots.append(node.args.vararg.annotation)
                        if node.args.kwarg and node.args.kwarg.annotation:
                            annots.append(node.args.kwarg.annotation)
                        if node.returns:
                            annots.append(node.returns)
                        for ann in annots:
                            self.assertFalse(
                                self._has_bitor(ann),
                                f'{rel}:{node.lineno} uses PEP 604 union annotation without from __future__ import annotations',
                            )
                    elif isinstance(node, ast.AnnAssign) and node.annotation:
                        self.assertFalse(
                            self._has_bitor(node.annotation),
                            f'{rel}:{node.lineno} uses PEP 604 union annotation without from __future__ import annotations',
                        )
                if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in ('isinstance', 'issubclass'):
                    if len(node.args) >= 2:
                        self.assertFalse(
                            self._has_bitor(node.args[1]),
                            f'{rel}:{node.lineno} uses runtime A | B in {node.func.id}()',
                        )

    def test_macos_system_python_runs_integrate_installed(self):
        sys_py = Path('/usr/bin/python3')
        if sys.platform != 'darwin' or not sys_py.exists():
            self.skipTest('macOS /usr/bin/python3 not available')
        repo_root = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as tmp:
            proc = subprocess.run(
                [str(sys_py), '-B', str(repo_root / 'tools/integrate.py'), 'installed'],
                env={
                    'HOME': tmp,
                    'CROSSPET_DATA_DIR': tmp,
                    'PATH': '/usr/bin:/bin',
                    'PYTHONDONTWRITEBYTECODE': '1',
                },
                capture_output=True,
                text=True,
                timeout=30,
            )
        self.assertEqual(proc.returncode, 0, f'stderr:\n{proc.stderr}\nstdout:\n{proc.stdout}')
        lines = [line for line in proc.stdout.splitlines() if line.strip()]
        self.assertTrue(lines, 'expected JSON list on stdout')
        self.assertIsInstance(json.loads(lines[-1]), list)


if __name__ == '__main__':
    unittest.main()

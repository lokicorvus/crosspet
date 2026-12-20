"""用独立数据目录跑真实钩子，不启动桌宠。"""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

HOOK = Path(__file__).resolve().parents[1] / 'integrations/crosspet-hook.py'


class HermesTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.state = self.root / 'state'
        (self.root / 'ai-autostart-off').touch()
        self.pref = self.root / 'hermes-fallback.json'
        for name, info in [('gpt', {}), ('my-pet', {}), ('skin', {'skinOf': 'gpt'}), ('egg', {'egg': True})]:
            d = self.root / 'characters' / name
            d.mkdir(parents=True)
            (d / 'character.json').write_text(json.dumps(info))
            (d / 'idle.webp').touch()

    def fire(self, model, host='hermes', sid='s1'):
        env = dict(os.environ, CROSSPET_STATE_DIR=str(self.state), CROSSPET_DATA_DIR=str(self.root))
        payload = dict(hook_event_name='PreToolUse', tool_name='Read', session_id=sid, model=model)
        subprocess.run([sys.executable, str(HOOK), host], input=json.dumps(payload), text=True,
                       env=env, check=True, timeout=10)
        return self.read_host(host) if model else None

    def read_host(self, host):
        return json.loads((self.state / (host + '-host.json')).read_text())['character']

    def choose(self, value):
        self.pref.write_text(json.dumps({'character': value}))

    def test_only_unknown_hermes_model_uses_preference(self):
        self.assertIsNone(self.fire('unknown'))
        self.choose('my-pet')
        self.assertEqual(self.fire('unknown'), 'my-pet')
        self.assertTrue((self.state / 'my-pet@hermes-state.json').exists())
        self.assertEqual(self.fire('gpt-5'), 'gpt')
        self.fire('')
        self.assertIn('s1', json.loads((self.state / 'gpt-sessions.json').read_text()))
        self.assertIsNone(self.fire('unknown', 'workbuddy'))
        self.choose('')
        self.assertIsNone(self.fire('unknown'))

    def test_missing_model_or_invalid_selection(self):
        self.choose('my-pet')
        self.fire('')
        self.assertTrue((self.state / 'my-pet-state.json').exists())
        for bad in ('../my-pet', 'skin', 'egg', 'removed', 12):
            self.choose(bad)
            self.assertIsNone(self.fire('unknown'))
        self.pref.write_text('not json')
        self.assertIsNone(self.fire('unknown'))

    def test_custom_character_named_like_host_does_not_replace_model_table(self):
        (self.root / 'characters' / 'my-pet').rename(self.root / 'characters' / 'zcode')
        self.choose('zcode')
        self.assertEqual(self.fire('gpt-5', 'zcode', 'z'), 'gpt')
        self.assertEqual(self.fire('unknown'), 'zcode')
        self.fire('', 'zcode', 'z')
        self.assertEqual(self.read_host('zcode'), 'gpt')
        self.assertIn('s1', json.loads((self.state / 'zcode-sessions.json').read_text()))

    def test_known_model_without_installed_art_keeps_existing_behavior(self):
        self.choose('my-pet')
        self.assertIsNone(self.fire('claude-opus'))


if __name__ == '__main__':
    unittest.main()

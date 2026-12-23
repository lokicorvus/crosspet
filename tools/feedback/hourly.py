"""把当前版本复制到私有目录，定时任务不执行将来切换分支或拉取的新代码。"""
import os
from pathlib import Path
import plistlib
import re
import subprocess
import tempfile
import zipfile

import feishu

LABEL = 'io.github.crosspet.feedback-sync'
DOMAIN = f'gui/{os.getuid()}'
PLIST = Path.home() / 'Library/LaunchAgents' / (LABEL + '.plist')
ARCHIVE = feishu.HOME / 'reader.pyz'


def spec():
    return dict(Label=LABEL, StartInterval=3600, RunAtLoad=True, ProcessType='Background',
                ProgramArguments=['/usr/bin/python3', '-I', str(ARCHIVE), 'sync'])


def package(target):
    with zipfile.ZipFile(target, 'w') as z:
        for name in ('__main__.py', 'feishu.py', 'inbox.py', 'hourly.py'):
            z.write(Path(__file__).with_name(name), name)


def launch(*args):
    return subprocess.run(['/bin/launchctl', *args], capture_output=True, text=True)


def manage(action):
    target = DOMAIN + '/' + LABEL
    state = launch('print', target)
    if action == 'status':
        fields = re.findall(r'^\s*(state|runs|last exit code) = (.+)$', state.stdout, re.M)
        return {'已配置': PLIST.exists(), '已加载': state.returncode == 0, **dict(fields)}
    if PLIST.exists():
        if PLIST.is_symlink() or plistlib.loads(PLIST.read_bytes()) != spec():
            raise feishu.Problem('同名启动项内容不符，已保留原状。')
    elif not state.returncode:
        raise feishu.Problem('检测到同名未知任务，未修改。')
    if action == 'on':
        feishu.config()
        with tempfile.NamedTemporaryFile(dir=feishu.HOME) as tmp:
            package(tmp.name)
            check = subprocess.run(['/usr/bin/python3', '-I', tmp.name, 'status'], capture_output=True)
            if check.returncode:
                raise feishu.Problem('请先成功执行一次 sync。')
            # NamedTemporaryFile 负责删除临时文件，另存副本再原子替换。
            path = ARCHIVE.with_suffix('.tmp')
            path.write_bytes(Path(tmp.name).read_bytes())
            os.replace(path, ARCHIVE)
        PLIST.parent.mkdir(parents=True, exist_ok=True)
        if not PLIST.exists():
            with PLIST.open('xb') as f:
                plistlib.dump(spec(), f)
        if state.returncode and launch('bootstrap', DOMAIN, str(PLIST)).returncode:
            raise feishu.Problem('启动每小时同步失败，请检查本机后台项目设置。')
    elif action == 'off':
        if not state.returncode and launch('bootout', target).returncode:
            raise feishu.Problem('暂停同步失败，已保留启动项。')
        PLIST.unlink(missing_ok=True)
    return manage('status')

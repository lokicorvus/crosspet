#!/usr/bin/env python3
"""把 three.js 的 ES 模块版改成普通脚本，放进 app/web/vendor/three/。

为什么：macOS 的 WKWebView 用 file:// 打开卡册页，不放行 ES 模块（type="module" 载不进来）。
改出来的 three.js 把所有东西挂在 window.THREE 上；RoomEnvironment.js 挂成 THREE.RoomEnvironment。

用法：python3 tools/three-classic.py <three.module.min.js> <RoomEnvironment.js>
  两个文件取自 npm 包 three（版本见 app/web/vendor/three/three.js 第一行），换版本时重跑一次。
"""
import re
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / 'app' / 'web' / 'vendor' / 'three'


def core(src: str) -> str:
    """three.module.min.js：没有 import，只在最后有一句 export{a as B,…}"""
    if re.search(r'(^|[;}])import\s*[{*\w]', src):
        raise SystemExit('three.module.min.js 里有 import：这个版本拆成了多个文件，脚本要跟着改')
    m = list(re.finditer(r'export\s*\{([^}]*)\}\s*;?\s*$', src))
    if len(m) != 1:
        raise SystemExit('没找到结尾那句 export{…}')
    pairs = []
    for part in m[0].group(1).split(','):
        a, _, b = part.strip().partition(' as ')
        pairs.append(f'{(b or a).strip()}:{a.strip()}')
    head, body = src[:m[0].start()], '{' + ','.join(pairs) + '}'
    lic = re.match(r'\s*/\*\*?[\s\S]*?\*/', head)   # 许可证注释留在文件最前面
    keep = lic.group(0).strip() + '\n' if lic else ''
    return keep + '(function(){\n' + head[len(lic.group(0)) if lic else 0:] + '\nwindow.THREE=' + body + '\n})();\n'


def room(src: str) -> str:
    """RoomEnvironment.js：开头 import {…} from 'three'，结尾 export { RoomEnvironment }"""
    m = re.search(r'import\s*\{([^}]*)\}\s*from\s*[\'"][^\'"]+[\'"]\s*;?', src)
    if not m:
        raise SystemExit('RoomEnvironment.js 开头没有 import {…}')
    names = ', '.join(n.strip() for n in m.group(1).split(',') if n.strip())
    body = src[:m.start()] + f'const {{ {names} }} = window.THREE;' + src[m.end():]
    body, n = re.subn(r'export\s*\{\s*RoomEnvironment\s*\}\s*;?', 'window.THREE.RoomEnvironment = RoomEnvironment;', body)
    if n != 1:
        raise SystemExit('RoomEnvironment.js 结尾没有 export { RoomEnvironment }')
    return '(function () {\n' + body + '\n})();\n'


def main():
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    a, b = (Path(p).read_text(encoding='utf-8') for p in sys.argv[1:])
    (OUT / 'three.js').write_text(core(a), encoding='utf-8')
    (OUT / 'RoomEnvironment.js').write_text(room(b), encoding='utf-8')
    print('写好了：', OUT / 'three.js', OUT / 'RoomEnvironment.js')


if __name__ == '__main__':
    main()

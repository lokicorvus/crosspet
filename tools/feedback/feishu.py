"""专用应用只能向飞书换令牌、查群和读消息。"""
import ctypes as c
import json
import os
from pathlib import Path
import re
import secrets
import time
import urllib.error
import urllib.parse
import urllib.request

HOME = Path.home() / 'Library/Application Support/CrossPet Feedback'
SERVICE = b'CrossPet Feedback - Feishu'
HOST = 'https://open.feishu.cn/open-apis/'


class Problem(Exception):
    """只用于能直接给人看的错误，不能带响应、令牌或反馈原文。"""


def keychain(app, secret=None):
    # 直接调用 macOS 钥匙串，避免将密钥放进命令行、环境变量和磁盘配置。
    security = c.CDLL('/System/Library/Frameworks/Security.framework/Security')
    account = app.encode()
    key = (None, len(SERVICE), SERVICE, len(account), account)
    length, data, item = c.c_uint32(), c.c_void_p(), c.c_void_p()
    status = security.SecKeychainFindGenericPassword(
        *key, c.byref(length), c.byref(data), c.byref(item))
    try:
        if secret is not None:
            raw = secret.encode()
            if status == -25300:  # errSecItemNotFound
                status = security.SecKeychainAddGenericPassword(*key, len(raw), raw, None)
            elif not status and c.string_at(data, length.value) != raw:
                status = security.SecKeychainItemModifyAttributesAndData(item, None, len(raw), raw)
        if status:
            raise Problem(f'无法访问反馈专用钥匙串项目（{status}），请检查钥匙串或重新配置。')
        if secret is None:
            return c.string_at(data, length.value).decode()
    finally:
        if data.value:
            security.SecKeychainItemFreeContent(None, data)
        if item.value:
            c.CDLL('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation').CFRelease(item)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def request(path, *, token=None, body=None, **params):
    url = HOST + path
    if params:
        url += '?' + urllib.parse.urlencode(params)
    headers = {'Content-Type': 'application/json; charset=utf-8'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    req = urllib.request.Request(url, data=json.dumps(body).encode() if body else None, headers=headers)
    try:
        with urllib.request.build_opener(NoRedirect).open(req, timeout=25) as response:
            reply = json.load(response)
    except urllib.error.HTTPError as exc:
        try:
            reply = json.loads(exc.read())
        except (ValueError, OSError):
            reply = {}
        if not isinstance(reply, dict) or not reply.get('code'):
            raise Problem(f'飞书请求失败（HTTP {exc.code}）') from None
    except (ValueError, OSError):
        raise Problem('无法连接飞书或响应格式异常，请检查网络后重试。') from None
    if not isinstance(reply, dict) or reply.get('code') != 0:
        code = reply.get('code') if isinstance(reply, dict) else None
        hint = {99991672: '请检查三项权限和发布状态', 99991403: '本月调用额度已用尽',
                230002: '请检查机器人是否仍在反馈群中', 10003: '请核对应用凭据'}
        raise Problem('飞书返回错误 %s，%s。' % (code if type(code) is int else '?',
                                           hint.get(code, '请检查应用配置和群权限') if type(code) is int else '响应异常'))
    return reply


def authenticate(app, secret):
    if not re.fullmatch(r'cli_[0-9A-Za-z]{8,64}', app) or not 16 <= len(secret) <= 160:
        raise Problem('请检查反馈应用的 App ID 和 App Secret。')
    token = request('auth/v3/tenant_access_token/internal',
                    body={'app_id': app, 'app_secret': secret}).get('tenant_access_token')
    if not isinstance(token, str) or not token:
        raise Problem('未获得飞书应用令牌。')
    return token


def pages(path, token, **params):
    used = set()
    while True:
        data = request(path, token=token, **params).get('data')
        if not isinstance(data, dict) or not isinstance(data.get('items', []), list) or type(data.get('has_more')) is not bool:
            raise Problem('飞书分页响应异常，同步进度未更新。')
        yield data.get('items', [])
        if not data['has_more']:
            return
        cursor = data.get('page_token')
        if not isinstance(cursor, str) or not cursor or cursor in used or len(used) >= 199:
            raise Problem('分页中断或消息过多，请检查后重试。')
        used.add(cursor)
        params['page_token'] = cursor


def messages(token, chat, start, end, size=50):
    return pages('im/v1/messages', token, container_id_type='chat', container_id=chat,
                 start_time=start, end_time=end, sort_type='ByCreateTimeDesc',
                 card_msg_content_type='user_card_content', page_size=size)


def config():
    path = HOME / 'source.json'
    if not path.exists():
        raise Problem('尚未连接反馈群，请先运行 setup。')
    return json.loads(path.read_text())


def configure(app, group, secret):
    token = authenticate(app, secret)
    chats = [row for page in pages('im/v1/chats', token, page_size=50) for row in page]
    if len(chats) != 1:
        raise Problem(f'飞书为这个机器人返回了 {len(chats)} 个群，需要它仅加入反馈群。')
    name = (chats[0].get('name') or '').strip()
    if name != group:
        raise Problem(f'唯一可见群的名称为「{name[:60]}」，与指定群不符。')
    chat = chats[0]['chat_id']
    if not re.fullmatch(r'oc_[a-zA-Z0-9_-]+', chat):
        raise Problem('群标识无效。')
    source = {'app': app, 'chat': chat}
    if (HOME / 'source.json').exists() and source != config():
        raise Problem('已有其他来源，不能混用反馈库。')
    now = int(time.time())
    sample = next(messages(token, chat, now - 30*86400, now))
    # 未命名群在客户端和接口可能使用不同名称。再核实卡片，之后只认固定的 chat_id。
    if not any(m.get('msg_type') == 'interactive' and
               'CrossPet 反馈' in m.get('body', {}).get('content', '') for m in sample):
        raise Problem(f'唯一群近 30 天最近 {len(sample)} 条消息中未识别到反馈卡片，未绑定。')
    HOME.mkdir(mode=0o700, parents=True, exist_ok=True)
    keychain(app, secret)
    if keychain(app) != secret:
        raise Problem('钥匙串验证失败。')
    tmp = HOME / ('source.' + secrets.token_hex(8))
    tmp.write_text(json.dumps(source))
    os.replace(tmp, HOME / 'source.json')


def setup(app, group):
    from http.server import BaseHTTPRequestHandler, HTTPServer
    import html
    # 一次性链接和同源检查避免其他网页替用户绑定来源。拒绝跳转，不记录请求。
    nonce = '/' + secrets.token_urlsafe(30)

    class Form(BaseHTTPRequestHandler):
        timeout = 8

        def log_message(self, *args):
            pass

        def reply(self, status, content):
            body = ('<!doctype html><meta charset=utf-8><title>CrossPet 反馈整理</title>'
                    '<style>body{max-width:520px;margin:10vh auto;padding:32px;font:16px/1.7 system-ui;color:#18283c}'
                    'input,button{font:inherit;padding:10px;border-radius:8px;border:1px solid #bac6d1}'
                    'input{box-sizing:border-box;width:100%;margin:8px 0 22px}button{background:#116a62;color:white}'
                    '</style><h2>CrossPet 反馈整理</h2>' + content).encode()
            self.send_response(status)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            # no-referrer 会令 Chrome 在同源表单 POST 也发送 Origin: null。
            self.send_header('Referrer-Policy', 'same-origin')
            self.send_header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'")
            self.end_headers()
            self.wfile.write(body)

        def valid(self):
            return self.path == nonce and self.headers.get('Host') == host

        def do_GET(self):
            if not self.valid():
                return self.reply(404, '')
            self.reply(200, f'<p>指定群为 <strong>{html.escape(group)}</strong>，应用为 {html.escape(app)}。</p>'
                       '<form method=post autocomplete=off><label>反馈整理应用的 App Secret'
                       '<input type=password name=secret autocomplete=new-password maxlength=160 required></label>'
                       '<button>验证群权限并保存到钥匙串</button></form>'
                       '<p>仅在本机处理，密钥只交给飞书验证。不会发送群消息。</p>')

        def do_POST(self):
            nonlocal done
            if not self.valid() or self.headers.get('Origin') != 'http://' + host:
                return self.reply(403, '未能验证本机表单来源，请重新打开配置链接。')
            try:
                length = int(self.headers.get('Content-Length', '0'))
                if not 1 <= length <= 1024:
                    return self.reply(400, '表单长度不符合要求。')
                fields = urllib.parse.parse_qs(self.rfile.read(length).decode())
                configure(app, group, fields.get('secret', [''])[0].strip())
            except Problem as exc:
                return self.reply(400, html.escape(str(exc)))
            except Exception:
                return self.reply(500, '配置失败，请核对本机权限。')
            done = True
            self.reply(200, '已验证飞书读取权限，密钥已保存到 Mac 钥匙串。可以关闭此页。')

    done = False
    with HTTPServer(('127.0.0.1', 0), Form) as server:
        host = '127.0.0.1:' + str(server.server_port)
        print('http://' + host + nonce, flush=True)
        server.timeout = 1
        deadline = time.monotonic() + 600
        while not done and time.monotonic() < deadline:
            server.handle_request()
    if not done:
        raise Problem('配置页已过期。')

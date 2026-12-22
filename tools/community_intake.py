"""CrossPet 社区投稿本机联调。只监听回环地址；飞书 App Secret 只在系统钥匙串和进程内使用。"""
import argparse
import hashlib
import io
import json
import logging
from pathlib import Path
import re
import secrets
import threading
import time
import unicodedata
import uuid

import requests
from flask import Flask, abort, jsonify, request, send_from_directory
from PIL import Image
from werkzeug.serving import make_server

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / '本地交接/社区收稿/配置.json'
API = 'https://open.feishu.cn/open-apis/'
SERVICE = 'CrossPet Community · Feishu'
MAX_FILE = 20 * 1024 * 1024
MAX_BATCH = 10


class IntakeError(Exception):
    pass


def load_config():
    config = json.loads(CONFIG.read_text())
    for k in ['app_id', 'base', 'table']:
        if not re.fullmatch('[a-zA-Z0-9_]+', config[k]):
            raise ValueError(k)
    return config


def feishu(path, **kwargs):
    # 只向飞书固定域名发请求，异常信息中不带响应原文或用户提交的信息。
    try:
        res = requests.post(API + path, timeout=(8, 40), allow_redirects=False, **kwargs)
        data = res.json()
    except (requests.RequestException, ValueError) as exc:
        raise IntakeError('connection') from exc
    if res.status_code != 200 or data.get('code') != 0:
        code = data.get('code')
        raise IntakeError('feishu-' + str(code if isinstance(code, int) else res.status_code))
    return data


def authenticate(config, secret):
    reply = feishu('auth/v3/tenant_access_token/internal',
                   json={'app_id': config['app_id'], 'app_secret': secret})
    if not reply.get('tenant_access_token'):
        raise IntakeError('credentials')
    return reply['tenant_access_token']


def keychain():
    # 只允许系统钥匙串，不能退回到明文 keyring 后端。
    from keyring.backends.macOS import Keyring
    return Keyring()


def setup(config):
    # 本机一次性输入页。只接受同源且携带随机令牌的表单，不读取系统剪贴板。
    app = Flask('crosspet-setup', static_folder=None)
    nonce = secrets.token_urlsafe(32)
    server = make_server('127.0.0.1', 0, app, threaded=False)
    origin = 'http://127.0.0.1:' + str(server.server_port)
    saved = threading.Event()

    @app.route('/', methods=['GET', 'POST'])
    def install():
        if request.host_url.rstrip('/') != origin or saved.is_set():
            abort(403)
        headers = {'Cache-Control': 'no-store', 'Content-Security-Policy':
                   "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}
        if request.method == 'GET':
            return ('<!doctype html><meta charset="utf-8"><title>CrossPet 本机收稿配置</title>'
                    '<h2>CrossPet 社区收稿 · 本机配置</h2><p>凭据只用于向飞书验证身份并存入本机系统钥匙串。</p>'
                    '<form method="post" autocomplete="off"><input type="hidden" name="nonce" value="' + nonce + '">'
                    '<label>飞书应用密钥 <input name="secret" type="password" autocomplete="new-password" required maxlength="160"></label>'
                    '<button>验证并保存到本机钥匙串</button></form>'), 200, headers
        if request.headers.get('Origin') != origin or request.form.get('nonce') != nonce:
            abort(403)
        secret = request.form.get('secret', '').strip()
        if not 16 <= len(secret) <= 160:
            abort(400)
        try:
            authenticate(config, secret)
            store = keychain()
            store.set_password(SERVICE, config['app_id'], secret)
            if store.get_password(SERVICE, config['app_id']) != secret:
                raise RuntimeError()
        except IntakeError as exc:
            return '飞书验证未通过 ' + str(exc), 400, headers
        except Exception:
            return '系统钥匙串保存失败', 500, headers
        saved.set()
        return '飞书身份验证通过，已保存到本机系统钥匙串。', 200, headers

    app.config['MAX_CONTENT_LENGTH'] = 2048
    print(origin, flush=True)
    until = time.monotonic() + 600
    server.timeout = 1
    while not saved.is_set() and time.monotonic() < until:
        server.handle_request()
    server.server_close()
    if not saved.is_set():
        raise SystemExit('本机配置超时')
    print('PASS Feishu authentication and macOS Keychain')


def validate_image(raw):
    if not raw or len(raw) > MAX_FILE:
        raise IntakeError('size')
    try:
        with Image.open(io.BytesIO(raw), formats=['PNG', 'JPEG', 'WEBP']) as img:
            ext = {'PNG':'png', 'JPEG':'jpg', 'WEBP':'webp'}[img.format]
            w, h = img.size
            if img.getexif().get(274, 1) in (5, 6, 7, 8):
                w, h = h, w
            if w * 3 != h * 2 or w * h > 32_000_000 or getattr(img, 'is_animated', False):
                raise IntakeError('image')
            img.load()
            return ext
    except (ValueError, SyntaxError, OSError, Image.DecompressionBombError) as exc:
        raise IntakeError('image') from exc


def validate_text(author, note):
    author, note = author.strip(), note.strip()
    if not author or len(author) > 16 or len(note) > 120 or any(c in author for c in '\r\n'):
        raise IntakeError('text')
    for field in (author, note):
        clean = unicodedata.normalize('NFKC', field)
        if re.search(r'https?://|www\.|\S+@\S+\.\S+|(?:微信号|微信群|QQ群|加微|加群)\s*[:：]?\s*[\w-]{4,}', clean, re.I):
            raise IntakeError('text')
    return author, note


class Receiver:
    def __init__(self, config, get_secret):
        self.config = config
        self.get_secret = get_secret
        self.lock = threading.Lock()
        # 相同批次重试时复用已上传的附件，避免重复创建。缓存不含图片、署名或备注原文。
        self.batches = {}
        self.last_upload = 0

    def accept(self, batch, author, note, images):
        try:
            if str(uuid.UUID(batch)) != batch or uuid.UUID(batch).version != 4:
                raise ValueError()
        except ValueError:
            raise IntakeError('batch')
        author, note = validate_text(author, note)
        if not 1 <= len(images) <= MAX_BATCH:
            raise IntakeError('count')
        extensions = [validate_image(raw) for raw in images]
        fingerprint = hashlib.sha256(json.dumps([author, note]).encode())
        for raw in images:
            fingerprint.update(hashlib.sha256(raw).digest())
        with self.lock:
            if len(self.batches) >= 128 and batch not in self.batches:
                self.batches.pop(next(iter(self.batches)))
            job = self.batches.setdefault(batch, {'hash':fingerprint.digest(), 'files':[], 'done':False})
            if job['hash'] != fingerprint.digest():
                raise IntakeError('batch')
            if job['done']:
                return
            secret = self.get_secret()
            if not secret:
                raise IntakeError('credentials')
            token = authenticate(self.config, secret)
            headers = {'Authorization':'Bearer ' + token}
            base, table = self.config['base'], self.config['table']
            for i in range(len(job['files']), len(images)):
                raw = images[i]
                name = f'{batch}-{i + 1:02}.{extensions[i]}'
                time.sleep(max(0, 0.22 - (time.monotonic() - self.last_upload)))
                self.last_upload = time.monotonic()
                info = feishu('drive/v1/medias/upload_all', headers=headers, data={
                    'file_name': name, 'parent_type':'bitable_image', 'parent_node':base, 'size':str(len(raw))
                }, files={'file': (name, raw, 'application/octet-stream')})
                file_token = info.get('data', {}).get('file_token')
                if not file_token:
                    raise IntakeError('attachment')
                job['files'].append(file_token)
            records = [{'fields': {
                '投稿编号':f'{batch}-{i:02}', '卡面':[{'file_token':file_token}],
                '署名':author, '备注':note, '批次号':batch, '审核状态':'待审核'
            }} for i,file_token in enumerate(job['files'], 1)]
            result = feishu(f'bitable/v1/apps/{base}/tables/{table}/records/batch_create',
                            headers=headers, params={'client_token':batch}, json={'records':records})
            rows = result.get('data', {}).get('records', [])
            if len(rows) != len(images) or not all(row.get('record_id') for row in rows):
                raise IntakeError('receipt')
            job['done'] = True


def make_app(receiver, pairing):
    app = Flask('crosspet-intake', static_folder=None)
    app.config.update(MAX_CONTENT_LENGTH=MAX_FILE * MAX_BATCH + 128 * 1024, MAX_FORM_PARTS=MAX_BATCH + 4)
    web = ROOT / 'app/web'

    @app.before_request
    def loopback_only():
        if request.host != app.config['LOCAL_HOST']:
            abort(403)

    @app.after_request
    def local_headers(res):
        res.headers['Cache-Control'] = 'no-store'
        res.headers['Referrer-Policy'] = 'no-referrer'
        res.headers['X-Content-Type-Options'] = 'nosniff'
        res.headers['X-Frame-Options'] = 'DENY'
        # 只有原生卡册可凭当前进程的配对码跨源投稿，不向跨源页面返回卡册或配对码。
        if request.path == '/submit' and request.headers.get('Origin') in ('null','file://','https://crosspet.app'):
            res.headers['Access-Control-Allow-Origin'] = request.headers['Origin']
            res.headers['Access-Control-Allow-Headers'] = 'X-CrossPet-Session'
            res.headers['Access-Control-Allow-Methods'] = 'POST'
            res.headers['Vary'] = 'Origin'
        return res

    @app.get('/app/web/cards.html')
    def cards():
        # 使用项目里的真实卡册和 CP-01 测试数据。网页不读取本机的桌宠存档。
        html = (web/'cards.html').read_text()
        return html.replace('</head>', f'<meta name="community-local" content="{pairing}"></head>')

    @app.get('/favicon.ico')
    def favicon():
        return '', 204

    @app.get('/app/web/<path:asset>')
    def assets(asset):
        if not re.fullmatch(r'[\w-]+\.(?:js|css)|img/(?:(?:card-back|cards-bg)\.webp|community-card\.svg)|vendor/three/(?:three|RoomEnvironment)\.js',asset):
            abort(404)
        return send_from_directory(web, asset)

    @app.get('/build/卡册/CP-01/<path:asset>')
    def pack(asset):
        if not re.fullmatch(r'cards\.json|(?:img|thumb)/[a-z0-9]+\.webp',asset):
            abort(404)
        return send_from_directory(ROOT/'build/卡册/CP-01',asset)

    @app.get('/characters/<pet>/<name>.webp')
    def sprite(pet, name):
        if not re.fullmatch('[a-z0-9_-]+',pet) or not re.fullmatch('[a-z0-9_-]+',name):
            abort(404)
        return send_from_directory(ROOT/'characters',f'{pet}/{name}.webp')

    @app.post('/submit')
    def submit():
        if request.headers.get('Origin') not in ('http://' + request.host, 'null', 'file://', 'https://crosspet.app'):
            abort(403)
        if not secrets.compare_digest(request.headers.get('X-CrossPet-Session', ''), pairing):
            abort(403)
        files = request.files.getlist('images')
        if not 1 <= len(files) <= MAX_BATCH:
            return jsonify(error='count'), 400
        batch = request.form.get('batch','')
        try:
            receiver.accept(batch, request.form.get('author',''), request.form.get('note',''),
                            [f.stream.read(MAX_FILE + 1) for f in files])
        except IntakeError as exc:
            reason = str(exc)
            print('联调未完成', reason, flush=True)
            return jsonify(error=reason), 400 if reason in ('size','batch','image','text','count') else 502
        print('飞书已确认', len(files), '条记录', flush=True)
        return jsonify(ok=True, batch=batch, count=len(files))

    return app


def serve(config, port, launch, native=None, remote=False):
    import webbrowser
    # 公开版从客户端直接提交至固定 HTTPS 服务，无需读取试用令牌。
    if remote:
        if native:
            import subprocess
            subprocess.Popen([str(native)])
        if launch:
            webbrowser.open('https://crosspet-intake.onrender.com/')
        return
    store = keychain()
    receiver = Receiver(config, lambda: store.get_password(SERVICE, config['app_id']))
    pairing = secrets.token_urlsafe(32)
    app = make_app(receiver, pairing)
    server = make_server('127.0.0.1', port, app, threaded=True)
    host = '127.0.0.1:' + str(server.server_port)
    app.config['LOCAL_HOST'] = host
    url = f'http://{host}/app/web/cards.html?dev'
    print(url, flush=True)
    if native:
        import os
        import subprocess
        value = f'{server.server_port}:{pairing}'
        subprocess.Popen([str(native)], env={**os.environ, 'CROSSPET_COMMUNITY_LOCAL': value})
    if launch:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    logging.getLogger('werkzeug').disabled = True
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--setup',action='store_true')
    parser.add_argument('--public','--pilot',dest='public',action='store_true',help='直接打开公开投稿入口，无需试用配对')
    parser.add_argument('--open',action='store_true')
    parser.add_argument('--native',type=Path,help='本机联调的 CrossPet 可执行文件')
    parser.add_argument('--port',type=int,default=0)
    args = parser.parse_args()
    if args.public and not (args.open or args.native):
        parser.error('--public 需与 --open 或 --native 一起使用')
    if args.setup:
        setup(load_config())
    else:
        serve(None if args.public else load_config(), args.port, args.open, args.native, args.public)

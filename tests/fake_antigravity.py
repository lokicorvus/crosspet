#!/usr/bin/env python3
"""假的 Antigravity 本机服务：三端的额度测试真的去连它。用法：fake_antigravity.py <模式> <目录>

在目录里写 hub_1.json（pid 是自己），打印一行 {"pid", "ports"}（实际在听的端口）后一直开着，标准输入关了就退出。
模式：
  http      2.42 起：httpsPort 是 0，只有 HTTP；另有一个端口什么都回 401（实测就是这样）
  https     2.34 到 2.41：自签名 HTTPS
  moved     文件里的端口是错的，真正的服务在别的端口上
  nofields  文件里没有端口字段
  denied    所有端口都回 401
  redirect  回 302，转到 leak 端口；那边收到请求就在目录里留下 leaked 文件
"""
import json, os, ssl, subprocess, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

mode, out = sys.argv[1], Path(sys.argv[2])
TOKEN = "tok-fake"
BODY = (Path(__file__).parent / "fixtures/antigravity/summary-live.json").read_bytes()


def serve(kind, tls=False):
    class H(BaseHTTPRequestHandler):
        def do_POST(self):
            self.rfile.read(int(self.headers.get("Content-Length") or 0))
            ok = self.headers.get("X-Codeium-Csrf-Token") == TOKEN and self.path.endswith("/RetrieveUserQuotaSummary")
            if self.path.startswith("/x/"):   # 只有跟着跳转才会来这个地址
                (out / "leaked").write_text(self.path)
            if kind == "redirect":
                self.send_response(302)
                self.send_header("Location", f"http://127.0.0.1:{leak}/x/RetrieveUserQuotaSummary")
                self.end_headers()
                return
            good = kind == "quota" and ok
            self.send_response(200 if good else 401)
            self.end_headers()
            self.wfile.write(BODY if good else b"Unauthorized")

        do_GET = do_POST

        def log_message(self, *a):
            pass

    s = ThreadingHTTPServer(("127.0.0.1", 0), H)
    s.daemon_threads = True
    s.handle_error = lambda *a: None
    if tls:
        pem = out / "fake.pem"
        subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=localhost",
                        "-keyout", str(pem), "-out", str(out / "fake.crt")], check=True, capture_output=True)
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(out / "fake.crt", pem)
        s.socket = ctx.wrap_socket(s.socket, server_side=True, do_handshake_on_connect=False)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s.server_address[1]


leak = serve("leak") if mode == "redirect" else 0
other = serve("denied")
main = serve({"denied": "denied", "redirect": "redirect"}.get(mode, "quota"), tls=mode == "https")
hub = {"pid": os.getpid(), "lsVersion": "9.9.9", "csrfToken": TOKEN}
hub.update({"https": {"httpsPort": main, "httpPort": other}, "moved": {"httpsPort": 1, "httpPort": 2}, "nofields": {}}.get(mode, {"httpsPort": 0, "httpPort": main}))
(out / "hub_1.json").write_text(json.dumps(hub))
print(json.dumps({"pid": os.getpid(), "ports": [other, main]}), flush=True)
sys.stdin.read()

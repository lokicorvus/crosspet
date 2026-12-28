"""CrossPet 社区选图导出。独立应用、单表、仅在本机运行。"""

import argparse
from collections import Counter
import fcntl
import hashlib
import html
import io
import json
import logging
import os
from pathlib import Path
import plistlib
import re
import secrets
import sys
import time
from urllib.parse import urlsplit, parse_qs

import requests
from flask import Flask, abort, request
from werkzeug.serving import make_server
from openpyxl import Workbook, load_workbook
from PIL import Image, ImageOps

if __package__:
    from . import community_intake as intake
else:
    import community_intake as intake

ROOT = intake.CONFIG.parent
CONFIG = ROOT / "导出配置.json"
SERVICE = "CrossPet Community Export · Feishu"
OUT = ROOT / "已导出"
MARK = "导出批次"


class Error(Exception):
    """只向使用者显示固定说明、经过校验的编号和错误码。"""


def source():
    c = intake.load_config()
    link = plistlib.loads((ROOT / "飞书审核画册.webloc").read_bytes())["URL"]
    parsed = urlsplit(link)
    if (
        parsed.scheme != "https"
        or not parsed.hostname.endswith(".feishu.cn")
        or parsed.path != "/base/" + c["base"]
        or parse_qs(parsed.query).get("table") != [c["table"]]
    ):
        raise Error("收稿配置和审核画册指向不同表，已停止。")
    return c


def binding(app_id):
    c = source()
    if not re.fullmatch(r"cli_[a-zA-Z0-9]{8,64}", app_id) or app_id == c["app_id"]:
        raise Error("请使用独立的社区导出应用。")
    return dict(app_id=app_id, base=c["base"], table=c["table"])


def atomic(path, data):
    temp = path.with_name("." + path.name + "." + secrets.token_hex(6))
    try:
        with temp.open("xb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def encode(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()


def setup():
    """一次性本地表单。应用 ID 和密钥不经命令行参数，密钥不落盘。"""
    app = Flask("crosspet-export", static_folder=None)
    app.config["MAX_CONTENT_LENGTH"] = 2048
    logging.getLogger("werkzeug").disabled = True
    server = make_server("127.0.0.1", 0, app, threaded=False)
    origin = f"http://127.0.0.1:{server.server_port}"
    nonce = secrets.token_urlsafe(32)
    done = False

    @app.after_request
    def protect(response):
        response.headers.update(
            {
                "Cache-Control": "no-store",
                "Referrer-Policy": "same-origin",
                "Content-Security-Policy": "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
            }
        )
        return response

    @app.route("/", methods=["GET", "POST"])
    def save():
        nonlocal done
        if request.host_url.rstrip("/") != origin or done:
            abort(403)
        if request.method == "GET":
            return (
                "<!doctype html><meta charset=utf-8><title>CrossPet 本机导出配置</title>"
                "<h2>CrossPet · 社区卡牌导出</h2><p>使用独立的导出应用。仅向飞书验证，密钥存到 Mac 钥匙串。</p>"
                '<form method=post autocomplete=off><input type=hidden name=nonce value="'
                + nonce
                + '">'
                "<p><label>App ID <input name=appid required maxlength=68 size=38></label></p>"
                "<p><label>App Secret <input type=password name=secret autocomplete=new-password required maxlength=160 size=38></label></p>"
                "<button>验证并存入本机钥匙串</button></form>"
            )
        if (
            request.headers.get("Origin") != origin
            or request.form.get("nonce") != nonce
        ):
            abort(403)
        secret = request.form.get("secret", "").strip()
        if not 16 <= len(secret) <= 160:
            abort(400)
        try:
            c = binding(request.form.get("appid", "").strip())
            if CONFIG.exists() and json.loads(CONFIG.read_text()) != c:
                raise Error("已有其它绑定，未覆盖。")
            intake.authenticate(c, secret)
            store = intake.keychain()
            store.set_password(SERVICE, c["app_id"], secret)
            if store.get_password(SERVICE, c["app_id"]) != secret:
                raise Error("钥匙串验证失败。")
            atomic(CONFIG, encode(c))
        except Error as e:
            return str(e), 400
        except Exception:
            return "未能验证应用或写入钥匙串，请重新配置。", 400
        done = True
        return "已绑定导出应用并存入本机钥匙串，可以关闭此页。"

    print(origin, flush=True)
    until = time.monotonic() + 1500
    server.timeout = 1
    try:
        while not done and time.monotonic() < until:
            server.handle_request()
    finally:
        server.server_close()
    if not done:
        raise Error("配置超时。")
    print("独立导出身份已保存。")


def ident(value):
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9_-]{2,160}", value):
        raise Error("飞书标识无效。")
    return value


class Client:
    """日常路径只能读指定表、下载卡面、更新导出批次。"""

    def __init__(self):
        if not CONFIG.is_file():
            raise Error("请先配置独立的导出应用。")
        c = json.loads(CONFIG.read_text())
        if c != binding(c["app_id"]):
            raise Error("导出配置与审核画册不一致。")
        self.path = "bitable/v1/apps/{}/tables/{}/".format(c["base"], c["table"])
        self.key = hashlib.sha256(self.path.encode()).hexdigest()
        secret = intake.keychain().get_password(SERVICE, c["app_id"])
        if not secret:
            raise Error("找不到独立的导出应用密钥。")
        self.session = requests.Session()
        self.session.headers.update(
            Authorization="Bearer " + intake.authenticate(c, secret)
        )

    def api(self, method, path, body=None, **params):
        try:
            r = self.session.request(
                method,
                intake.API + self.path + path,
                json=body,
                params=params,
                timeout=(8, 40),
                allow_redirects=False,
            )
            reply = r.json()
            if r.status_code != 200 or reply.get("code") != 0:
                code = reply.get("code")
                raise Error(
                    f'飞书{path.split("/")[0]}请求失败（{code if type(code) is int else r.status_code}）。'
                )
            return reply["data"]
        except (
            requests.RequestException,
            ValueError,
            KeyError,
            TypeError,
            AttributeError,
        ):
            raise Error("飞书接口未返回可用结果，请检查网络后重试。") from None

    def pages(self, path, **params):
        seen = set()
        while True:
            data = self.api("GET", path, page_size=100, **params)
            yield from data.get("items", [])
            if not data.get("has_more"):
                break
            cursor = data.get("page_token")
            if not cursor or cursor in seen:
                raise Error("飞书分页异常，已停止。")
            seen.add(cursor)
            params["page_token"] = cursor

    def selected(self):
        rows = list(self.pages("records", filter='CurrentValue.[审核状态]="入选"'))
        if len({x["record_id"] for x in rows}) != len(rows):
            raise Error("读取期间表格发生变化，请重新导出。")
        return rows

    def read(self, rid):
        return self.api("GET", "records/" + ident(rid))["record"]

    def mark(self, rid, label):
        self.api("PUT", "records/" + ident(rid), {"fields": {MARK: label}})

    def download(self, info):
        token = ident(info["file_token"])
        params = {}
        # 高级权限下飞书会在返回的下载地址附带鉴权参数。只取 extra，不向投稿数据指定的地址发请求。
        for k in ("url", "tmp_url"):
            extra = parse_qs(urlsplit(info.get(k, "")).query).get("extra")
            if extra:
                params["extra"] = extra[0]
                break
        try:
            with self.session.get(
                intake.API + "drive/v1/medias/" + token + "/download",
                params=params,
                timeout=(8, 60),
                stream=True,
                allow_redirects=False,
            ) as r:
                if r.status_code != 200:
                    raise Error(
                        f"飞书附件下载失败（HTTP {r.status_code}），请检查下载权限。"
                    )
                buf = bytearray()
                for chunk in r.iter_content(65536):
                    buf.extend(chunk)
                    if len(buf) > intake.MAX_FILE:
                        raise Error("附件超过 20 MiB。")
                if info.get("size") is not None and len(buf) != int(info["size"]):
                    raise Error("下载字节数不符。")
                return bytes(buf)
        except requests.RequestException:
            raise Error("下载中断。") from None


def textval(value):
    if value is None:
        return ""
    if isinstance(value, list):
        return "".join(textval(p["text"]) for p in value)
    if not isinstance(value, str):
        raise Error("字段类型不符。")
    return value


def digest(data):
    return hashlib.sha256(data).hexdigest()


def candidate(row):
    f = row["fields"]
    if (
        textval(f.get("审核状态")) != "入选"
        or textval(f.get(MARK))
        or f.get("测试标记")
    ):
        return None
    code = textval(f["投稿编号"])
    batch = textval(f["批次号"])
    if not re.fullmatch(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}", batch):
        raise Error("原投稿批次格式异常。")
    if not re.fullmatch(r"(?:" + batch + "|" + batch[:8] + r")-(?:0[1-9]|10)", code):
        raise Error("投稿编号与原批次不符。")
    files = f.get("卡面")
    if not isinstance(files, list) or len(files) != 1:
        raise Error("每条入选记录需要且只能有一张卡面。")
    info = files[0]
    author, note = intake.validate_text(textval(f["署名"]), textval(f.get("备注")))
    if re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]", author + note):
        raise Error("署名或备注中含有 Excel 无法保存的字符。")
    meta = {"投稿编号": code, "署名": author, "备注": note, "批次号": batch}
    # 本地保存指纹而不保存下载凭据，避免文件被替换后把旧的下载算作新图片。
    fingerprint = digest(
        encode([ident(row["record_id"]), meta, ident(info["file_token"])])
    )
    return meta, info, fingerprint


def check_image(raw):
    try:
        with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG", "WEBP"]) as im:
            if im.width * im.height > 32_000_000:
                raise Error("图片超过 3200 万像素。")
            im.verify()
        return intake.validate_image(raw)
    except (
        OSError,
        SyntaxError,
        ValueError,
        intake.IntakeError,
        Image.DecompressionBombError,
    ):
        raise Error("图片不完整，或格式、比例不符合收稿要求。") from None


def materials(folder, label, items):
    """原图始终逐字节保存。只把无元数据的缩略图嵌入离线预览。"""
    import base64

    book = Workbook()
    sheet = book.active
    sheet.title = "入选作品"
    columns = ["投稿编号", "署名", "备注", "批次号", "文件", "SHA256", "导出批次"]
    sheet.append(columns)
    sheet.freeze_panes = "A2"
    for col, width in zip("ABCDEFG", [43, 28, 55, 40, 54, 68, 18]):
        sheet.column_dimensions[col].width = width
    blocks = []
    for entry in items:
        record = {
            **entry["meta"],
            "文件": entry["file"],
            "SHA256": entry["sha256"],
            "导出批次": label,
        }
        sheet.append([record[k] for k in columns])
        for cell in sheet[sheet.max_row]:
            cell.data_type = (
                "s"  # 投稿者可以输入以等号开头的文字，不能把它写成 Excel 公式。
            )
        with Image.open(folder / entry["file"]) as im:
            im.thumbnail((440, 660))
            pic = ImageOps.exif_transpose(im).convert("RGB")
            data = io.BytesIO()
            pic.save(data, format="JPEG", quality=85, exif=b"")
        url = "data:image/jpeg;base64," + base64.b64encode(data.getvalue()).decode()
        blocks.append(
            '<article><a target="_blank" rel="noopener" href="{}"><img src="{}" alt="{}"></a>'
            "<h2>{}</h2><small>{}</small><p>{}</p></article>".format(
                entry["file"],
                url,
                record["投稿编号"],
                html.escape(record["署名"]),
                record["投稿编号"],
                html.escape(record["备注"]),
            )
        )
    sheet.auto_filter.ref = sheet.dimensions
    book.save(folder / "投稿清单.xlsx")
    book.close()
    check = load_workbook(folder / "投稿清单.xlsx", read_only=True)
    try:
        if check.active.max_row != len(items) + 1 or any(
            cell.data_type == "f" for row in check.active for cell in row
        ):
            raise Error("清单核验失败。")
    finally:
        check.close()
    atomic(
        folder / "作者署名.json",
        encode(
            [
                {
                    **item["meta"],
                    "文件": item["file"],
                    "SHA256": item["sha256"],
                    "导出批次": label,
                }
                for item in items
            ]
        ),
    )
    page = """<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'">
<title>CrossPet · 入选作品</title>
<style>body{background:#f6f1e7;color:#332727;margin:5vw;font:16px system-ui}
main{display:grid;gap:1.4rem;grid-template-columns:repeat(auto-fill,minmax(min(100%,225px),1fr))}
article{background:white;padding:14px;border-radius:20px;overflow-wrap:anywhere}
img{display:block;width:100%;object-fit:contain;aspect-ratio:2/3;border-radius:10px}
h2{font-size:19px;margin:12px 0 5px}small{font-family:monospace;color:#79543c}
p{white-space:pre-wrap;line-height:1.6}h1{letter-spacing:-.02em}</style>"""
    page += f"<header>CrossPet　/　{label}</header><h1>{len(items)} 张入选作品</h1><p>点击卡面查看原图。请勿直接对外分发含备注和原始元数据的工作目录。</p><main>"
    atomic(
        folder / "全部入选作品预览.html",
        (page + "".join(blocks) + "</main></html>").encode(),
    )


DOCUMENTS = ["投稿清单.xlsx", "作者署名.json", "全部入选作品预览.html"]


def verified(path, sha):
    return not path.is_symlink() and path.is_file() and digest(path.read_bytes()) == sha


def load_packages(root, key):
    """成品目录和清单一起提交，回写失败只需补登记，永远不覆盖同名包。"""
    previous, contents, last = {}, {}, 0
    for folder in sorted(root.iterdir()):
        match = re.fullmatch("社区包-([0-9]+)", folder.name)
        if not match:
            continue
        last = max(int(match[1]), last)
        index = folder / ".导出记录.json"
        if folder.is_symlink() or index.is_symlink() or not index.is_file():
            raise Error(f"{folder.name} 缺少安全可读的导出记录，请先检查。")
        state = json.loads(index.read_text())
        if state["source"] != key or state["label"] != folder.name:
            raise Error(f"{folder.name} 的表来源或包名不匹配，请先检查。")
        for row in state["items"]:
            meta = row["meta"]
            code = meta["投稿编号"]
            if (
                not re.fullmatch(r"[0-9a-f-]+", code)
                or row["file"]
                not in [f"原图/{code}.{x}" for x in ("jpg", "png", "webp")]
                or row["fingerprint"] in previous
            ):
                raise Error("已有导出记录中的文件名或身份重复，请检查。")
            previous[row["fingerprint"]] = (folder, row, state["documents"])
            contents[row["sha256"]] = code
    return last + 1, previous, contents


def commit_mark(client, row, folder, item, documents):
    """下载较慢，回写前重读，拒绝给已换图、换署名或撤回的记录打标。"""
    if (folder / "原图").is_symlink() or not verified(
        folder / item["file"], item["sha256"]
    ):
        raise Error("已导出的图片不完整，请检查成品目录。")
    if any(not verified(folder / name, documents[name]) for name in DOCUMENTS):
        raise Error("导出清单或预览已被修改，未自动登记。")
    rid = row["record_id"]
    latest = client.read(rid)
    if latest["fields"].get(MARK) == folder.name:
        return
    cur = candidate(latest)
    if not cur or cur[2] != item["fingerprint"]:
        raise Error("飞书记录在下载期间有变动，保留本地副本，未登记。")
    client.mark(rid, folder.name)
    if textval(client.read(rid)["fields"].get(MARK)) != folder.name:
        raise Error("已保存到本机，但飞书回读未确认，请重试。")


def export(client, root=OUT):
    root.mkdir(parents=True, exist_ok=True)
    if root.is_symlink():
        raise Error("导出目录不能是软链接。")
    with (root / ".导出锁").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise Error("另一个导出任务正在运行。") from None
        return export_locked(client, root)


def export_locked(client, root):
    import tempfile
    import shutil

    seq, prev, seen = load_packages(root, client.key)
    rows = client.selected()
    errors, reuse, fresh = [], [], []
    todo = []
    for row in rows:
        try:
            # 即使用户将历史包移到其他介质，也别把已用的飞书批次号分给新稿。
            label = textval(row["fields"].get(MARK))
            matched = re.fullmatch(r"社区包-([0-9]{1,9})", label)
            if matched:
                seq = max(seq, int(matched[1]) + 1)
            values = candidate(row)
            if not values:
                continue
            todo.append((row, *values))
        except (Error, KeyError, ValueError, TypeError, intake.IntakeError):
            code = row.get("fields", {}).get("投稿编号", "")
            safe = (
                code
                if isinstance(code, str) and re.fullmatch(r"[0-9a-f-]{8,42}", code)
                else "异常记录"
            )
            errors.append(safe + "：请核对编号、卡面、署名和批次。")
    label = f"社区包-{seq:03d}"
    target = root / label
    # 对同一张稿件，若本机保存已完成，重试只做飞书登记。
    codes = Counter(meta["投稿编号"] for _, meta, _, _ in todo)
    for row, meta, info, fp in todo:
        code = meta["投稿编号"]
        if codes[code] > 1:
            errors.append(code + "：有多条同编号记录，请核对原批次。")
            continue
        if fp in prev:
            try:
                commit_mark(client, row, *prev[fp])
                reuse.append(code)
            except (Error, KeyError, TypeError, ValueError, intake.IntakeError) as exc:
                message = (
                    str(exc)
                    if isinstance(exc, Error)
                    else "回读的稿件信息异常，未自动登记。"
                )
                errors.append(f"{code}：{message}")
            continue
        fresh.append((row, meta, info, fp))
    if reuse:
        print(f"已补登记 {len(reuse)} 张，无需重复下载。")
    published = None
    if fresh:
        stage = Path(tempfile.mkdtemp(prefix=".正在导出-", dir=root))
        try:
            (stage / "原图").mkdir()
            saved = []
            for i, (row, meta, info, fp) in enumerate(fresh, 1):
                code = meta["投稿编号"]
                print(f"核对原图 {i}/{len(fresh)}　{code}", flush=True)
                try:
                    raw = client.download(info)
                    ext = check_image(raw)
                    sha = digest(raw)
                    if sha in seen:
                        raise Error(f"与 {seen[sha]} 原图重复，保留待核查。")
                    cur = candidate(client.read(row["record_id"]))
                    if not cur or cur[2] != fp:
                        raise Error("审核结果或稿件已变动，跳过。")
                    item = {
                        "file": f"原图/{code}.{ext}",
                        "sha256": sha,
                        "meta": meta,
                        "fingerprint": fp,
                    }
                    atomic(stage / item["file"], raw)
                    if not verified(stage / item["file"], sha):
                        raise Error("文件落盘校验失败。")
                    seen[sha] = code
                    saved.append((row, item))
                except (
                    Error,
                    ValueError,
                    TypeError,
                    KeyError,
                    intake.IntakeError,
                ) as e:
                    message = str(e) if isinstance(e, Error) else "图片或字段异常。"
                    errors.append(f"{code}：{message}")
            if saved:
                items = [item for _, item in saved]
                materials(stage, label, items)
                docs = {name: digest((stage / name).read_bytes()) for name in DOCUMENTS}
                atomic(
                    stage / ".导出记录.json",
                    encode(
                        dict(
                            source=client.key, label=label, items=items, documents=docs
                        )
                    ),
                )
                if target.exists():
                    raise Error("已有同名目录，未覆盖。")
                stage.rename(target)
                published = target
                print(f"{label} 保存了 {len(saved)} 张原图。")
                for row, item in saved:
                    try:
                        commit_mark(client, row, target, item, docs)
                    except (
                        Error,
                        KeyError,
                        TypeError,
                        ValueError,
                        intake.IntakeError,
                    ) as exc:
                        message = (
                            str(exc)
                            if isinstance(exc, Error)
                            else "回读的稿件信息异常，未自动登记。"
                        )
                        errors.append(item["meta"]["投稿编号"] + "：" + message)
        finally:
            if stage.exists():
                shutil.rmtree(stage)
    if not published and not reuse and not errors:
        print("目前没有新的入选作品，未创建空包。")
    for issue in errors:
        print("待处理  " + issue)
    return published, errors


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--setup", action="store_true")
    parser.add_argument("--check", action="store_true")
    parser.add_argument(
        "--show", action="store_true", help="生成新包后在 Finder 中显示"
    )
    args = parser.parse_args()
    if args.setup:
        setup()
        return 0
    client = Client()
    # 新增列被删掉、改名或改类型时，宁可停止也不能把历史作品当作新稿。
    fields = {f["field_name"]: f["type"] for f in client.pages("fields")}
    if not all(
        fields.get(name) == t
        for name, t in {
            "审核状态": 3,
            "卡面": 17,
            "投稿编号": 1,
            "署名": 1,
            "备注": 1,
            "批次号": 1,
            MARK: 1,
            "测试标记": 1,
        }.items()
    ):
        raise Error("表结构与收稿规范不一致，未做任何导出。")
    if args.check:
        print("待导出", sum(bool(candidate(row)) for row in client.selected()))
        return 0
    path, issues = export(client)
    if path:
        print(f"文件位于 {path}")
        if args.show and sys.platform == "darwin":
            import subprocess

            subprocess.run(["/usr/bin/open", str(path)], check=False)
    return int(bool(issues))


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (Exception, KeyboardInterrupt) as exc:
        # 网络异常可能包含附件链接或凭据，不能向终端输出原异常。
        print(
            (
                str(exc)
                if isinstance(exc, Error)
                else "导出未完成，请检查网络、配置和本地空间，再运行一次。"
            ),
            file=sys.stderr,
        )
        sys.exit(1)

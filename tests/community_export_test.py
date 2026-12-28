"""用临时目录和假飞书验证导出事务。不会联网或访问钥匙串。"""

from copy import deepcopy
from pathlib import Path
from unittest.mock import patch, Mock
import contextlib
import io
import json
import sys
import tempfile
import unittest
import uuid

from PIL import Image
from openpyxl import load_workbook

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import community_export as ex


def picture(color="navy", fmt="PNG", width=60):
    data = io.BytesIO()
    Image.new("RGB", (width, 90), color).save(data, fmt)
    return data.getvalue()


class Fake:
    key = "local"

    def __init__(self):
        self.rows = {}
        self.downloads = []
        self.blobs = {}
        self.marks = []

    def new(self, n=1, status="入选", legacy=False):
        batch = str(uuid.uuid4())
        code = (batch if legacy else batch[:8]) + "-01"
        rid = f"rec{n}"
        token = f"attachment-{n}"
        fields = {
            "投稿编号": code,
            "批次号": batch,
            "署名": "=1+2",
            "备注": "<script>QA</script>",
            "卡面": [{"file_token": token}],
            "审核状态": status,
        }
        self.rows[rid] = {"record_id": rid, "fields": fields}
        self.blobs[token] = picture("navy" if n == 1 else "red")
        return fields

    def selected(self):
        return deepcopy(list(self.rows.values()))

    def read(self, rid):
        return deepcopy(self.rows[rid])

    def mark(self, rid, label):
        self.marks.append((rid, label))
        self.rows[rid]["fields"][ex.MARK] = label

    def download(self, info):
        self.downloads.append(info["file_token"])
        return self.blobs[info["file_token"]]


class Check(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.api = Fake()
        self.f = self.api.new()

    def export(self):
        with contextlib.redirect_stdout(io.StringIO()):
            return ex.export(self.api, self.root)

    def test_select_one_and_retry(self):
        for n, s in enumerate(["待审核", "违规", "未入选"], 2):
            self.api.new(n, s)
        self.api.new(5)["测试标记"] = "联调测试"
        out, errs = self.export()
        self.assertFalse(errs)
        self.assertEqual(out.name, "社区包-001")
        self.assertEqual(self.api.marks, [("rec1", out.name)])
        self.assertEqual(self.f["审核状态"], "入选")
        self.assertEqual(self.export(), (None, []))
        self.assertEqual(self.api.downloads, ["attachment-1"])
        self.assertFalse((self.root / "社区包-002").exists())
        self.assertEqual(next((out / "原图").iterdir()).read_bytes(), picture())
        self.assertEqual(
            json.loads((out / "作者署名.json").read_text())[0]["署名"], "=1+2"
        )
        wb = load_workbook(out / "投稿清单.xlsx")
        self.assertEqual(wb.active["B2"].data_type, "s")
        self.assertEqual(wb.active["B2"].value, "=1+2")
        wb.close()
        page = (out / "全部入选作品预览.html").read_text()
        self.assertNotIn("<script>", page)
        self.assertIn("&lt;script&gt;", page)
        self.assertNotIn("attachment-1", (out / ".导出记录.json").read_text())

    def test_mark_failure_only_retries_write(self):
        with patch.object(self.api, "mark", side_effect=ex.Error("断线")):
            out, err = self.export()
            self.assertTrue(err)
            self.assertTrue(out.is_dir())
        self.assertEqual(self.export(), (None, []))
        self.assertEqual(self.api.downloads, ["attachment-1"])
        self.assertEqual(self.f[ex.MARK], out.name)

    def test_broken_image_not_marked_other_succeeds(self):
        extra = self.api.new(2, legacy=True)
        self.api.blobs["attachment-1"] = b"<!DOCTYPE html>"
        out, err = self.export()
        self.assertTrue(err)
        self.assertNotIn(ex.MARK, self.f)
        self.assertEqual(extra[ex.MARK], out.name)
        self.api.blobs["attachment-1"] = picture()
        retry, err = self.export()
        self.assertEqual((retry.name, err), ("社区包-002", []))
        self.assertEqual(len(self.api.downloads), 3)

    def test_tamper_blocks_replay(self):
        with patch.object(self.api, "mark", side_effect=ex.Error("断线")):
            out, _ = self.export()
        next((out / "原图").iterdir()).write_bytes(b"no")
        self.assertTrue(self.export()[1])
        self.assertNotIn(ex.MARK, self.f)

    def test_duplicate(self):
        self.api.new(2)
        self.api.blobs["attachment-2"] = picture()
        _, err = self.export()
        self.assertTrue(err)
        self.assertEqual(self.api.marks, [("rec1", "社区包-001")])

    def test_existing_cloud_number(self):
        self.api.new(2)[ex.MARK] = "社区包-019"
        out, err = self.export()
        self.assertFalse(err)
        self.assertEqual(out.name, "社区包-020")

    def test_conflicting_code_blocks_both(self):
        other = self.api.new(2)
        other["批次号"] = self.f["批次号"]
        other["投稿编号"] = self.f["投稿编号"]
        path, errors = self.export()
        self.assertIsNone(path)
        self.assertTrue(errors)
        self.assertFalse(self.api.marks)

    def test_bad_comment_does_not_block_other_rows(self):
        self.f["备注"] = "test\x00"
        self.api.new(2)
        _, err = self.export()
        self.assertTrue(err)
        self.assertEqual(self.api.marks, [("rec2", "社区包-001")])

    def test_exclusive_export(self):
        with (self.root / ".导出锁").open("a") as lock:
            ex.fcntl.flock(lock, ex.fcntl.LOCK_EX)
            with self.assertRaises(ex.Error):
                self.export()
        self.assertFalse(self.api.marks)

    def test_recovery_after_network_error(self):
        with patch.object(self.api, "download", side_effect=ex.Error("下载中断")):
            path, err = self.export()
        self.assertIsNone(path)
        self.assertTrue(err)
        self.assertFalse(self.api.marks)
        self.assertEqual(self.export()[1], [])
        self.assertEqual(self.api.marks, [("rec1", "社区包-001")])

    def test_not_a_path(self):
        self.f["投稿编号"] = "../../x"
        self.assertTrue(self.export()[1])
        self.assertFalse(self.api.downloads)

    def test_review_reversed_while_downloading(self):
        new = self.api.read("rec1")
        new["fields"]["审核状态"] = "未入选"
        with patch.object(self.api, "read", return_value=new):
            out, err = self.export()
        self.assertTrue(err)
        self.assertIsNone(out)
        self.assertFalse(self.api.marks)

    def test_attachment_replaced_before_writeback(self):
        before = self.api.read("rec1")
        after = deepcopy(before)
        after["fields"]["卡面"][0]["file_token"] = "different"
        with patch.object(self.api, "read", side_effect=[before, after]):
            out, err = self.export()
        self.assertIsNotNone(out)
        self.assertTrue(err)
        self.assertFalse(self.api.marks)

    def test_workbook_failure_never_marks(self):
        with patch.object(ex, "materials", side_effect=OSError("空间不足")):
            with self.assertRaises(OSError):
                self.export()
        self.assertFalse(self.api.marks)
        self.assertEqual(list(self.root.glob("社区包-*")), [])
        self.assertEqual(list(self.root.glob(".正在导出-*")), [])

    def test_bad_image(self):
        for bad in [b"", picture(width=90), picture()[:36]]:
            with self.assertRaises(ex.Error):
                ex.check_image(bad)
        for fmt in ["png", "jpeg", "webp"]:
            self.assertEqual(
                ex.check_image(picture(fmt=fmt)), "jpg" if fmt == "jpeg" else fmt
            )

    def test_pages_require_progress(self):
        c = ex.Client.__new__(ex.Client)
        c.api = Mock(return_value={"items": [], "has_more": True, "page_token": "same"})
        with self.assertRaises(ex.Error):
            list(c.pages("records"))

    def test_mark_only_one_cell(self):
        c = ex.Client.__new__(ex.Client)
        c.api = Mock()
        c.mark("rec123", "社区包-001")
        c.api.assert_called_once_with(
            "PUT", "records/rec123", {"fields": {"导出批次": "社区包-001"}}
        )

    def test_does_not_follow_user_url(self):
        c = ex.Client.__new__(ex.Client)
        c.session = Mock()
        c.session.get.return_value = Mock()
        with self.assertRaises(ex.Error):
            c.download({"file_token": "../bad"})
        c.session.get.assert_not_called()
        with patch.object(
            c.session, "get", side_effect=ex.requests.ConnectionError("private")
        ) as call:
            with self.assertRaisesRegex(ex.Error, "下载中断"):
                c.download(
                    {"url": "https://evil.invalid/file", "file_token": "original"}
                )
            self.assertEqual(
                call.call_args.args[0],
                "https://open.feishu.cn/open-apis/drive/v1/medias/original/download",
            )
            self.assertFalse(call.call_args.kwargs["allow_redirects"])

    def test_config_rejects_intake_and_mismatched_source(self):
        with patch.object(
            ex, "source", return_value=dict(app_id="cli_intake123", base="a", table="b")
        ):
            with self.assertRaises(ex.Error):
                ex.binding("cli_intake123")
            with patch.object(ex, "CONFIG") as p, patch.object(
                ex.intake, "keychain"
            ) as k:
                p.is_file.return_value = True
                p.read_text.return_value = (
                    '{"app_id":"cli_12345678","base":"other","table":"b"}'
                )
                with self.assertRaises(ex.Error):
                    ex.Client()
                k.assert_not_called()


if __name__ == "__main__":
    unittest.main()

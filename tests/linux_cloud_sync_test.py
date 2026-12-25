"""Unit tests for app.linux.cloud_sync (token store, backup retention, GistClient)."""

from __future__ import annotations

import json
import tempfile
import threading
import unittest
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from app.linux import cloud_sync


class _MockGistHandler(BaseHTTPRequestHandler):
    seen_if_none_match: str | None = None
    seen_patch: bool = False

    def log_message(self, _fmt: str, *_args: object) -> None:
        return

    def do_GET(self) -> None:
        if self.path == "/gists/g304":
            _MockGistHandler.seen_if_none_match = self.headers.get("If-None-Match")
            self.send_response(304)
            self.send_header("ETag", '"v1"')
            self.end_headers()
            return
        if self.path == "/gists/gtrunc":
            port = self.server.server_port
            body = json.dumps({
                "id": "gtrunc",
                "files": {
                    "crosspet-notebook.json": {
                        "truncated": True,
                        "raw_url": f"http://127.0.0.1:{port}/raw/nb.json",
                        "content": "{}",
                    }
                },
            }).encode("utf-8")
            self.send_response(200)
            self.send_header("ETag", '"vt"')
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(body)
            return
        if self.path == "/raw/nb.json":
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"raw":true}')
            return
        self.send_response(404)
        self.end_headers()

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(length).decode("utf-8"))
        assert body.get("public") is False
        self.send_response(201)
        self.send_header("ETag", '"v2"')
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps({"id": "created1"}).encode("utf-8"))

    def do_PATCH(self) -> None:
        _MockGistHandler.seen_patch = True
        self.send_response(200)
        self.send_header("ETag", '"v3"')
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps({"id": "created1"}).encode("utf-8"))


class LinuxCloudSyncTests(unittest.TestCase):
    def test_token_store_roundtrip_and_clear(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            store = cloud_sync.CloudSyncTokenStore(Path(tmp) / "cloud-sync-token")
            self.assertIsNone(store.read())
            store.write("  ghp_secret  ")
            self.assertEqual(store.read(), "ghp_secret")
            store.clear()
            self.assertIsNone(store.read())

    def test_pre_sync_backup_retention(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "notebook.json").write_text('{"v":1}', encoding="utf-8")
            (root / "cards.json").write_text('{"v":1}', encoding="utf-8")
            base = datetime(2026, 12, 25, 1, 0, 0, tzinfo=timezone.utc)
            for i in range(7):
                cloud_sync.save_pre_sync_backup(root, keep=5, now_utc=base + timedelta(seconds=i))
            dirs = sorted(p for p in (root / "backups").iterdir() if p.is_dir())
            self.assertEqual(len(dirs), 5)
            self.assertTrue((dirs[-1] / "notebook.json").is_file())

    def test_gist_client_304_truncated_post_patch(self) -> None:
        server = ThreadingHTTPServer(("127.0.0.1", 0), _MockGistHandler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            client = cloud_sync.GistClient(f"http://127.0.0.1:{server.server_port}")
            r304 = client.get_gist("tok", "g304", etag='"v1"')
            self.assertTrue(r304.ok)
            self.assertTrue(r304.not_modified)
            self.assertEqual(_MockGistHandler.seen_if_none_match, '"v1"')

            rt = client.get_gist("tok", "gtrunc")
            self.assertTrue(rt.ok)
            self.assertEqual(rt.overrides.get("crosspet-notebook.json"), '{"raw":true}')

            rc = client.create_gist("tok", "CrossPet Cloud Sync", {"crosspet-meta.json": "{}"})
            self.assertTrue(rc.ok)
            self.assertEqual(rc.status, 201)
            self.assertEqual(rc.data.get("id"), "created1")

            rp = client.patch_gist("tok", "created1", {"crosspet-meta.json": "{}"})
            self.assertTrue(rp.ok)
            self.assertTrue(_MockGistHandler.seen_patch)
            self.assertEqual(rp.etag, '"v3"')
        finally:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    unittest.main()

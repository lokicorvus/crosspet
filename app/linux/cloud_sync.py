"""CrossPet Linux GitHub Secret Gist cloud sync backend."""

from __future__ import annotations

import json
import os
import shutil
import urllib.error
import urllib.parse
import urllib.request
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

CLOUD_SYNC_FILES = ("notebook.json", "cards.json", "friendship.json")
PORTABLE_SETTING_KEYS = (
    "names", "skins", "peakSkins", "randomOutfit", "language",
    "quotaStyle", "peakStyle", "aura", "multiPets", "petsRest",
    "mainPet", "soloPet", "showName", "showMinis", "minisFrom",
    "miniSlots", "miniSkip", "eggs", "sitRemind", "sitEvery",
    "waterRemind", "waterEvery", "powerSave", "noSleep",
    "quotaAggregate", "codexResets", "geminiResets",
    "taskSound", "askSound", "cardSounds",
)


class CloudSyncTokenStore:
    """Stores the user's GitHub gist-scope token in a 0600 file. Never logged."""

    def __init__(self, path: Path) -> None:
        self.path = path

    def read(self) -> str | None:
        try:
            text = self.path.read_text(encoding="utf-8").strip()
            return text or None
        except OSError:
            return None

    def write(self, token: str) -> None:
        cleaned = token.strip()
        if not cleaned:
            return
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(cleaned, encoding="utf-8")
        try:
            os.chmod(tmp, 0o600)
        except OSError:
            pass
        tmp.replace(self.path)
        try:
            os.chmod(self.path, 0o600)
        except OSError:
            pass

    def clear(self) -> None:
        try:
            if self.path.exists():
                self.path.unlink()
        except OSError:
            pass


class CloudSyncState:
    """Persists deviceId, gistId, ETag, cursor, and syncSettings flag."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self.data: dict[str, Any] = self._load()

    def _load(self) -> dict[str, Any]:
        obj: dict[str, Any] = {}
        try:
            parsed = json.loads(self.path.read_text(encoding="utf-8"))
            if isinstance(parsed, dict):
                obj = parsed
        except (OSError, ValueError):
            pass
        if not isinstance(obj.get("deviceId"), str) or not obj["deviceId"].strip():
            obj["deviceId"] = uuid.uuid4().hex
            self.data = obj
            self.save()
        return obj

    def save(self) -> None:
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_suffix(".tmp")
            tmp.write_text(json.dumps(self.data, ensure_ascii=False), encoding="utf-8")
            tmp.replace(self.path)
        except OSError:
            pass


def save_pre_sync_backup(
    root: Path,
    filenames: tuple[str, ...] = CLOUD_SYNC_FILES,
    keep: int = 5,
    now_utc: datetime | None = None,
) -> Path | None:
    backups = root / "backups"
    ts = (now_utc or datetime.now(timezone.utc)).strftime("%Y%m%d-%H%M%S-%f")[:-3]
    dest = backups / f"pre-sync-{ts}"
    copied = False
    for name in filenames:
        src = root / name
        if not src.is_file():
            continue
        dest.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dest / name)
        copied = True
    if backups.is_dir():
        dirs = sorted(
            (p for p in backups.iterdir() if p.is_dir() and p.name.startswith("pre-sync-")),
            key=lambda p: p.name,
            reverse=True,
        )
        for old in dirs[max(1, keep):]:
            shutil.rmtree(old, ignore_errors=True)
    return dest if copied else None


@dataclass
class GistResult:
    ok: bool
    status: int
    etag: str | None = None
    not_modified: bool = False
    data: Any = None
    text: str = ""
    overrides: dict[str, str] = field(default_factory=dict)
    error: str | None = None


class GistClient:
    """Minimal stdlib urllib GitHub Secret Gist client (respects HTTP_PROXY/HTTPS_PROXY)."""

    def __init__(self, api_base: str = "https://api.github.com", timeout: int = 20) -> None:
        self.api_base = api_base.rstrip("/")
        self.timeout = timeout

    def _request(
        self,
        method: str,
        url: str,
        token: str,
        etag: str | None = None,
        payload: dict[str, Any] | None = None,
        expect_json: bool = True,
    ) -> GistResult:
        headers = {
            "User-Agent": "CrossPet/1.0",
            "Accept": "application/vnd.github+json",
        }
        if token.strip():
            headers["Authorization"] = f"Bearer {token.strip()}"
        if etag:
            headers["If-None-Match"] = etag
        data_bytes: bytes | None = None
        if payload is not None:
            headers["Content-Type"] = "application/json"
            data_bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(url, data=data_bytes, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                status = int(resp.status)
                resp_etag = resp.headers.get("ETag")
                text = resp.read().decode("utf-8", errors="replace")
                parsed = None
                if expect_json and text.strip():
                    try:
                        parsed = json.loads(text)
                    except ValueError:
                        parsed = None
                return GistResult(ok=200 <= status < 300, status=status, etag=resp_etag, data=parsed, text=text)
        except urllib.error.HTTPError as exc:
            status = int(exc.code)
            resp_etag = exc.headers.get("ETag") if exc.headers else None
            if status == 304:
                return GistResult(ok=True, status=304, etag=resp_etag or etag, not_modified=True)
            return GistResult(ok=False, status=status, etag=resp_etag, error=f"HTTP {status}")
        except Exception as exc:
            return GistResult(ok=False, status=0, error=str(exc))

    def list_gists(self, token: str) -> GistResult:
        return self._request("GET", f"{self.api_base}/gists?per_page=100", token)

    def fetch_raw(self, token: str, raw_url: str) -> GistResult:
        return self._request("GET", raw_url, token, expect_json=False)

    def get_gist(self, token: str, gist_id: str, etag: str | None = None) -> GistResult:
        url = f"{self.api_base}/gists/{urllib.parse.quote(gist_id, safe='')}"
        res = self._request("GET", url, token, etag=etag)
        if not res.ok or res.not_modified or not isinstance(res.data, dict):
            return res
        files = res.data.get("files")
        if isinstance(files, dict):
            for name, info in files.items():
                if (
                    isinstance(name, str)
                    and name.startswith("crosspet-")
                    and isinstance(info, dict)
                    and info.get("truncated") is True
                    and isinstance(info.get("raw_url"), str)
                    and info["raw_url"]
                ):
                    raw_res = self.fetch_raw(token, info["raw_url"])
                    if raw_res.ok:
                        res.overrides[name] = raw_res.text
        return res

    def create_gist(self, token: str, description: str, files: dict[str, str]) -> GistResult:
        body = {
            "public": False,
            "description": description,
            "files": {k: {"content": v} for k, v in files.items()},
        }
        return self._request("POST", f"{self.api_base}/gists", token, payload=body)

    def patch_gist(self, token: str, gist_id: str, files: dict[str, str]) -> GistResult:
        url = f"{self.api_base}/gists/{urllib.parse.quote(gist_id, safe='')}"
        body = {"files": {k: {"content": v} for k, v in files.items()}}
        return self._request("PATCH", url, token, payload=body)

"""Pack storage, integrity hashing, and resumable downloader for Linux."""

from __future__ import annotations

import hashlib
import json
import math
import os
import re
import shutil
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable


_NAME_RE = re.compile(r"^[A-Za-z0-9._-]+$")
_SHA256_RE = re.compile(r"^[0-9a-fA-F]{64}$")
_IGNORED_NAMES = frozenset({"Thumbs.db", "desktop.ini"})
_CHUNK = 1 << 20  # 1 MiB


class PackError(RuntimeError):
    """Raised when a pack archive fails validation or installation."""


class PackStore:
    """Version hashing, stamp I/O, and atomic install matching tools/packs.py & PackStore.swift."""

    STAMP_NAME = ".crosspet-pack.json"
    STALE_AFTER = 7 * 24 * 3600

    @classmethod
    def recover(cls, root: Path, now: float | None = None) -> None:
        downloads = root / "downloads"
        old = downloads / "old"
        if old.is_dir():
            try:
                folders = list(old.iterdir())
            except OSError:
                folders = []
            for folder_dir in folders:
                if not folder_dir.is_dir():
                    continue
                try:
                    items = list(folder_dir.iterdir())
                except OSError:
                    continue
                for item in items:
                    target = root / folder_dir.name / item.name
                    if target.exists():
                        continue
                    try:
                        target.parent.mkdir(parents=True, exist_ok=True)
                        item.rename(target)
                    except OSError:
                        return  # 挪不回来就别清，下次再试
        if downloads.is_dir():
            try:
                entries = list(downloads.iterdir())
            except OSError:
                entries = []
            for entry in entries:
                if entry.name == "keep":
                    continue
                if entry.is_dir() and not entry.is_symlink():
                    shutil.rmtree(entry, ignore_errors=True)
                else:
                    try:
                        entry.unlink(missing_ok=True)
                    except OSError:
                        pass
            cls._prune_stale(downloads / "keep", time.time() if now is None else now)
            try:
                if not any(downloads.iterdir()):
                    downloads.rmdir()
            except OSError:
                pass

    @classmethod
    def _prune_stale(cls, keep: Path, now: float) -> None:
        if not keep.is_dir():
            return
        cutoff = now - cls.STALE_AFTER

        def _mtime(p: Path) -> float:
            try:
                return p.stat().st_mtime
            except OSError:
                return 0.0

        try:
            kind_dirs = list(keep.iterdir())
        except OSError:
            return
        for kind_dir in kind_dirs:
            if not kind_dir.is_dir():
                continue
            try:
                id_dirs = list(kind_dir.iterdir())
            except OSError:
                continue
            for id_dir in id_dirs:
                if not id_dir.is_dir():
                    continue
                try:
                    files = list(id_dir.iterdir())
                except OSError:
                    files = []
                latest = max((_mtime(f) for f in files), default=_mtime(id_dir))
                if latest < cutoff:
                    shutil.rmtree(id_dir, ignore_errors=True)
            try:
                if not any(kind_dir.iterdir()):
                    kind_dir.rmdir()
            except OSError:
                pass
        try:
            if not any(keep.iterdir()):
                keep.rmdir()
        except OSError:
            pass

    @staticmethod
    def valid_name(name: str) -> bool:
        return (
            isinstance(name, str)
            and bool(name)
            and name not in (".", "..")
            and "\n" not in name
            and _NAME_RE.fullmatch(name) is not None
        )

    @staticmethod
    def sha256_file(path: Path) -> str | None:
        try:
            h = hashlib.sha256()
            with path.open("rb") as fh:
                while True:
                    chunk = fh.read(_CHUNK)
                    if not chunk:
                        break
                    h.update(chunk)
            return h.hexdigest()
        except OSError:
            return None

    @staticmethod
    def version_of(dir_path: Path) -> str | None:
        if not dir_path.is_dir():
            return None
        entries: list[tuple[str, Path]] = []
        try:
            for f in dir_path.rglob("*"):
                if not f.is_file():
                    continue
                rel = f.relative_to(dir_path)
                parts = rel.parts
                if not parts or parts[0] == "raw" or f.name in _IGNORED_NAMES or any(p.startswith(".") for p in parts):
                    continue
                entries.append((rel.as_posix(), f))
        except OSError:
            return None
        if not entries:
            return None
        entries.sort(key=lambda item: item[0].encode("utf-8"))
        lines: list[str] = []
        for rel_posix, f in entries:
            digest = PackStore.sha256_file(f)
            if digest is None:
                return None
            lines.append(f"{rel_posix}\n{digest}\n")
        return hashlib.sha256("".join(lines).encode("utf-8")).hexdigest()[:8]

    @classmethod
    def stamped_version(cls, dir_path: Path) -> str | None:
        try:
            obj = json.loads((dir_path / cls.STAMP_NAME).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        ver = obj.get("version") if isinstance(obj, dict) else None
        return ver if isinstance(ver, str) else None

    @classmethod
    def write_stamp(cls, dir_path: Path, pack_id: str, version: str) -> None:
        target = dir_path / cls.STAMP_NAME
        tmp = dir_path / f".{cls.STAMP_NAME}.{os.getpid()}.tmp"
        payload = json.dumps({"id": pack_id, "version": version}, separators=(",", ":"))
        tmp.write_text(payload, encoding="utf-8")
        tmp.replace(target)

    @classmethod
    def installed_version(cls, dir_path: Path) -> str | None:
        ver = cls.stamped_version(dir_path)
        if ver:
            return ver
        ver = cls.version_of(dir_path)
        if ver:
            try:
                cls.write_stamp(dir_path, dir_path.name, ver)
            except OSError:
                pass
        return ver

    @classmethod
    def _safe_extract_zip(cls, zip_path: Path, dest: Path) -> None:
        dest_resolved = dest.resolve()
        with zipfile.ZipFile(zip_path, "r") as zf:
            for info in zf.infolist():
                member_name = info.filename
                if not member_name or member_name.startswith("/") or member_name.startswith("\\"):
                    raise PackError(f"unsafe zip path: {member_name}")
                # Reject symlinks stored in zip attributes
                if (info.external_attr >> 16) & 0o170000 == 0o120000:
                    raise PackError(f"symlink not allowed in pack: {member_name}")
                target = (dest_resolved / member_name).resolve()
                if target != dest_resolved and dest_resolved not in target.parents:
                    raise PackError(f"zip path escapes staging dir: {member_name}")
                if info.is_dir():
                    target.mkdir(parents=True, exist_ok=True)
                else:
                    target.parent.mkdir(parents=True, exist_ok=True)
                    with zf.open(info, "r") as src, target.open("wb") as out:
                        shutil.copyfileobj(src, out, _CHUNK)

    @classmethod
    def install(cls, zips: list[Path], pack_id: str, version: str, folder: str, root: Path) -> None:
        if not cls.valid_name(pack_id) or not cls.valid_name(version) or not cls.valid_name(folder):
            raise PackError("invalid pack id/version/folder")
        staged = root / "downloads" / f"staged-{pack_id}"
        shutil.rmtree(staged, ignore_errors=True)
        staged.mkdir(parents=True, exist_ok=True)
        try:
            for zp in zips:
                cls._safe_extract_zip(zp, staged)
            fresh = staged / pack_id
            got = cls.version_of(fresh)
            if got != version:
                raise PackError(f"pack version mismatch: expected {version}, got {got}")
            cls.write_stamp(fresh, pack_id, version)

            target = root / folder / pack_id
            old = root / "downloads" / "old" / folder / pack_id
            target.parent.mkdir(parents=True, exist_ok=True)
            had = target.exists()
            if had:
                old.parent.mkdir(parents=True, exist_ok=True)
                shutil.rmtree(old, ignore_errors=True)
                target.rename(old)
            try:
                fresh.rename(target)
            except OSError:
                if had and old.exists() and not target.exists():
                    old.rename(target)
                raise
            if old.exists():
                shutil.rmtree(old, ignore_errors=True)
        finally:
            shutil.rmtree(staged, ignore_errors=True)


@dataclass
class _Part:
    url: str
    size: int
    sha256: str
    file: Path  # downloads/<kind>/<file>.part
    kept: Path  # downloads/keep/<kind>/<id>/<file>


@dataclass
class _Job:
    kind: str
    pack_id: str
    version: str
    folder: str
    parts: list[_Part]
    keep: Path
    part_dir: Path
    cancel_ev: threading.Event

    @property
    def total(self) -> int:
        return sum(p.size for p in self.parts)


class PackDownloader:
    """Serialized multi-part downloader with HTTP Range resume and SHA-256 verification."""

    FOLDERS = {"skin": "characters", "cards": "cards"}

    @staticmethod
    def base_url(repo: str) -> str:
        override = os.environ.get("CROSSPET_PACK_BASE", "").strip()
        if override:
            parsed = urllib.parse.urlparse(override)
            if parsed.hostname == "127.0.0.1" and parsed.scheme in ("http", "https"):
                return override.rstrip("/")
        return f"https://github.com/{repo}/releases/download"

    @staticmethod
    def cards_index_name(version: str) -> str:
        return "cards-index-test.json" if "-" in version else "cards-index.json"

    @staticmethod
    def open_url(req: urllib.request.Request, timeout: float):
        parsed = urllib.parse.urlparse(req.full_url)
        opener = (
            urllib.request.build_opener(urllib.request.ProxyHandler({}))
            if parsed.hostname == "127.0.0.1"
            else urllib.request.build_opener()
        )
        return opener.open(req, timeout=timeout)

    @staticmethod
    def _free_space(dir_path: Path) -> int | None:
        try:
            dir_path.mkdir(parents=True, exist_ok=True)
            return int(shutil.disk_usage(dir_path).free)
        except OSError:
            return None

    def __init__(
        self,
        root: Path,
        repo: str,
        report: Callable[[dict[str, Any]], None],
        timeout: float = 30.0,
    ) -> None:
        self.root = Path(root)
        self.repo = repo
        self._report = report
        self.timeout = timeout
        self._lock = threading.Lock()
        self._active: _Job | None = None
        self._worker: threading.Thread | None = None

    def _say(
        self,
        job: _Job,
        state: str,
        pct: int | None = None,
        error: str | None = None,
        need: int | None = None,
    ) -> None:
        msg: dict[str, Any] = {
            "kind": job.kind,
            "id": job.pack_id,
            "version": job.version,
            "state": state,
        }
        if pct is not None:
            msg["pct"] = pct
        if error is not None:
            msg["error"] = error
        if need is not None:
            msg["need"] = need
        self._report(msg)

    def _clean_parts(self, part_dir: Path) -> None:
        if not part_dir.is_dir():
            return
        try:
            for p in part_dir.iterdir():
                if p.is_file() and p.suffix == ".part":
                    try:
                        p.unlink()
                    except OSError:
                        pass
        except OSError:
            pass

    def drop(self) -> None:
        with self._lock:
            if self._active is not None:
                self._active.cancel_ev.set()

    def cancel(self, kind: str, pack_id: str) -> None:
        with self._lock:
            if self._active is not None and self._active.kind == kind and self._active.pack_id == pack_id:
                self._active.cancel_ev.set()

    def get(self, msg: dict[str, Any]) -> None:
        kind = msg.get("kind")
        pack_id = msg.get("id")
        if not isinstance(kind, str) or not isinstance(pack_id, str):
            return
        version = msg.get("version") if isinstance(msg.get("version"), str) else ""
        tag = msg.get("tag") if isinstance(msg.get("tag"), str) else ""
        raw_parts = msg.get("parts") if isinstance(msg.get("parts"), list) else []
        folder = self.FOLDERS.get(kind, "")
        valid_base = bool(folder) and PackStore.valid_name(pack_id)
        part_dir = self.root / "downloads" / (kind if valid_base else "")
        keep = self.root / "downloads" / "keep" / (kind if valid_base else "") / (pack_id if valid_base else "")

        base = self.base_url(self.repo)
        parts: list[_Part] = []
        parts_ok = True
        for raw in raw_parts:
            if not isinstance(raw, dict):
                parts_ok = False
                break
            fname = raw.get("file")
            size = raw.get("size")
            sha = raw.get("sha256")
            if (
                not isinstance(fname, str)
                or not PackStore.valid_name(fname)
                or isinstance(size, bool)
                or not isinstance(size, (int, float))
                or int(size) <= 0
                or not isinstance(sha, str)
                or _SHA256_RE.fullmatch(sha) is None
            ):
                parts_ok = False
                break
            parts.append(
                _Part(
                    url=f"{base}/{tag}/{fname}",
                    size=int(size),
                    sha256=sha.lower(),
                    file=part_dir / f"{fname}.part",
                    kept=keep / fname,
                )
            )

        job = _Job(
            kind=kind,
            pack_id=pack_id,
            version=version,
            folder=folder,
            parts=parts,
            keep=keep,
            part_dir=part_dir,
            cancel_ev=threading.Event(),
        )

        # Cancel any prior active job first
        with self._lock:
            prev = self._active
            prev_worker = self._worker
            if prev is not None:
                prev.cancel_ev.set()

        if not valid_base or not PackStore.valid_name(version) or not PackStore.valid_name(tag) or not parts or not parts_ok:
            if prev_worker is not None and prev_worker is not threading.current_thread():
                prev_worker.join(timeout=2.0)
            self._say(job, "failed", error="install")
            return

        def run() -> None:
            if prev_worker is not None and prev_worker is not threading.current_thread():
                prev_worker.join(timeout=10.0)
            with self._lock:
                if job.cancel_ev.is_set():
                    return
                self._active = job
            try:
                self._execute(job)
            finally:
                with self._lock:
                    if self._active is job:
                        self._active = None

        t = threading.Thread(target=run, name=f"crosspet-pack-{kind}-{pack_id}", daemon=True)
        with self._lock:
            self._worker = t
        t.start()

    def _execute(self, job: _Job) -> None:
        # Check already-verified parts in keep/ and prune stale files from older versions.
        expected_names = {p.kept.name for p in job.parts}
        if job.keep.is_dir():
            try:
                for entry in list(job.keep.iterdir()):
                    if entry.name not in expected_names:
                        if entry.is_dir():
                            shutil.rmtree(entry, ignore_errors=True)
                        else:
                            entry.unlink(missing_ok=True)
            except OSError:
                pass

        have: set[int] = set()
        for idx, p in enumerate(job.parts):
            if p.kept.is_file():
                try:
                    if p.kept.stat().st_size == p.size and PackStore.sha256_file(p.kept) == p.sha256:
                        have.add(idx)
                    else:
                        p.kept.unlink(missing_ok=True)
                except OSError:
                    pass

        remaining = job.total - sum(job.parts[i].size for i in have)
        free = self._free_space(self.root)
        if free is not None and float(free) < float(remaining) * 2.5:
            need = int(math.ceil(float(remaining) * 2.5 - float(free)))
            self._say(job, "failed", error="space", need=need)
            return

        try:
            job.part_dir.mkdir(parents=True, exist_ok=True)
            job.keep.mkdir(parents=True, exist_ok=True)
        except OSError:
            self._say(job, "failed", error="install")
            return

        done_bytes = sum(job.parts[i].size for i in have)
        shown_pct = -1

        def report_pct(cur_part_bytes: int) -> None:
            nonlocal shown_pct
            pct = min(100, int((done_bytes + cur_part_bytes) / job.total * 100)) if job.total > 0 else 100
            if pct != shown_pct:
                shown_pct = pct
                self._say(job, "downloading", pct=pct)

        report_pct(0)

        for idx, p in enumerate(job.parts):
            if idx in have:
                continue
            if job.cancel_ev.is_set():
                self._clean_parts(job.part_dir)
                self._say(job, "cancelled")
                return
            err = self._download_part(job, p, report_pct)
            if err == "cancelled":
                self._clean_parts(job.part_dir)
                self._say(job, "cancelled")
                return
            if err is not None:
                if err != "network":
                    # Preserve .part on network drop for resumable retry; drop corrupt/failed parts otherwise.
                    p.file.unlink(missing_ok=True)
                self._say(job, "failed", error=err)
                return
            done_bytes += p.size
            report_pct(0)

        if job.cancel_ev.is_set():
            self._clean_parts(job.part_dir)
            self._say(job, "cancelled")
            return

        self._say(job, "installing")
        try:
            PackStore.install([p.kept for p in job.parts], job.pack_id, job.version, job.folder, self.root)
            shutil.rmtree(job.keep, ignore_errors=True)
            self._clean_parts(job.part_dir)
            self._say(job, "done")
        except Exception:
            self._clean_parts(job.part_dir)
            self._say(job, "failed", error="install")

    def _download_part(self, job: _Job, part: _Part, report_pct: Callable[[int], None]) -> str | None:
        # Handle edge case where .part already holds the complete verified file.
        if part.file.is_file():
            try:
                cur_size = part.file.stat().st_size
                if cur_size == part.size and PackStore.sha256_file(part.file) == part.sha256:
                    part.kept.unlink(missing_ok=True)
                    part.file.replace(part.kept)
                    return None
                if cur_size >= part.size:
                    part.file.unlink(missing_ok=True)
            except OSError:
                part.file.unlink(missing_ok=True)

        retried_416 = False
        while True:
            existing = 0
            try:
                if part.file.is_file():
                    existing = part.file.stat().st_size
            except OSError:
                existing = 0
            headers = {"User-Agent": "CrossPet-Linux"}
            if existing > 0:
                headers["Range"] = f"bytes={existing}-"
            req = urllib.request.Request(part.url, headers=headers)
            try:
                with self.open_url(req, self.timeout) as resp:
                    status = getattr(resp, "status", 200)
                    if status == 206 and existing > 0:
                        mode = "ab"
                        written = existing
                    elif status == 200:
                        mode = "wb"
                        written = 0
                    else:
                        return "network"
                    report_pct(written)
                    with part.file.open(mode) as fh:
                        while True:
                            if job.cancel_ev.is_set():
                                return "cancelled"
                            chunk = resp.read(64 * 1024)
                            if not chunk:
                                break
                            fh.write(chunk)
                            written += len(chunk)
                            report_pct(written)
                break
            except urllib.error.HTTPError as exc:
                if exc.code == 416 and existing > 0 and not retried_416:
                    retried_416 = True
                    part.file.unlink(missing_ok=True)
                    continue
                return "network"
            except (urllib.error.URLError, TimeoutError, OSError):
                if job.cancel_ev.is_set():
                    return "cancelled"
                return "network"

        if job.cancel_ev.is_set():
            return "cancelled"
        try:
            if part.file.stat().st_size != part.size or PackStore.sha256_file(part.file) != part.sha256:
                return "checksum"
            part.kept.unlink(missing_ok=True)
            part.file.replace(part.kept)
        except OSError:
            return "install"
        return None

"""Priority sound playback controller matching macOS App+Sounds.swift."""

from __future__ import annotations

import shutil
import subprocess
import threading
from pathlib import Path
from typing import Callable


CARD_CUES = frozenset({"pack", "packRise", "tear", "deal", "flip", "sparkle", "rise", "ssr", "ur", "lr"})
ALL_CUES = CARD_CUES | {"done", "ask"}


def setting_of(cue: str) -> str:
    if cue == "done":
        return "taskSound"
    if cue == "ask":
        return "askSound"
    return "cardSounds"


class PetSounds:
    """Plays bundled web/sounds/<cue>.wav via pw-play/paplay/aplay with priority arbitration."""

    def __init__(self, get_bool: Callable[[str, bool], bool]) -> None:
        self._get_bool = get_bool
        self._lock = threading.Lock()
        self._proc: subprocess.Popen[bytes] | None = None
        self._current_cue: str | None = None

    def _is_playing_locked(self) -> bool:
        if self._proc is None:
            return False
        if self._proc.poll() is not None:
            self._proc = None
            self._current_cue = None
            return False
        return True

    def _stop_proc(self, proc: subprocess.Popen[bytes]) -> None:
        try:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=0.3)
                except subprocess.TimeoutExpired:
                    proc.kill()
        except OSError:
            pass

    def stop(self, setting: str | None = None) -> None:
        with self._lock:
            if not self._is_playing_locked():
                return
            if setting is not None and (self._current_cue is None or setting_of(self._current_cue) != setting):
                return
            proc = self._proc
            self._proc = None
            self._current_cue = None
        if proc is not None:
            self._stop_proc(proc)

    def _enabled(self, setting: str) -> bool:
        default = True if setting == "cardSounds" else False
        return bool(self._get_bool(setting, default))

    @staticmethod
    def _find_player(wav: Path) -> list[str] | None:
        path_str = str(wav)
        for tool, args in (
            ("pw-play", [path_str]),
            ("paplay", [path_str]),
            ("aplay", ["-q", path_str]),
        ):
            exe = shutil.which(tool)
            if exe:
                return [exe, *args]
        return None

    def card(self, name: str, root: Path, preview: bool = False) -> bool:
        if name == "stop" and not preview:
            self.stop("cardSounds")
            return False
        if name not in CARD_CUES:
            return False
        return self.play(name, root, preview=preview)

    def play(self, cue: str, root: Path, preview: bool = False) -> bool:
        if cue not in ALL_CUES:
            return False
        setting = setting_of(cue)
        if not preview and not self._enabled(setting):
            return False

        wav = Path(root) / "web" / "sounds" / f"{cue}.wav"
        if not wav.is_file():
            return False
        cmd = self._find_player(wav)
        if cmd is None:
            return False

        old_proc: subprocess.Popen[bytes] | None = None
        with self._lock:
            playing = self._is_playing_locked()
            if not preview and playing:
                # "ask" never gets interrupted; "done" never gets interrupted by card sounds.
                if self._current_cue == "ask" or (self._current_cue == "done" and setting == "cardSounds"):
                    return False
            old_proc = self._proc
            self._proc = None
            self._current_cue = None

        if old_proc is not None:
            self._stop_proc(old_proc)

        try:
            proc = subprocess.Popen(
                cmd,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        except OSError:
            return False

        with self._lock:
            self._proc = proc
            self._current_cue = cue
        return True

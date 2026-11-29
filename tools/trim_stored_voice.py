"""Tidy Saad's saved lines in place (see voice_trim.py): no silent start, short pauses, no babble
after a lone word or letter sound. Safe to run again: a tidied file stays the same.

    backend\\.venv\\Scripts\\python ..\\tools\\trim_stored_voice.py [VOICE_DIR ...]      (run from backend/)

Without arguments it tidies data/content/voice. Files whose text is known (PalMind's fixed lines)
get the one-word rule; the others only lose their silence and long pauses.
"""
from __future__ import annotations

import io
import os
import sys
import wave
from pathlib import Path

import numpy as np

sys.path.insert(0, os.getcwd())
sys.path.insert(0, str(Path(__file__).resolve().parent))
from voice_trim import tidy  # noqa: E402


def _texts_by_file() -> dict[str, str]:
    from app.cli import fixed_lines
    from app.services import cloud_voice, voice_service
    out = {}
    for line in fixed_lines():
        spoken = voice_service.prepare_speech_text(line, "ar")
        if spoken:
            out[f"{cloud_voice._key(spoken, 'ar')}.wav"] = spoken
    return out


def _read(p: Path) -> tuple[np.ndarray, int]:
    with wave.open(str(p)) as w:
        sr, n, width, ch = w.getframerate(), w.getnframes(), w.getsampwidth(), w.getnchannels()
        raw = w.readframes(n)
    if width != 2:
        raise ValueError("not 16-bit audio")
    a = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    return (a.reshape(-1, ch).mean(axis=1) if ch > 1 else a), sr


def _write(p: Path, a: np.ndarray, sr: int) -> None:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes((np.clip(a, -1, 1) * 32767).astype(np.int16).tobytes())
    p.write_bytes(buf.getvalue())


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    dirs = [Path(d) for d in sys.argv[1:]] or [Path("..") / "data" / "content" / "voice"]
    texts = _texts_by_file()
    for d in dirs:
        before = after = 0.0
        known = changed = 0
        for p in sorted(d.glob("*.wav")):
            try:
                a, sr = _read(p)
            except (ValueError, wave.Error, EOFError):
                continue
            text = texts.get(p.name, "")
            known += bool(text)
            t = tidy(a, sr, text)
            before += len(a) / sr
            after += len(t) / sr
            if len(t) < len(a) - int(sr * 0.02):
                _write(p, t, sr)
                changed += 1
        print(f"{d}: {changed} files tidied ({known} with known text), "
              f"{before / 60:.1f} -> {after / 60:.1f} minutes of audio")


if __name__ == "__main__":
    main()

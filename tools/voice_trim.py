"""Tidy Saad's (Leva-TTS / XTTS) audio before PalMind plays or stores it.

The model starts every line with 0.6-0.9 s of silence, leaves long pauses between words, and after a
single word or letter sound («خُ», «صار») it often adds a second burst of babble. This module:
* trims the silence before and after the speech,
* shortens pauses inside the line to at most MAX_GAP_S,
* for a one-word line keeps only the first burst of speech (the word itself).

Pure numpy, used by tools/leva_server.py (new lines) and tools/trim_stored_voice.py (saved lines).
"""
from __future__ import annotations

import re

import numpy as np

FRAME_S = 0.02
MERGE_GAP_S = 0.30   # pauses shorter than this belong to the same burst of speech
MAX_GAP_S = 0.28     # longer pauses inside a line are shortened to this
LEAD_S = 0.06
TAIL_S = 0.14
FADE_S = 0.012
MIN_BURST_S = 0.06   # a click shorter than this is not speech

_WORD = re.compile(r"[\w؀-ۿ]+")


def word_count(text: str) -> int:
    return len(_WORD.findall(text or ""))


def _bursts(wav: np.ndarray, sr: int) -> list[tuple[int, int]]:
    hop = max(1, int(sr * FRAME_S))
    n = len(wav) // hop
    if n == 0:
        return []
    frames = wav[: n * hop].reshape(n, hop)
    rms = np.sqrt(np.mean(frames.astype(np.float64) ** 2, axis=1))
    thr = max(float(rms.max()) * 0.06, 1e-3)
    active = rms > thr
    out: list[list[int]] = []
    for i, on in enumerate(active):
        if not on:
            continue
        if out and (i - out[-1][1]) * FRAME_S <= MERGE_GAP_S:
            out[-1][1] = i + 1
        else:
            out.append([i, i + 1])
    min_frames = MIN_BURST_S / FRAME_S
    return [(a * hop, b * hop) for a, b in out if (b - a) >= min_frames]


def tidy(wav: np.ndarray, sr: int, text: str = "") -> np.ndarray:
    """Return the tidied mono float audio (unchanged if no speech is found)."""
    wav = np.asarray(wav, dtype=np.float32)
    if wav.ndim > 1:
        wav = wav.mean(axis=1)
    bursts = _bursts(wav, sr)
    if not bursts:
        return wav
    if word_count(text) == 1:
        # a letter sound or one word: its first burst, at most as long as the word can take
        a, b = bursts[0]
        letters = len(re.findall(r"[ء-ي]", text)) or len(re.findall(r"[A-Za-z]", text)) or 1
        b = min(b, a + int(sr * (0.35 + 0.2 * letters)))
        bursts = [(a, b)]
    gap = np.zeros(int(sr * MAX_GAP_S), dtype=np.float32)
    parts = [np.zeros(int(sr * LEAD_S), dtype=np.float32)]
    for i, (a, b) in enumerate(bursts):
        if i:
            prev_end = bursts[i - 1][1]
            parts.append(wav[prev_end:a] if (a - prev_end) <= len(gap) else gap)
        parts.append(wav[a:b])
    parts.append(np.zeros(int(sr * TAIL_S), dtype=np.float32))
    out = np.concatenate(parts)
    fade = max(1, int(sr * FADE_S))
    lead = int(sr * LEAD_S)
    ramp = np.linspace(0.0, 1.0, fade, dtype=np.float32)
    out[lead : lead + fade] *= ramp
    end = len(out) - int(sr * TAIL_S)
    out[end - fade : end] *= ramp[::-1]
    return out

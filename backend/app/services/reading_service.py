"""Oral reading fluency (ORF): the child reads a passage aloud; we count words read correctly per minute.

WCPM is a widely used early-grade reading measure. Words are aligned with the same tolerant matcher as
recitation (diacritics and small speech-model slips are forgiven), so the score reflects reading, not ASR.
"""
from __future__ import annotations

from dataclasses import dataclass

from app.services.recitation_service import assess

MIN_S, MAX_S = 3.0, 300.0


@dataclass
class Fluency:
    words_total: int
    words_correct: int
    accuracy: float
    wcpm: float
    words: list[dict]


def score(passage: str, transcript: str, duration_s: float) -> Fluency:
    a = assess(passage, transcript)
    total = len(a.words)
    correct = sum(1 for w in a.words if w["status"] == "ok")
    minutes = min(MAX_S, max(MIN_S, duration_s)) / 60
    return Fluency(total, correct, round(correct / total, 3) if total else 0.0, round(correct / minutes, 1), a.words)


def band(wcpm: float, grade: int) -> str:
    """A gentle, non-clinical label relative to a rough per-grade target (teachers can adjust targets)."""
    target = {1: 30, 2: 50, 3: 70, 4: 85, 5: 100, 6: 110}.get(grade, 80)
    if wcpm >= target:
        return "on_track"
    if wcpm >= target * 0.6:
        return "growing"
    return "needs_support"

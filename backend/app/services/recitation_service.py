"""Recitation (تسميع) assessment and memorisation tracking.

The student recites from memory; the local Whisper model turns the recording into text;
this module aligns the spoken words with the original text word by word and decides which
words were said correctly, missed, or replaced. A spaced-repetition schedule decides when the
text should be recited again. No external service is used.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import StudentProfile
from app.models.recitation import MemorizationProgress, RecitationAttempt, RecitationItem
from app.services.passport_service import add_points, award, get_or_create_passport

TASHKEEL = re.compile(r"[ؐ-ًؚ-ٰٟۖ-ۭـ]")
NON_WORD = re.compile(r"[^\wء-ي\s]")
REVIEW_DAYS = [1, 2, 4, 7, 14, 30]  # interval after reaching level 0..5
MEMORISED = 0.9
GOOD = 0.7


def normalize(text: str) -> str:
    t = TASHKEEL.sub("", text.lower())
    t = re.sub("[إأآٱ]", "ا", t)
    t = t.replace("ة", "ه").replace("ى", "ي").replace("ؤ", "و").replace("ئ", "ي")
    t = t.replace("...", " ").replace("…", " ")
    t = NON_WORD.sub(" ", t)
    return re.sub(r"\s+", " ", t).strip()


def words_of(text: str) -> list[str]:
    return [w for w in normalize(text).split(" ") if w]


def _stem(w: str) -> str:
    for pre in ("وال", "بال", "فال", "كال", "لل", "ال"):
        if w.startswith(pre) and len(w) - len(pre) >= 2:
            return w[len(pre):]
    return w


def _edit(a: str, b: str) -> int:
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def same_word(target: str, heard: str) -> bool:
    """Equal, equal without the article, or one small slip of the speech model on a longer word."""
    if target == heard or _stem(target) == _stem(heard):
        return True
    a, b = _stem(target), _stem(heard)
    longest = max(len(a), len(b))
    return longest >= 4 and _edit(a, b) <= (1 if longest < 7 else 2)


@dataclass
class Assessment:
    score: float
    words: list[dict]
    extra: list[str]


def assess(target_text: str, spoken_text: str) -> Assessment:
    """Word alignment (Levenshtein over words). Each target word -> ok | wrong | missing."""
    t = words_of(target_text)
    s = words_of(spoken_text)
    n, m = len(t), len(s)
    # dp[i][j] = cost of aligning t[:i] with s[:j]
    dp = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        dp[i][0] = i
    for j in range(1, m + 1):
        dp[0][j] = j
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            sub = 0 if same_word(t[i - 1], s[j - 1]) else 1
            dp[i][j] = min(dp[i - 1][j - 1] + sub, dp[i - 1][j] + 1, dp[i][j - 1] + 1)
    i, j = n, m
    result: list[dict] = []
    extra: list[str] = []
    while i > 0 or j > 0:
        if i > 0 and j > 0 and dp[i][j] == dp[i - 1][j - 1] + (0 if same_word(t[i - 1], s[j - 1]) else 1):
            ok = same_word(t[i - 1], s[j - 1])
            result.append({"word": t[i - 1], "status": "ok" if ok else "wrong", "heard": s[j - 1]})
            i, j = i - 1, j - 1
        elif i > 0 and dp[i][j] == dp[i - 1][j] + 1:
            result.append({"word": t[i - 1], "status": "missing", "heard": ""})
            i -= 1
        else:
            extra.append(s[j - 1])
            j -= 1
    result.reverse()
    extra.reverse()
    ok = sum(1 for w in result if w["status"] == "ok")
    score = ok / n if n else 0.0
    if extra and n:  # saying lots of unrelated words should not give full marks
        score = max(0.0, score - 0.5 * len(extra) / n)
    return Assessment(round(score, 3), result, extra)


def feedback(score: float, lang: str = "ar") -> str:
    if lang == "en":
        return ("Excellent! You know it by heart." if score >= MEMORISED else
                "Very good, just a few words to fix." if score >= GOOD else "Let's listen once more and try again.")
    return ("ممتاز! حافظ النّص منيح 🌟" if score >= MEMORISED else
            "شاطر! ضايل كم كلمة بس، ركّز عليهم وجرّب كمان مرّة." if score >= GOOD else
            "ولا يهمك، يلّا نسمع مرّة كمان ونعيد مع بعض.")


def update_progress(db: Session, profile: StudentProfile, item: RecitationItem, score: float,
                    whole_text: bool, today: date | None = None) -> MemorizationProgress:
    today = today or date.today()
    prog = db.scalar(select(MemorizationProgress).where(MemorizationProgress.student_id == profile.id,
                                                        MemorizationProgress.item_id == item.id))
    if prog is None:
        prog = MemorizationProgress(student_id=profile.id, item_id=item.id, level=0, best_score=0, attempts=0)
        db.add(prog)
        db.flush()  # the session does not autoflush; later lookups must see this row
    prog.attempts += 1
    prog.last_score = score
    if whole_text:  # only full recitations move the memorisation level
        prog.best_score = max(prog.best_score, score)
        if score >= MEMORISED:
            prog.level = min(5, prog.level + 1)
        elif score < 0.6:
            prog.level = max(0, prog.level - 1)
        prog.next_review = today + timedelta(days=REVIEW_DAYS[prog.level] if score >= GOOD else 1)
    elif prog.next_review is None:
        prog.next_review = today + timedelta(days=1)
    return prog


def record_attempt(db: Session, profile: StudentProfile, item: RecitationItem, transcript: str,
                   line_index: int | None, lang: str = "ar") -> dict:
    target = item.lines[line_index] if line_index is not None else " ".join(item.lines)
    a = assess(target, transcript)
    attempt = RecitationAttempt(student_id=profile.id, item_id=item.id, line_index=line_index, transcript=transcript,
                                score=a.score, words=a.words)
    db.add(attempt)
    prog = update_progress(db, profile, item, a.score, whole_text=line_index is None)
    points = round(20 * a.score) if line_index is None else round(5 * a.score)
    _, new = add_points(db, profile, points)
    passport = get_or_create_passport(db, profile)
    if line_index is None and a.score >= MEMORISED and (ach := award(db, passport, "memorizer")):
        new.append(ach)
    db.commit()
    return {
        "attempt_id": attempt.id, "score": a.score, "words": a.words, "extra": a.extra, "transcript": transcript,
        "feedback": feedback(a.score, lang), "points_earned": points, "new_achievements": new,
        "progress": progress_dict(prog),
    }


def progress_dict(p: MemorizationProgress | None) -> dict:
    if p is None:
        return {"level": 0, "best_score": 0.0, "last_score": 0.0, "attempts": 0, "next_review": None, "due": True}
    return {"level": p.level, "best_score": p.best_score, "last_score": p.last_score, "attempts": p.attempts,
            "next_review": p.next_review.isoformat() if p.next_review else None,
            "due": p.next_review is None or p.next_review <= date.today()}

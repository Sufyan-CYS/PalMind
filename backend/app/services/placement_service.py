"""Placement test for students returning after an interruption (مدرسة بعد انقطاع).

For each core subject the test searches the grade levels from the enrolled grade downwards
(binary search). Each level is confirmed with 2-3 questions - pass with 2 correct, fail with
2 wrong - so a lucky guess on a 3-option question does not place a child too high.
The result is the highest grade level the student has mastered; lower-grade lessons of that
subject are then opened to the student to close the gap.
"""
from __future__ import annotations

import random
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session, object_session

from app.models import Grade, InteractiveActivity, Lesson, Question, StudentProfile, Subject
from app.models.support import PlacementResult

CORE_SUBJECTS = ["arabic", "math", "english"]
MAX_QUESTIONS = 10


@dataclass
class PlacementState:
    lo: int  # highest level known to be mastered (0 = none)
    hi: int  # highest level that may still be mastered
    level: int | None  # level being tested now (None = finished)
    asked: list[int]  # question ids already used


def _question_level(db: Session, question_id: int) -> int | None:
    row = db.execute(
        select(Grade.number).join(Subject, Subject.grade_id == Grade.id).join(Lesson, Lesson.subject_id == Subject.id)
        .join(InteractiveActivity, InteractiveActivity.lesson_id == Lesson.id)
        .join(Question, Question.activity_id == InteractiveActivity.id).where(Question.id == question_id)
    ).first()
    return row[0] if row else None


def replay(db: Session, enrolled: int, answers: list[dict]) -> tuple[PlacementState, list[dict]]:
    """Grade the answers on the server and work out where the search stands."""
    lo, hi = 0, enrolled
    level: int | None = enrolled
    graded: list[dict] = []
    at_level: list[bool] = []
    for a in answers:
        q = db.get(Question, int(a["question_id"]))
        if q is None or level is None:
            continue
        q_level = _question_level(db, q.id)
        if q_level != level:  # stale / tampered answer for another level - ignore
            continue
        correct = int(a.get("selected_index", -1)) == q.correct_index
        graded.append({"question_id": q.id, "level": level, "correct": correct})
        at_level.append(correct)
        if at_level.count(True) >= 2:
            lo = max(lo, level)
        elif at_level.count(False) >= 2:
            hi = min(hi, level - 1)
        else:
            continue
        at_level = []
        level = None if lo >= hi else (lo + hi + 1) // 2
    if len(graded) >= MAX_QUESTIONS:
        level = None
    return PlacementState(lo, hi, level, [g["question_id"] for g in graded]), graded


def pick_question(db: Session, subject_code: str, level: int, exclude: list[int], seed: int) -> Question | None:
    qs = db.scalars(
        select(Question).join(InteractiveActivity).join(Lesson).join(Subject).join(Grade)
        .where(Grade.number == level, Subject.code == subject_code, Lesson.is_published.is_(True),
               Question.id.not_in(exclude or [0]))
        .order_by(Question.difficulty, Question.id)
    ).all()
    if not qs:
        return None
    easy = [q for q in qs if q.difficulty <= 2] or qs  # placement checks the core of each level
    return random.Random(seed).choice(easy)


def latest_results(db: Session, profile: StudentProfile) -> dict[str, PlacementResult]:
    out: dict[str, PlacementResult] = {}
    for r in db.scalars(select(PlacementResult).where(PlacementResult.student_id == profile.id)
                        .order_by(PlacementResult.created_at)):
        out[r.subject_code] = r
    return out


def gap_floor(profile: StudentProfile, subject_code: str) -> int | None:
    """Lowest grade whose lessons this student may open for this subject (None = own grade only)."""
    db = object_session(profile)
    if db is None:
        return None
    r = latest_results(db, profile).get(subject_code)
    if r is None or r.placed_level >= profile.grade.number:
        return None
    return max(1, r.placed_level)


def remediation_plan(db: Session, profile: StudentProfile) -> list[dict]:
    plan = []
    own = profile.grade.number
    for code, r in latest_results(db, profile).items():
        if r.placed_level >= own:
            continue
        steps = []
        for g in range(max(1, r.placed_level + 1 if r.placed_level >= 1 else 1), own):
            subj = db.scalar(select(Subject).join(Grade).where(Grade.number == g, Subject.code == code))
            if subj:
                steps.append({"grade": g, "subject_id": subj.id, "name_ar": subj.name_ar, "name_en": subj.name_en,
                              "icon": subj.icon, "lessons": len(subj.lessons)})
        plan.append({"subject_code": code, "placed_level": r.placed_level, "enrolled_grade": own, "steps": steps})
    return plan

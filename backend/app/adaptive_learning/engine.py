"""PalMind adaptive learning engine.

1. **Skill mastery** is tracked with Bayesian Knowledge Tracing (BKT): every answer
   updates the probability that the student has mastered the question's skill.
2. **Learning path**: lessons of the student's grade are ranked into
   ``review`` (attempted but not mastered) -> ``next`` (first unstarted lesson of each
   subject) -> ``upcoming`` -> ``done``.
3. **Recommendations**: concrete next actions (review lesson, play a game for the
   weakest subject, open a virtual lab, read a book).
4. **Difficulty**: the recommended question difficulty for a lesson follows mastery.

Everything runs locally - no external AI service is required.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    AdaptiveLearningPath,
    AdaptivePathStep,
    EducationalBook,
    EducationalGame,
    InteractiveActivity,
    LearningRecommendation,
    Lesson,
    LessonProgress,
    Question,
    StudentProfile,
    StudentSkillProgress,
    Subject,
    VirtualLab,
)

# BKT parameters (documented defaults from the literature, tuned for short quizzes)
P_INIT = 0.3
P_LEARN = 0.15
P_SLIP = 0.1
P_GUESS = 0.2
MASTERY_THRESHOLD = 0.75


def bkt_update(p_known: float, correct: bool,
               learn: float = P_LEARN, slip: float = P_SLIP, guess: float = P_GUESS) -> float:
    """One Bayesian Knowledge Tracing step. Returns the new mastery probability in [0, 1]."""
    if correct:
        num = p_known * (1 - slip)
        posterior = num / (num + (1 - p_known) * guess)
    else:
        num = p_known * slip
        posterior = num / (num + (1 - p_known) * (1 - guess))
    updated = posterior + (1 - posterior) * learn
    return round(min(max(updated, 0.0), 1.0), 4)


def recommended_difficulty(mastery: float) -> int:
    if mastery < 0.45:
        return 1
    if mastery < MASTERY_THRESHOLD:
        return 2
    return 3


@dataclass
class LessonState:
    lesson: Lesson
    subject: Subject
    mastery: float
    attempted: bool
    completed: bool


def skill_mastery_map(db: Session, student_id: int) -> dict[int, float]:
    rows = db.scalars(select(StudentSkillProgress).where(StudentSkillProgress.student_id == student_id))
    return {r.skill_id: r.mastery for r in rows}


def lesson_skill_ids(db: Session, lesson_ids: list[int]) -> dict[int, set[int]]:
    out: dict[int, set[int]] = {lid: set() for lid in lesson_ids}
    if not lesson_ids:
        return out
    rows = db.execute(
        select(InteractiveActivity.lesson_id, Question.skill_id)
        .join(Question, Question.activity_id == InteractiveActivity.id)
        .where(InteractiveActivity.lesson_id.in_(lesson_ids), Question.skill_id.is_not(None))
    )
    for lesson_id, skill_id in rows:
        out[lesson_id].add(skill_id)
    return out


def lesson_mastery(db: Session, student_id: int, lesson_id: int) -> float:
    masteries = skill_mastery_map(db, student_id)
    skills = lesson_skill_ids(db, [lesson_id])[lesson_id]
    if not skills:
        return P_INIT
    return sum(masteries.get(s, P_INIT) for s in skills) / len(skills)


def _collect_states(db: Session, profile: StudentProfile) -> list[LessonState]:
    subjects = db.scalars(
        select(Subject).where(Subject.grade_id == profile.grade_id).order_by(Subject.order_index)
    ).all()
    lessons = [l for s in subjects for l in s.lessons if l.is_published]
    progress = {
        p.lesson_id: p
        for p in db.scalars(select(LessonProgress).where(LessonProgress.student_id == profile.id))
    }
    masteries = skill_mastery_map(db, profile.id)
    skills_by_lesson = lesson_skill_ids(db, [l.id for l in lessons])
    subject_by_id = {s.id: s for s in subjects}
    states = []
    for lesson in lessons:
        skills = skills_by_lesson.get(lesson.id, set())
        m = sum(masteries.get(s, P_INIT) for s in skills) / len(skills) if skills else P_INIT
        prog = progress.get(lesson.id)
        states.append(LessonState(
            lesson=lesson,
            subject=subject_by_id[lesson.subject_id],
            mastery=round(m, 3),
            attempted=prog is not None and prog.attempts > 0,
            completed=prog is not None and prog.status == "completed",
        ))
    return states


def generate_path(db: Session, profile: StudentProfile) -> AdaptiveLearningPath:
    """(Re)build the student's adaptive learning path and recommendations and persist them."""
    states = _collect_states(db, profile)

    review = sorted(
        [s for s in states if s.attempted and (not s.completed or s.mastery < MASTERY_THRESHOLD)],
        key=lambda s: s.mastery,
    )
    review_ids = {s.lesson.id for s in review}
    done = [s for s in states if s.completed and s.lesson.id not in review_ids]
    remaining = [s for s in states if not s.attempted]
    next_up: list[LessonState] = []
    seen_subjects: set[int] = set()
    for s in remaining:  # first unstarted lesson per subject, in curriculum order
        if s.subject.id not in seen_subjects:
            next_up.append(s)
            seen_subjects.add(s.subject.id)
    upcoming = [s for s in remaining if s not in next_up]

    path = db.scalar(select(AdaptiveLearningPath).where(AdaptiveLearningPath.student_id == profile.id))
    if path is None:
        path = AdaptiveLearningPath(student_id=profile.id, version=0)
        db.add(path)
    path.version += 1
    path.generated_at = datetime.now(timezone.utc)
    path.steps.clear()
    db.flush()

    ordered: list[tuple[LessonState, str, str, str]] = []
    for s in review:
        ordered.append((s, "review",
                        f"مستوى إتقانك {round(s.mastery * 100)}٪ - لنراجع هذا الدرس معًا.",
                        f"Your mastery is {round(s.mastery * 100)}% - let's review this lesson."))
    for s in next_up:
        ordered.append((s, "next", "الدرس التالي في مادة " + s.subject.name_ar + ".",
                        "Next lesson in " + s.subject.name_en + "."))
    for s in upcoming:
        ordered.append((s, "upcoming", "سيفتح بعد إنهاء الدروس السابقة.", "Unlocks after the previous lessons."))
    for s in done:
        ordered.append((s, "done", "أتقنت هذا الدرس، أحسنت!", "Mastered - well done!"))

    for i, (s, status, r_ar, r_en) in enumerate(ordered):
        path.steps.append(AdaptivePathStep(
            lesson_id=s.lesson.id, order_index=i, status=status, mastery=s.mastery,
            reason_ar=r_ar, reason_en=r_en,
        ))

    if review:
        weakest = review[0]
        path.focus_ar = f"ركّز اليوم على {weakest.subject.name_ar}: «{weakest.lesson.title_ar}»."
        path.focus_en = f"Today's focus is {weakest.subject.name_en}: \"{weakest.lesson.title_en}\"."
    elif next_up:
        path.focus_ar = f"ابدأ مغامرتك بدرس «{next_up[0].lesson.title_ar}»."
        path.focus_en = f"Start your journey with \"{next_up[0].lesson.title_en}\"."
    else:
        path.focus_ar = "أنهيت جميع دروس صفك! جرّب المختبرات والألعاب لتحافظ على مستواك."
        path.focus_en = "You finished every lesson in your grade! Keep sharp with labs and games."

    _generate_recommendations(db, profile, review, next_up)
    db.flush()
    return path


def _generate_recommendations(db: Session, profile: StudentProfile,
                              review: list[LessonState], next_up: list[LessonState]) -> None:
    db.query(LearningRecommendation).filter(
        LearningRecommendation.student_id == profile.id, LearningRecommendation.is_dismissed.is_(False)
    ).delete()
    grade_no = profile.grade.number
    recs: list[LearningRecommendation] = []

    def add(rec_type, target_type, target_id, ar, en, prio):
        recs.append(LearningRecommendation(
            student_id=profile.id, rec_type=rec_type, target_type=target_type, target_id=target_id,
            message_ar=ar, message_en=en, priority=prio,
        ))

    focus = review[0] if review else (next_up[0] if next_up else None)
    if review:
        s = review[0]
        add("review", "lesson", s.lesson.id, f"راجع درس «{s.lesson.title_ar}» لرفع إتقانك.",
            f"Review \"{s.lesson.title_en}\" to raise your mastery.", 3)
    if focus:
        game = db.scalar(select(EducationalGame).where(EducationalGame.subject_id == focus.subject.id))
        if game:
            add("game", "game", game.id, f"العب «{game.title_ar}» لتثبيت مهارات {focus.subject.name_ar}.",
                f"Play \"{game.title_en}\" to practise {focus.subject.name_en}.", 2)
    lab = db.scalar(select(VirtualLab).where(VirtualLab.min_grade <= grade_no, VirtualLab.max_grade >= grade_no))
    if lab:
        add("lab", "lab", lab.id, f"جرّب «{lab.title_ar}» في مختبر بلا مختبر.",
            f"Try \"{lab.title_en}\" in the Lab-without-a-Lab.", 1)
    if focus:
        book = db.scalar(select(EducationalBook).where(
            EducationalBook.subject_code == focus.subject.code,
            EducationalBook.min_grade <= grade_no, EducationalBook.max_grade >= grade_no))
        if book:
            add("book", "book", book.id, f"اقرأ كتاب «{book.title_ar}» ثلاثي الأبعاد.",
                f"Read the 3D book \"{book.title_en}\".", 1)
    # placement found a gap: the first lesson of the next lower-grade level comes first
    from app.services.placement_service import remediation_plan  # local import: avoids a cycle
    for item in remediation_plan(db, profile)[:2]:
        if not item["steps"]:
            continue
        step = item["steps"][0]
        first = db.scalar(select(Lesson).where(Lesson.subject_id == step["subject_id"]).order_by(Lesson.order_index))
        if first:
            add("review", "lesson", first.id, f"لنسدّ الفجوة: ابدأ بدروس {step['name_ar']} للصفّ {step['grade']}.",
                f"Close the gap: start with {step['name_en']} lessons of grade {step['grade']}.", 4)
    db.add_all(recs)

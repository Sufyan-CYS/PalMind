"""Grading quiz submissions, updating skill mastery, lesson progress and the passport."""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.adaptive_learning.engine import P_INIT, bkt_update, generate_path
from app.models import (
    AssessmentResult,
    InteractiveActivity,
    LessonProgress,
    StudentAnswer,
    StudentProfile,
    StudentSkillProgress,
)
from app.schemas.learning import AnswerFeedback, AssessmentResultOut, AssessmentSubmitIn, SkillChange
from app.services import access
from app.services.passport_service import add_points

POINTS_PER_CORRECT = 10
POINTS_LESSON_COMPLETE = 50


def submit_assessment(db: Session, profile: StudentProfile, payload: AssessmentSubmitIn) -> AssessmentResultOut:
    activity = db.get(InteractiveActivity, payload.activity_id)
    if activity is None:
        raise HTTPException(404, "Activity not found")
    access.ensure_lesson_access(profile, activity.lesson)

    # Idempotency: an offline client may retry the same submission.
    if payload.client_ref:
        existing = db.scalar(select(AssessmentResult).where(AssessmentResult.client_ref == payload.client_ref))
        if existing:
            if existing.student_id != profile.id:
                raise HTTPException(409, "client_ref already used")
            return _result_out_from_existing(db, existing)

    questions = {q.id: q for q in activity.questions}
    seen: set[int] = set()
    for a in payload.answers:
        if a.question_id not in questions:
            raise HTTPException(422, f"Question {a.question_id} does not belong to this activity")
        if a.question_id in seen:
            raise HTTPException(422, f"Duplicate answer for question {a.question_id}")
        seen.add(a.question_id)
        if a.selected_index >= len(questions[a.question_id].options):
            raise HTTPException(422, f"Invalid option for question {a.question_id}")

    result = AssessmentResult(
        student_id=profile.id, activity_id=activity.id, lesson_id=activity.lesson_id,
        score=0, total=len(questions), percent=0, client_ref=payload.client_ref,
    )
    db.add(result)
    db.flush()

    skill_rows: dict[int, StudentSkillProgress] = {}
    before: dict[int, float] = {}
    feedback: list[AnswerFeedback] = []
    score = 0
    for a in payload.answers:
        q = questions[a.question_id]
        correct = a.selected_index == q.correct_index
        score += int(correct)
        db.add(StudentAnswer(student_id=profile.id, question_id=q.id, result_id=result.id,
                             selected_index=a.selected_index, is_correct=correct, time_ms=a.time_ms))
        feedback.append(AnswerFeedback(question_id=q.id, selected_index=a.selected_index,
                                       correct_index=q.correct_index, is_correct=correct,
                                       explanation_ar=q.explanation_ar, explanation_en=q.explanation_en))
        if q.skill_id:
            row = skill_rows.get(q.skill_id) or db.scalar(select(StudentSkillProgress).where(
                StudentSkillProgress.student_id == profile.id, StudentSkillProgress.skill_id == q.skill_id))
            if row is None:
                row = StudentSkillProgress(student_id=profile.id, skill_id=q.skill_id, mastery=P_INIT,
                                           attempts=0, correct=0)
                db.add(row)
            skill_rows[q.skill_id] = row
            before.setdefault(q.skill_id, row.mastery)
            row.mastery = bkt_update(row.mastery, correct)
            row.attempts += 1
            row.correct += int(correct)

    result.score = score
    result.percent = round(100 * score / max(result.total, 1), 1)
    result.passed = result.percent >= activity.pass_percent

    # lesson progress
    prog = db.scalar(select(LessonProgress).where(LessonProgress.student_id == profile.id,
                                                  LessonProgress.lesson_id == activity.lesson_id))
    if prog is None:
        prog = LessonProgress(student_id=profile.id, lesson_id=activity.lesson_id, attempts=0, best_percent=0)
        db.add(prog)
    prog.attempts += 1
    prog.best_percent = max(prog.best_percent, result.percent)
    newly_completed = False
    if result.passed and prog.status != "completed":
        prog.status = "completed"
        prog.completed_at = datetime.now(timezone.utc)
        newly_completed = True

    points = score * POINTS_PER_CORRECT + (POINTS_LESSON_COMPLETE if newly_completed else 0)
    _, new_ach = add_points(db, profile, points, lesson_completed=newly_completed,
                            perfect=score == result.total and result.total > 0)
    db.flush()
    generate_path(db, profile)
    db.commit()

    skills = [SkillChange(skill_id=sid, name_ar=r.skill.name_ar, name_en=r.skill.name_en,
                          before=before[sid], after=r.mastery) for sid, r in skill_rows.items()]
    return AssessmentResultOut(result_id=result.id, score=score, total=result.total, percent=result.percent,
                               passed=result.passed, points_earned=points, answers=feedback, skills=skills,
                               new_achievements=new_ach)


def _result_out_from_existing(db: Session, r: AssessmentResult) -> AssessmentResultOut:
    activity = db.get(InteractiveActivity, r.activity_id)
    qmap = {q.id: q for q in activity.questions}
    answers = [AnswerFeedback(question_id=a.question_id, selected_index=a.selected_index,
                              correct_index=qmap[a.question_id].correct_index, is_correct=a.is_correct,
                              explanation_ar=qmap[a.question_id].explanation_ar,
                              explanation_en=qmap[a.question_id].explanation_en) for a in r.answers]
    return AssessmentResultOut(result_id=r.id, score=r.score, total=r.total, percent=r.percent, passed=r.passed,
                               points_earned=0, answers=answers, skills=[], new_achievements=[])

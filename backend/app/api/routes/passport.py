"""Learning passport, smart mentor and student feedback."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import require_student
from app.database.session import get_db
from app.models import (
    LearningFeedback,
    Lesson,
    LessonProgress,
    MentorMessage,
    Question,
    StudentAnswer,
    StudentProfile,
    Subject,
)
from app.schemas.learning import (
    AchievementOut,
    FeedbackIn,
    FeedbackOut,
    MentorAskIn,
    MentorExplainIn,
    MentorMessageOut,
    MentorReplyOut,
    PassportOut,
)
from app.services import access, mentor_service
from app.services.passport_service import POINTS_PER_LEVEL, award, get_or_create_passport

router = APIRouter(prefix="/api", tags=["Passport, Mentor & Feedback"])


@router.get("/passport", response_model=PassportOut, summary="My learning passport (جواز العودة إلى التعلم)")
def passport(profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    p = get_or_create_passport(db, profile)
    db.commit()
    # one stamp per subject: stamped when every lesson of the subject is completed
    completed = set(db.scalars(select(LessonProgress.lesson_id).where(
        LessonProgress.student_id == profile.id, LessonProgress.status == "completed")))
    stamps = []
    for s in db.scalars(select(Subject).where(Subject.grade_id == profile.grade_id).order_by(Subject.order_index)):
        ids = {l.id for l in s.lessons if l.is_published}
        done = len(ids & completed)
        stamps.append({"subject_id": s.id, "name_ar": s.name_ar, "name_en": s.name_en, "icon": s.icon,
                       "color": s.color, "done": done, "total": len(ids), "stamped": bool(ids) and done == len(ids)})
    return PassportOut(
        passport_number=p.passport_number, level=p.level, points=p.points,
        next_level_points=p.level * POINTS_PER_LEVEL, lessons_completed=p.lessons_completed,
        labs_completed=p.labs_completed, games_played=p.games_played, streak_days=p.streak_days,
        last_activity_date=p.last_activity_date, issued_at=p.issued_at,
        student_name=profile.user.display_name, grade_name_ar=profile.grade.name_ar,
        grade_name_en=profile.grade.name_en, avatar_emoji=profile.avatar.emoji,
        achievements=[AchievementOut.model_validate(a) for a in p.achievements], stamps=stamps)


@router.get("/passport/achievements", response_model=list[AchievementOut], summary="My achievements")
def achievements(profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    p = get_or_create_passport(db, profile)
    db.commit()
    return p.achievements


@router.get("/mentor/messages", response_model=list[MentorMessageOut], summary="My mentor conversation")
def mentor_history(profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    rows = db.scalars(select(MentorMessage).where(MentorMessage.student_id == profile.id)
                      .order_by(MentorMessage.id.desc()).limit(50)).all()
    return list(reversed(rows))


@router.post("/mentor/ask", response_model=MentorReplyOut, summary="Ask the offline smart mentor")
def mentor_ask(payload: MentorAskIn, profile: StudentProfile = Depends(require_student),
               db: Session = Depends(get_db)):
    q, r = mentor_service.ask(db, profile, payload.message, payload.language)
    return MentorReplyOut(question=MentorMessageOut.model_validate(q), reply=MentorMessageOut.model_validate(r))


@router.post("/mentor/explain", summary="Explain a quiz answer with the local AI (only after answering)")
def mentor_explain(payload: MentorExplainIn, profile: StudentProfile = Depends(require_student),
                   db: Session = Depends(get_db)):
    question = db.get(Question, payload.question_id)
    if question is None:
        raise HTTPException(404, "Question not found")
    access.ensure_lesson_access(profile, question.activity.lesson)
    answer = db.scalar(select(StudentAnswer).where(StudentAnswer.student_id == profile.id,
                                                   StudentAnswer.question_id == question.id)
                       .order_by(StudentAnswer.id.desc()))
    if answer is None:  # an explanation reveals the answer, so only after the student has answered
        raise HTTPException(403, "Answer the question first")
    text, engine = mentor_service.explain_mistake(db, profile, question, answer.selected_index, payload.language)
    db.add(MentorMessage(student_id=profile.id, sender="mentor", text=text,
                         meta={"intent": "explain_mistake", "engine": engine, "question_id": question.id}))
    db.commit()
    return {"text": text, "engine": engine}


@router.post("/feedback", response_model=FeedbackOut, status_code=201, summary="Rate a lesson / give feedback")
def give_feedback(payload: FeedbackIn, profile: StudentProfile = Depends(require_student),
                  db: Session = Depends(get_db)):
    if payload.lesson_id is not None:
        lesson = db.get(Lesson, payload.lesson_id)
        if lesson is None:
            raise HTTPException(404, "Lesson not found")
        access.ensure_lesson_access(profile, lesson)
    fb = LearningFeedback(student_id=profile.id, lesson_id=payload.lesson_id, rating=payload.rating,
                          comment=payload.comment.strip())
    db.add(fb)
    award(db, get_or_create_passport(db, profile), "feedback_giver")
    db.commit()
    return fb

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.dependencies import require_student
from app.database.session import get_db
from app.models import (
    AssessmentResult,
    Avatar,
    LearningSkill,
    LessonProgress,
    StudentProfile,
    StudentSkillProgress,
    Subject,
)
from app.schemas.auth import SessionUser
from app.schemas.learning import ProgressOut, ResultSummary, SkillProgressOut, StudentMeUpdate, SubjectProgress
from app.services.auth_service import session_user

router = APIRouter(prefix="/api/students", tags=["Students"])


@router.get("/me", response_model=SessionUser, summary="My student profile")
def get_me(profile: StudentProfile = Depends(require_student)):
    return session_user(profile.user)


@router.put("/me", response_model=SessionUser, summary="Update my display name, language or avatar look")
def update_me(payload: StudentMeUpdate, profile: StudentProfile = Depends(require_student),
              db: Session = Depends(get_db)):
    user = profile.user
    if payload.display_name is not None:
        user.display_name = payload.display_name.strip()
    if payload.preferred_language is not None:
        user.preferred_language = payload.preferred_language
    if payload.avatar_id is not None:
        # The avatar is part of the login secret, so only an admin may change it.
        if payload.avatar_id != profile.avatar_id:
            raise HTTPException(403, "Ask your teacher/admin to change your login avatar")
    db.commit()
    return session_user(user)


def build_progress(db: Session, profile: StudentProfile) -> ProgressOut:
    subjects = db.scalars(select(Subject).where(Subject.grade_id == profile.grade_id)
                          .order_by(Subject.order_index)).all()
    completed = set(db.scalars(select(LessonProgress.lesson_id).where(
        LessonProgress.student_id == profile.id, LessonProgress.status == "completed")))
    skill_rows = db.execute(
        select(StudentSkillProgress, LearningSkill)
        .join(LearningSkill, LearningSkill.id == StudentSkillProgress.skill_id)
        .where(StudentSkillProgress.student_id == profile.id)
    ).all()
    skills = [SkillProgressOut(skill_id=sk.id, code=sk.code, name_ar=sk.name_ar, name_en=sk.name_en,
                               subject_id=sk.subject_id, mastery=sp.mastery, attempts=sp.attempts,
                               correct=sp.correct) for sp, sk in skill_rows]
    subj_out = []
    total_lessons = 0
    for s in subjects:
        ids = [l.id for l in s.lessons if l.is_published]
        total_lessons += len(ids)
        vals = [k.mastery for k in skills if k.subject_id == s.id]
        subj_out.append(SubjectProgress(
            subject_id=s.id, name_ar=s.name_ar, name_en=s.name_en, icon=s.icon, color=s.color,
            lessons_total=len(ids), lessons_completed=len(completed & set(ids)),
            mastery=round(sum(vals) / len(vals), 3) if vals else 0))
    avg = db.scalar(select(func.avg(AssessmentResult.percent)).where(AssessmentResult.student_id == profile.id)) or 0
    recent = db.scalars(select(AssessmentResult).where(AssessmentResult.student_id == profile.id)
                        .order_by(AssessmentResult.created_at.desc()).limit(10)).all()
    return ProgressOut(lessons_completed=len(completed), lessons_total=total_lessons,
                       average_percent=round(float(avg), 1), subjects=subj_out, skills=skills,
                       recent_results=[ResultSummary.model_validate(r) for r in recent])


@router.get("/me/progress", response_model=ProgressOut, summary="My progress per subject and skill")
def my_progress(profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    return build_progress(db, profile)


@router.get("/avatars", summary="Avatar gallery (for display)", include_in_schema=False)
def avatars(db: Session = Depends(get_db), _: StudentProfile = Depends(require_student)):
    return db.scalars(select(Avatar)).all()

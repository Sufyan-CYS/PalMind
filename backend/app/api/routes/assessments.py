from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.adaptive_learning.engine import generate_path
from app.auth.dependencies import require_student
from app.database.session import get_db
from app.models import AdaptiveLearningPath, AssessmentResult, LearningRecommendation, Lesson, StudentProfile
from app.schemas.catalog import LessonBrief
from app.schemas.learning import (
    AssessmentResultOut,
    AssessmentSubmitIn,
    PathOut,
    PathStepOut,
    RecommendationOut,
    ResultSummary,
)
from app.services.assessment_service import submit_assessment

router = APIRouter(prefix="/api", tags=["Assessments & Adaptive Learning"])


@router.post("/assessments/submit", response_model=AssessmentResultOut,
             summary="Submit quiz answers: graded on the server, updates mastery, path and passport")
def submit(payload: AssessmentSubmitIn, profile: StudentProfile = Depends(require_student),
           db: Session = Depends(get_db)):
    return submit_assessment(db, profile, payload)


@router.get("/assessments/results", response_model=list[ResultSummary], summary="My assessment history")
def results(lesson_id: int | None = None, profile: StudentProfile = Depends(require_student),
            db: Session = Depends(get_db)):
    stmt = select(AssessmentResult).where(AssessmentResult.student_id == profile.id)
    if lesson_id is not None:
        stmt = stmt.where(AssessmentResult.lesson_id == lesson_id)
    return db.scalars(stmt.order_by(AssessmentResult.created_at.desc()).limit(100)).all()


def _path_out(db: Session, path: AdaptiveLearningPath, profile: StudentProfile) -> PathOut:
    steps = []
    for s in path.steps:
        lesson: Lesson = s.lesson
        steps.append(PathStepOut(
            order_index=s.order_index, status=s.status, mastery=s.mastery, reason_ar=s.reason_ar,
            reason_en=s.reason_en, lesson=LessonBrief.model_validate(lesson),
            subject_name_ar=lesson.subject.name_ar, subject_name_en=lesson.subject.name_en,
            subject_icon=lesson.subject.icon))
    recs = db.scalars(select(LearningRecommendation).where(
        LearningRecommendation.student_id == profile.id, LearningRecommendation.is_dismissed.is_(False))
        .order_by(LearningRecommendation.priority.desc())).all()
    return PathOut(version=path.version, generated_at=path.generated_at, focus_ar=path.focus_ar,
                   focus_en=path.focus_en, steps=steps,
                   recommendations=[RecommendationOut.model_validate(r) for r in recs])


@router.get("/adaptive-learning/path", response_model=PathOut, summary="My personalised learning path")
def get_path(profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    path = db.scalar(select(AdaptiveLearningPath).where(AdaptiveLearningPath.student_id == profile.id))
    if path is None:
        path = generate_path(db, profile)
        db.commit()
    return _path_out(db, path, profile)


@router.post("/adaptive-learning/update", response_model=PathOut, summary="Recompute my learning path now")
def update_path(profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    path = generate_path(db, profile)
    db.commit()
    return _path_out(db, path, profile)


@router.post("/adaptive-learning/recommendations/{rec_id}/dismiss", status_code=204,
             summary="Hide a recommendation")
def dismiss(rec_id: int, profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    rec = db.get(LearningRecommendation, rec_id)
    if rec and rec.student_id == profile.id:
        rec.is_dismissed = True
        db.commit()

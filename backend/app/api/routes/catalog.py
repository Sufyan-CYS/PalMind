"""Grades (city buildings), subjects, lessons and lesson activities."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.adaptive_learning.engine import lesson_mastery, recommended_difficulty
from app.auth.dependencies import get_current_user
from app.database.session import get_db
from app.models import (
    Grade,
    LearningSkill,
    Lesson,
    LessonProgress,
    StudentProfile,
    StudentSkillProgress,
    Subject,
    User,
)
from app.schemas.catalog import (
    ActivityOut,
    GradeOut,
    LessonBrief,
    LessonDetail,
    QuestionPublic,
    SubjectWithStats,
)
from app.services import access

router = APIRouter(prefix="/api", tags=["Subjects & Lessons"])


def profile_of(user: User) -> StudentProfile | None:
    """Student profile for students, ``None`` for admins (who may see everything)."""
    return user.student_profile if user.role == "student" else None


@router.get("/grades", response_model=list[GradeOut], summary="All grades (each is a building in the city)")
def list_grades(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return db.scalars(select(Grade).order_by(Grade.number)).all()


@router.get("/subjects", response_model=list[SubjectWithStats], summary="Subjects of a grade")
def list_subjects(grade_id: int | None = None, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    profile = profile_of(user)
    if profile is not None:
        if grade_id is not None and grade_id != profile.grade_id:
            raise HTTPException(403, "This grade is not yours")
        grade_id = profile.grade_id
    stmt = select(Subject).order_by(Subject.grade_id, Subject.order_index)
    if grade_id is not None:
        stmt = stmt.where(Subject.grade_id == grade_id)
    subjects = db.scalars(stmt).all()
    done: set[int] = set()
    by_subject: dict[int, list[float]] = {}
    if profile is not None:
        done = set(db.scalars(select(LessonProgress.lesson_id).where(
            LessonProgress.student_id == profile.id, LessonProgress.status == "completed")))
        rows = db.execute(
            select(LearningSkill.subject_id, StudentSkillProgress.mastery)
            .join(StudentSkillProgress, StudentSkillProgress.skill_id == LearningSkill.id)
            .where(StudentSkillProgress.student_id == profile.id))
        for subject_id, mastery in rows:
            by_subject.setdefault(subject_id, []).append(mastery)
    out = []
    for s in subjects:
        lessons = [l for l in s.lessons if l.is_published or profile is None]
        skill_vals = by_subject.get(s.id, [])
        out.append(SubjectWithStats(
            **{k: getattr(s, k) for k in SubjectWithStats.model_fields if hasattr(s, k)},
            lessons_count=len(lessons),
            completed_count=sum(1 for l in lessons if l.id in done),
            mastery=round(sum(skill_vals) / len(skill_vals), 3) if skill_vals else 0,
        ))
    return out


@router.get("/subjects/{subject_id}", response_model=SubjectWithStats, summary="One subject")
def get_subject(subject_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    subject = db.get(Subject, subject_id)
    if subject is None:
        raise HTTPException(404, "Subject not found")
    access.ensure_subject_access(profile_of(user), subject)
    return SubjectWithStats.model_validate(subject).model_copy(update={"lessons_count": len(subject.lessons)})


@router.get("/subjects/{subject_id}/lessons", response_model=list[LessonBrief], summary="Lessons of a subject")
def subject_lessons(subject_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    subject = db.get(Subject, subject_id)
    if subject is None:
        raise HTTPException(404, "Subject not found")
    profile = profile_of(user)
    access.ensure_subject_access(profile, subject)
    progress = {}
    if profile is not None:
        progress = {p.lesson_id: p for p in db.scalars(
            select(LessonProgress).where(LessonProgress.student_id == profile.id))}
    out = []
    for lesson in subject.lessons:
        if profile is not None and not lesson.is_published:
            continue
        p = progress.get(lesson.id)
        out.append(LessonBrief.model_validate(lesson).model_copy(update={
            "status": p.status if p else "new", "best_percent": p.best_percent if p else None}))
    return out


@router.get("/lessons/{lesson_id}", response_model=LessonDetail, summary="Lesson content and videos")
def get_lesson(lesson_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    lesson = db.get(Lesson, lesson_id)
    if lesson is None:
        raise HTTPException(404, "Lesson not found")
    profile = profile_of(user)
    access.ensure_lesson_access(profile, lesson)
    status, best = None, None
    if profile is not None:
        p = db.scalar(select(LessonProgress).where(LessonProgress.student_id == profile.id,
                                                   LessonProgress.lesson_id == lesson.id))
        if p is None:  # opening a lesson starts it
            p = LessonProgress(student_id=profile.id, lesson_id=lesson.id, status="in_progress", attempts=0)
            db.add(p)
            db.commit()
        status, best = p.status, p.best_percent
    detail = LessonDetail.model_validate(lesson)
    return detail.model_copy(update={"status": status, "best_percent": best})


@router.get("/lessons/{lesson_id}/activities", response_model=list[ActivityOut],
            summary="Interactive activities (questions without answers, ordered by adaptive difficulty)")
def lesson_activities(lesson_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    lesson = db.get(Lesson, lesson_id)
    if lesson is None:
        raise HTTPException(404, "Lesson not found")
    profile = profile_of(user)
    access.ensure_lesson_access(profile, lesson)
    target = recommended_difficulty(lesson_mastery(db, profile.id, lesson.id)) if profile else 1
    out = []
    for act in lesson.activities:
        # adaptive ordering: questions closest to the recommended difficulty come first
        qs = sorted(act.questions, key=lambda q: (abs(q.difficulty - target), q.difficulty, q.id))
        out.append(ActivityOut(
            id=act.id, lesson_id=act.lesson_id, title_ar=act.title_ar, title_en=act.title_en,
            activity_type=act.activity_type, instructions_ar=act.instructions_ar,
            instructions_en=act.instructions_en, pass_percent=act.pass_percent,
            recommended_difficulty=target,
            questions=[QuestionPublic.model_validate(q) for q in qs],
        ))
    return out

"""Admin: dashboard analytics, student management, audit logs, settings, media upload."""
from __future__ import annotations

import re
import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.routes.students import build_progress
from app.auth.dependencies import require_admin
from app.core.config import MEDIA_DIR, settings
from app.core.security import hash_secret, symbols_to_secret
from app.database.session import get_db
from app.models import (
    AdminActivityLog,
    AssessmentResult,
    Avatar,
    AvatarAuthentication,
    EducationalBook,
    EducationalGame,
    Grade,
    LearningFeedback,
    LearningPassport,
    LearningSkill,
    Lesson,
    LessonProgress,
    Question,
    StudentProfile,
    StudentSkillProgress,
    Subject,
    SystemSetting,
    User,
    VirtualLab,
)
from app.schemas.admin import (
    DashboardOut,
    LogOut,
    SettingOut,
    SettingUpdate,
    StudentAdminOut,
    StudentCreate,
    StudentUpdate,
)
from app.schemas.learning import ProgressOut
from app.services.admin_log import log_admin
from app.services.auth_service import _aware
from app.services.passport_service import get_or_create_passport

router = APIRouter(prefix="/api/admin", tags=["Admin"])


# ---------------- dashboard ----------------
@router.get("/dashboard", response_model=DashboardOut, summary="Aggregated analytics for the admin dashboard")
def dashboard(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    count = lambda model: db.scalar(select(func.count()).select_from(model)) or 0  # noqa: E731
    totals = {
        "students": db.scalar(select(func.count()).select_from(User).where(User.role == "student")) or 0,
        "grades": count(Grade), "subjects": count(Subject), "lessons": count(Lesson),
        "questions": count(Question), "games": count(EducationalGame), "labs": count(VirtualLab),
        "books": count(EducationalBook), "assessments": count(AssessmentResult),
        "completed_lessons": db.scalar(select(func.count()).select_from(LessonProgress)
                                       .where(LessonProgress.status == "completed")) or 0,
    }
    avg = db.scalar(select(func.avg(AssessmentResult.percent))) or 0

    since = datetime.now(timezone.utc) - timedelta(days=6)
    per_day: dict[str, list[float]] = {}
    for created, pct in db.execute(select(AssessmentResult.created_at, AssessmentResult.percent)
                                   .where(AssessmentResult.created_at >= since)):
        per_day.setdefault(_aware(created).date().isoformat(), []).append(pct)
    days = []
    for i in range(6, -1, -1):
        d = (date.today() - timedelta(days=i)).isoformat()
        vals = per_day.get(d, [])
        days.append({"date": d, "attempts": len(vals), "average": round(sum(vals) / len(vals), 1) if vals else 0})

    per_grade = [
        {"grade_id": g.id, "number": g.number, "name_ar": g.name_ar, "name_en": g.name_en, "students": n}
        for g, n in db.execute(
            select(Grade, func.count(StudentProfile.id)).outerjoin(StudentProfile, StudentProfile.grade_id == Grade.id)
            .group_by(Grade.id).order_by(Grade.number))
    ]
    weakest = [
        {"skill_id": sk.id, "name_ar": sk.name_ar, "name_en": sk.name_en, "mastery": round(m, 3), "students": n}
        for sk, m, n in db.execute(
            select(LearningSkill, func.avg(StudentSkillProgress.mastery), func.count(StudentSkillProgress.id))
            .join(StudentSkillProgress, StudentSkillProgress.skill_id == LearningSkill.id)
            .group_by(LearningSkill.id).order_by(func.avg(StudentSkillProgress.mastery)).limit(6))
    ]
    top = [
        {"name": u.display_name, "username": u.username, "points": p.points, "level": p.level}
        for p, u in db.execute(
            select(LearningPassport, User).join(StudentProfile, StudentProfile.id == LearningPassport.student_id)
            .join(User, User.id == StudentProfile.user_id).order_by(LearningPassport.points.desc()).limit(5))
    ]
    feedback = [
        {"id": f.id, "rating": f.rating, "comment": f.comment, "lesson": l.title_ar if l else None,
         "student": u.display_name, "created_at": f.created_at.isoformat()}
        for f, l, u in db.execute(
            select(LearningFeedback, Lesson, User).outerjoin(Lesson, Lesson.id == LearningFeedback.lesson_id)
            .join(StudentProfile, StudentProfile.id == LearningFeedback.student_id)
            .join(User, User.id == StudentProfile.user_id)
            .order_by(LearningFeedback.created_at.desc()).limit(6))
    ]
    logs = db.scalars(select(AdminActivityLog).order_by(AdminActivityLog.created_at.desc()).limit(8)).all()
    return DashboardOut(totals=totals, average_percent=round(float(avg), 1), activity_last_7_days=days,
                        students_per_grade=per_grade, weakest_skills=weakest, top_students=top,
                        recent_feedback=feedback, recent_logs=[LogOut.model_validate(l) for l in logs])


# ---------------- students ----------------
def _student_out(db: Session, user: User) -> StudentAdminOut:
    p = user.student_profile
    passport = db.scalar(select(LearningPassport).where(LearningPassport.student_id == p.id))
    avg = db.scalar(select(func.avg(AssessmentResult.percent)).where(AssessmentResult.student_id == p.id)) or 0
    locked = _aware(user.locked_until)
    return StudentAdminOut(
        id=user.id, profile_id=p.id, username=user.username, display_name=user.display_name,
        is_active=user.is_active, locked=bool(locked and locked > datetime.now(timezone.utc)),
        grade_id=p.grade_id, grade_number=p.grade.number, avatar_id=p.avatar_id, avatar_emoji=p.avatar.emoji,
        school_name=p.school_name, created_at=user.created_at, last_login_at=user.last_login_at,
        points=passport.points if passport else 0, level=passport.level if passport else 1,
        lessons_completed=passport.lessons_completed if passport else 0, average_percent=round(float(avg), 1))


def _get_student_user(db: Session, user_id: int) -> User:
    user = db.get(User, user_id)
    if user is None or user.role != "student" or user.student_profile is None:
        raise HTTPException(404, "Student not found")
    return user


def _validate_refs(db: Session, grade_id: int | None, avatar_id: int | None) -> None:
    if grade_id is not None and db.get(Grade, grade_id) is None:
        raise HTTPException(422, "Unknown grade_id")
    if avatar_id is not None and db.get(Avatar, avatar_id) is None:
        raise HTTPException(422, "Unknown avatar_id")


@router.get("/students", response_model=list[StudentAdminOut], summary="List / search students")
def list_students(q: str | None = None, grade_id: int | None = None, db: Session = Depends(get_db),
                  _: User = Depends(require_admin)):
    stmt = select(User).join(StudentProfile).where(User.role == "student")
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(User.username.ilike(like), User.display_name.ilike(like)))
    if grade_id:
        stmt = stmt.where(StudentProfile.grade_id == grade_id)
    return [_student_out(db, u) for u in db.scalars(stmt.order_by(User.id)).all()]


@router.post("/students", response_model=StudentAdminOut, status_code=201, summary="Create a student account")
def create_student(payload: StudentCreate, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    _validate_refs(db, payload.grade_id, payload.avatar_id)
    if db.scalar(select(User.id).where(User.username == payload.username)):
        raise HTTPException(409, "Username already exists")
    user = User(username=payload.username, display_name=payload.display_name.strip(), role="student",
                preferred_language=payload.preferred_language)
    user.student_profile = StudentProfile(grade_id=payload.grade_id, avatar_id=payload.avatar_id,
                                          school_name=payload.school_name)
    user.avatar_auth = AvatarAuthentication(avatar_id=payload.avatar_id,
                                            secret_hash=hash_secret(symbols_to_secret(payload.symbols)))
    db.add(user)
    db.flush()
    get_or_create_passport(db, user.student_profile)
    log_admin(db, admin, "create", "student", user.id, {"username": user.username})
    db.commit()
    return _student_out(db, user)


@router.get("/students/{user_id}", response_model=StudentAdminOut, summary="One student")
def get_student(user_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return _student_out(db, _get_student_user(db, user_id))


@router.get("/students/{user_id}/progress", response_model=ProgressOut, summary="A student's detailed progress")
def student_progress(user_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return build_progress(db, _get_student_user(db, user_id).student_profile)


@router.put("/students/{user_id}", response_model=StudentAdminOut, summary="Update / reset / unlock a student")
def update_student(user_id: int, payload: StudentUpdate, db: Session = Depends(get_db),
                   admin: User = Depends(require_admin)):
    user = _get_student_user(db, user_id)
    _validate_refs(db, payload.grade_id, payload.avatar_id)
    p = user.student_profile
    changed = payload.model_dump(exclude_unset=True, exclude={"symbols"})
    if payload.display_name is not None:
        user.display_name = payload.display_name.strip()
    if payload.grade_id is not None:
        p.grade_id = payload.grade_id
    if payload.school_name is not None:
        p.school_name = payload.school_name
    if payload.is_active is not None:
        user.is_active = payload.is_active
    if payload.avatar_id is not None:
        p.avatar_id = payload.avatar_id
        user.avatar_auth.avatar_id = payload.avatar_id
    if payload.symbols is not None:
        user.avatar_auth.secret_hash = hash_secret(symbols_to_secret(payload.symbols))
        changed["symbols"] = "reset"
    if payload.unlock:
        user.locked_until = None
        user.failed_login_attempts = 0
    log_admin(db, admin, "update", "student", user.id, changed)
    db.commit()
    db.refresh(user)
    return _student_out(db, user)


@router.delete("/students/{user_id}", status_code=204, summary="Delete a student and all their data")
def delete_student(user_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    user = _get_student_user(db, user_id)
    log_admin(db, admin, "delete", "student", user.id, {"username": user.username})
    db.delete(user)
    db.commit()


# ---------------- logs, feedback, settings ----------------
@router.get("/logs", response_model=list[LogOut], summary="Admin audit log")
def logs(limit: int = 100, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return db.scalars(select(AdminActivityLog).order_by(AdminActivityLog.created_at.desc())
                      .limit(min(max(limit, 1), 500))).all()


@router.get("/settings", response_model=list[SettingOut], summary="System settings")
def get_settings(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return db.scalars(select(SystemSetting).order_by(SystemSetting.key)).all()


@router.put("/settings/{key}", response_model=SettingOut, summary="Change a system setting")
def put_setting(key: str, payload: SettingUpdate, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    row = db.scalar(select(SystemSetting).where(SystemSetting.key == key))
    if row is None:
        raise HTTPException(404, "Unknown setting")
    old = row.value
    row.value = payload.value
    log_admin(db, admin, "update", "setting", row.id, {"key": key, "from": old, "to": payload.value})
    db.commit()
    return row


ALLOWED_MEDIA = {".mp4", ".webm", ".ogg", ".png", ".jpg", ".jpeg", ".webp", ".svg", ".pdf"}


@router.post("/media", summary="Upload a local media file (video/image) for lessons")
async def upload_media(file: UploadFile = File(...), db: Session = Depends(get_db),
                       admin: User = Depends(require_admin)):
    name = file.filename or "file"
    ext = ("." + name.rsplit(".", 1)[-1].lower()) if "." in name else ""
    if ext not in ALLOWED_MEDIA:
        raise HTTPException(422, f"File type not allowed: {ext}")
    safe = re.sub(r"[^a-zA-Z0-9_-]", "_", name.rsplit(".", 1)[0])[:40]
    stored = f"{safe}-{uuid.uuid4().hex[:8]}{ext}"
    MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    max_bytes = settings.max_upload_mb * 1024 * 1024
    size = 0
    with open(MEDIA_DIR / stored, "wb") as out:
        while chunk := await file.read(1024 * 1024):
            size += len(chunk)
            if size > max_bytes:
                out.close()
                (MEDIA_DIR / stored).unlink(missing_ok=True)
                raise HTTPException(413, "File too large")
            out.write(chunk)
    log_admin(db, admin, "upload", "media", None, {"file": stored, "bytes": size})
    db.commit()
    return {"file_path": f"/media/{stored}", "bytes": size}


@router.get("/feedback", summary="All student feedback")
def all_feedback(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    rows = db.execute(
        select(LearningFeedback, Lesson, User).outerjoin(Lesson, Lesson.id == LearningFeedback.lesson_id)
        .join(StudentProfile, StudentProfile.id == LearningFeedback.student_id)
        .join(User, User.id == StudentProfile.user_id).order_by(LearningFeedback.created_at.desc()).limit(200))
    return [{"id": f.id, "rating": f.rating, "comment": f.comment, "lesson_id": f.lesson_id,
             "lesson": l.title_ar if l else None, "student": u.display_name,
             "created_at": f.created_at.isoformat()} for f, l, u in rows]

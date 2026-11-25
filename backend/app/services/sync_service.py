"""Offline sync between PalMind servers by USB file (no internet needed).

A school can run several small servers (one per classroom, a teacher laptop, a Raspberry Pi
in a shelter). ``export`` writes the students and their progress into one JSON file;
``merge`` reads it on another server. Content rows are matched by stable keys (skill code,
grade+subject+lesson title, recitation title) so database ids may differ between servers.
Merging is idempotent: importing the same file twice changes nothing.
"""
from __future__ import annotations

import hashlib
import json
from datetime import date, datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Avatar,
    AvatarAuthentication,
    Grade,
    LearningSkill,
    Lesson,
    LessonProgress,
    PassportAchievement,
    StudentProfile,
    StudentSkillProgress,
    Subject,
    User,
)
from app.models.recitation import MemorizationProgress, RecitationItem
from app.models.support import PlacementResult, WellbeingCheckin
from app.services import passport_service
from app.services.passport_service import get_or_create_passport

FORMAT = "palmind-sync"
VERSION = 1
MOODS = ("happy", "calm", "tired", "sad", "angry", "worried")


def _lesson_key(lesson: Lesson) -> str:
    return f"{lesson.subject.grade.number}|{lesson.subject.code}|{lesson.title_ar}"


def _item_key(item: RecitationItem) -> str:
    return f"{item.subject.grade.number}|{item.subject.code}|{item.title}"


def checksum(students: list[dict]) -> str:
    return hashlib.sha256(json.dumps(students, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()


def _student_dict(db: Session, p: StudentProfile, u: User) -> dict[str, Any]:
    passport = get_or_create_passport(db, p)
    return {
        "username": u.username, "display_name": u.display_name, "grade": p.grade.number,
        "avatar": p.avatar.code, "secret_hash": u.avatar_auth.secret_hash if u.avatar_auth else None,
        "school_name": p.school_name,
        "passport": {"points": passport.points, "lessons_completed": passport.lessons_completed,
                     "labs_completed": passport.labs_completed, "games_played": passport.games_played,
                     "streak_days": passport.streak_days,
                     "achievements": [{"code": a.code, "title_ar": a.title_ar, "title_en": a.title_en, "icon": a.icon}
                                      for a in passport.achievements]},
        "lessons": [{"key": _lesson_key(lp.lesson), "status": lp.status, "best_percent": lp.best_percent,
                     "attempts": lp.attempts}
                    for lp in db.scalars(select(LessonProgress).where(LessonProgress.student_id == p.id))],
        "skills": [{"code": sp.skill.code, "mastery": sp.mastery, "attempts": sp.attempts, "correct": sp.correct}
                   for sp in db.scalars(select(StudentSkillProgress).where(StudentSkillProgress.student_id == p.id))],
        "memorization": [{"key": _item_key(db.get(RecitationItem, m.item_id)), "level": m.level,
                          "best_score": m.best_score, "last_score": m.last_score, "attempts": m.attempts,
                          "next_review": m.next_review.isoformat() if m.next_review else None}
                         for m in db.scalars(select(MemorizationProgress).where(MemorizationProgress.student_id == p.id))],
        "placement": [{"subject_code": r.subject_code, "enrolled_grade": r.enrolled_grade,
                       "placed_level": r.placed_level, "created_at": r.created_at.isoformat()}
                      for r in db.scalars(select(PlacementResult).where(PlacementResult.student_id == p.id))],
        "wellbeing": [{"day": c.day.isoformat(), "mood": c.mood}
                      for c in db.scalars(select(WellbeingCheckin).where(WellbeingCheckin.student_id == p.id))],
    }


def export(db: Session, grade_number: int | None = None, server_name: str = "") -> dict[str, Any]:
    q = select(StudentProfile, User).join(User, User.id == StudentProfile.user_id).where(User.role == "student")
    if grade_number:
        q = q.join(Grade, Grade.id == StudentProfile.grade_id).where(Grade.number == grade_number)
    students = [_student_dict(db, p, u) for p, u in db.execute(q.order_by(User.username)).all()]
    db.commit()  # passports created on the fly
    return {"format": FORMAT, "version": VERSION, "server": server_name[:80],
            "exported_at": datetime.now(timezone.utc).isoformat(), "students": students, "checksum": checksum(students)}


class SyncError(ValueError):
    pass


def _naive_iso(dt: datetime) -> str:
    return dt.replace(tzinfo=None).isoformat(timespec="seconds")


def merge(db: Session, data: dict[str, Any]) -> dict[str, int]:
    if data.get("format") != FORMAT or data.get("version") != VERSION:
        raise SyncError("Not a PalMind sync file")
    students = data.get("students")
    if not isinstance(students, list) or checksum(students) != data.get("checksum"):
        raise SyncError("The file is damaged (checksum mismatch)")
    grades = {g.number: g for g in db.scalars(select(Grade))}
    avatars = {a.code: a for a in db.scalars(select(Avatar))}
    lessons = {_lesson_key(ls): ls for ls in db.scalars(select(Lesson))}
    skills = {s.code: s for s in db.scalars(select(LearningSkill))}
    items = {_item_key(i): i for i in db.scalars(select(RecitationItem).join(Subject))}
    stats = {"students_created": 0, "students_updated": 0, "records_merged": 0, "skipped": 0}

    for s in students:
        try:
            n = _merge_student(db, s, grades, avatars, lessons, skills, items, stats)
        except (KeyError, TypeError, ValueError):
            db.rollback()
            raise SyncError(f"Bad record for student {s.get('username', '?')}") from None
        stats["records_merged"] += n
    db.commit()
    return stats


def _merge_student(db, s, grades, avatars, lessons, skills, items, stats) -> int:  # noqa: C901 - one flat merge
    user = db.scalar(select(User).where(User.username == s["username"]))
    if user is not None and user.role != "student":
        stats["skipped"] += 1
        return 0
    if user is None:
        grade, avatar = grades.get(s.get("grade")), avatars.get(s.get("avatar"))
        if grade is None or avatar is None or not s.get("secret_hash"):
            stats["skipped"] += 1
            return 0
        user = User(username=s["username"], display_name=s.get("display_name") or s["username"], role="student")
        user.student_profile = StudentProfile(grade_id=grade.id, avatar_id=avatar.id, school_name=s.get("school_name"))
        user.avatar_auth = AvatarAuthentication(avatar_id=avatar.id, secret_hash=s["secret_hash"])
        db.add(user)
        db.flush()
        stats["students_created"] += 1
    else:
        stats["students_updated"] += 1
    profile = user.student_profile
    n = 0

    pp = s.get("passport") or {}
    passport = get_or_create_passport(db, profile)
    for field in ("points", "lessons_completed", "labs_completed", "games_played", "streak_days"):
        v = int(pp.get(field) or 0)
        if v > getattr(passport, field):
            setattr(passport, field, v)
            n += 1
    have = {a.code for a in passport.achievements}
    for a in pp.get("achievements") or []:
        if a.get("code") and a["code"] not in have:
            passport.achievements.append(PassportAchievement(code=a["code"], title_ar=a.get("title_ar", ""),
                                                             title_en=a.get("title_en", ""), icon=a.get("icon", "🏅")))
            have.add(a["code"])
            n += 1
    passport.level = 1 + passport.points // passport_service.POINTS_PER_LEVEL

    for row in s.get("lessons") or []:
        lesson = lessons.get(row.get("key"))
        if lesson is None:
            continue
        lp = db.scalar(select(LessonProgress).where(LessonProgress.student_id == profile.id,
                                                    LessonProgress.lesson_id == lesson.id))
        if lp is None:
            lp = LessonProgress(student_id=profile.id, lesson_id=lesson.id, status="in_progress", best_percent=0, attempts=0)
            db.add(lp)
        changed = False
        if float(row.get("best_percent") or 0) > lp.best_percent:
            lp.best_percent, changed = float(row["best_percent"]), True
        if int(row.get("attempts") or 0) > lp.attempts:
            lp.attempts, changed = int(row["attempts"]), True
        if row.get("status") == "completed" and lp.status != "completed":
            lp.status, lp.completed_at, changed = "completed", datetime.now(timezone.utc), True
        n += changed

    for row in s.get("skills") or []:
        skill = skills.get(row.get("code"))
        if skill is None:
            continue
        sp = db.scalar(select(StudentSkillProgress).where(StudentSkillProgress.student_id == profile.id,
                                                          StudentSkillProgress.skill_id == skill.id))
        if sp is None:
            sp = StudentSkillProgress(student_id=profile.id, skill_id=skill.id, mastery=0.3, attempts=0, correct=0)
            db.add(sp)
        if int(row.get("attempts") or 0) > sp.attempts:  # the copy with more practice is the newer one
            sp.mastery, sp.attempts = float(row["mastery"]), int(row["attempts"])
            sp.correct = int(row.get("correct") or 0)
            n += 1

    for row in s.get("memorization") or []:
        item = items.get(row.get("key"))
        if item is None:
            continue
        m = db.scalar(select(MemorizationProgress).where(MemorizationProgress.student_id == profile.id,
                                                         MemorizationProgress.item_id == item.id))
        if m is None:
            m = MemorizationProgress(student_id=profile.id, item_id=item.id, level=0, best_score=0, last_score=0, attempts=0)
            db.add(m)
        if int(row.get("attempts") or 0) > m.attempts:
            m.level, m.best_score, m.last_score = int(row["level"]), float(row["best_score"]), float(row["last_score"])
            m.attempts = int(row["attempts"])
            m.next_review = date.fromisoformat(row["next_review"]) if row.get("next_review") else None
            n += 1

    existing = {(r.subject_code, _naive_iso(r.created_at))
                for r in db.scalars(select(PlacementResult).where(PlacementResult.student_id == profile.id))}
    for row in s.get("placement") or []:
        created = datetime.fromisoformat(row["created_at"])
        if (row["subject_code"], _naive_iso(created)) in existing:
            continue
        db.add(PlacementResult(student_id=profile.id, subject_code=str(row["subject_code"])[:40],
                               enrolled_grade=int(row["enrolled_grade"]), placed_level=int(row["placed_level"]),
                               answers=[], created_at=created))
        existing.add((row["subject_code"], _naive_iso(created)))
        n += 1

    days = {c.day for c in db.scalars(select(WellbeingCheckin).where(WellbeingCheckin.student_id == profile.id))}
    for row in s.get("wellbeing") or []:
        d = date.fromisoformat(row["day"])
        if d not in days and row.get("mood") in MOODS:
            db.add(WellbeingCheckin(student_id=profile.id, day=d, mood=row["mood"], note=""))
            days.add(d)
            n += 1
    db.flush()
    return n


def student_summary(db: Session, profile: StudentProfile) -> dict[str, Any]:
    """Short progress card a student can carry as a QR code (no secrets inside)."""
    passport = get_or_create_passport(db, profile)
    u = profile.user
    done = db.scalars(select(LessonProgress).where(LessonProgress.student_id == profile.id,
                                                   LessonProgress.status == "completed")).all()
    placements = {r.subject_code: r.placed_level for r in db.scalars(
        select(PlacementResult).where(PlacementResult.student_id == profile.id).order_by(PlacementResult.created_at))}
    return {"t": "palmind-card", "v": 1, "u": u.username, "n": u.display_name, "g": profile.grade.number,
            "pts": passport.points, "lvl": passport.level, "ls": len(done),
            "ach": [a.code for a in passport.achievements][:20], "pl": placements}

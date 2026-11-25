"""Object-level authorization rules for students (who may see which content)."""
from __future__ import annotations

from fastapi import HTTPException

from app.models import Lesson, StudentProfile, Subject


def ensure_subject_access(profile: StudentProfile | None, subject: Subject) -> None:
    """Students open subjects of their own grade. After a placement test that found a gap, they may
    also open the same subject in the lower grades they still need. ``None`` means admin."""
    if profile is None or subject.grade_id == profile.grade_id:
        return
    from app.services.placement_service import gap_floor  # local import: avoids an import cycle

    floor = gap_floor(profile, subject.code)
    if floor is not None and floor <= subject.grade.number < profile.grade.number:
        return
    raise HTTPException(403, "This subject belongs to another grade")


def ensure_lesson_access(profile: StudentProfile | None, lesson: Lesson) -> None:
    if profile is not None and not lesson.is_published:
        raise HTTPException(404, "Lesson not found")
    ensure_subject_access(profile, lesson.subject)


def ensure_grade_range(profile: StudentProfile | None, min_grade: int, max_grade: int) -> None:
    if profile is not None and not (min_grade <= profile.grade.number <= max_grade):
        raise HTTPException(403, "Not available for your grade")

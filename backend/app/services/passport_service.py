"""Learning passport ('جواز العودة إلى التعلم'): points, levels, streaks and achievements."""
from __future__ import annotations

import secrets
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import LearningPassport, PassportAchievement, StudentProfile

POINTS_PER_LEVEL = 200

ACHIEVEMENTS: dict[str, tuple[str, str, str]] = {
    "first_lesson": ("أول درس مكتمل", "First lesson completed", "🎓"),
    "five_lessons": ("خمسة دروس مكتملة", "Five lessons completed", "📚"),
    "perfect_score": ("علامة كاملة", "Perfect score", "💯"),
    "first_lab": ("عالم صغير", "Young scientist", "🧪"),
    "three_labs": ("مستكشف المختبر", "Lab explorer", "🔬"),
    "first_game": ("لاعب ذكي", "Smart player", "🎮"),
    "streak_3": ("ثلاثة أيام متتالية", "3-day streak", "🔥"),
    "level_3": ("المستوى الثالث", "Reached level 3", "🚀"),
    "mentor_chat": ("صديق المرشد", "Talked to the mentor", "🤖"),
    "feedback_giver": ("صوت الطالب", "Shared feedback", "💬"),
    "memorizer": ("حافظ متقن", "Memorised a text", "📜"),
    "placement_done": ("جواز العودة جاهز", "Return passport ready", "🧭"),
    "journal_writer": ("دفتري الحلو", "My kind journal", "📔"),
    "reader": ("قارئ شاطر", "Fluent reader", "📖"),
    "peer_tutor": ("معلّم صغير", "Little teacher", "🤝"),
}


def get_or_create_passport(db: Session, profile: StudentProfile) -> LearningPassport:
    passport = db.scalar(select(LearningPassport).where(LearningPassport.student_id == profile.id))
    if passport is None:
        passport = LearningPassport(
            student_id=profile.id,
            passport_number=f"PM-{profile.grade.number:02d}-{secrets.token_hex(3).upper()}",
        )
        db.add(passport)
        db.flush()
    return passport


def touch_streak(passport: LearningPassport, today: date | None = None) -> None:
    today = today or date.today()
    last = passport.last_activity_date
    if last == today:
        return
    passport.streak_days = passport.streak_days + 1 if last == today - timedelta(days=1) else 1
    passport.last_activity_date = today


def award(db: Session, passport: LearningPassport, code: str) -> dict[str, str] | None:
    """Grant an achievement once. Returns it if newly earned."""
    if any(a.code == code for a in passport.achievements):
        return None
    title_ar, title_en, icon = ACHIEVEMENTS[code]
    ach = PassportAchievement(code=code, title_ar=title_ar, title_en=title_en, icon=icon)
    passport.achievements.append(ach)
    return {"code": code, "title_ar": title_ar, "title_en": title_en, "icon": icon}


def add_points(db: Session, profile: StudentProfile, points: int, *,
               lesson_completed: bool = False, lab_completed: bool = False, game_played: bool = False,
               perfect: bool = False) -> tuple[LearningPassport, list[dict[str, str]]]:
    passport = get_or_create_passport(db, profile)
    passport.points += points
    passport.level = 1 + passport.points // POINTS_PER_LEVEL
    touch_streak(passport)
    if lesson_completed:
        passport.lessons_completed += 1
    if lab_completed:
        passport.labs_completed += 1
    if game_played:
        passport.games_played += 1

    new: list[dict[str, str]] = []
    checks = [
        ("first_lesson", passport.lessons_completed >= 1),
        ("five_lessons", passport.lessons_completed >= 5),
        ("perfect_score", perfect),
        ("first_lab", passport.labs_completed >= 1),
        ("three_labs", passport.labs_completed >= 3),
        ("first_game", passport.games_played >= 1),
        ("streak_3", passport.streak_days >= 3),
        ("level_3", passport.level >= 3),
    ]
    for code, ok in checks:
        if ok and (a := award(db, passport, code)):
            new.append(a)
    db.flush()
    return passport, new

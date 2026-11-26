"""Database CRUD / relationship / integrity tests and unit tests of the business logic."""
from datetime import date, timedelta

import pytest
from sqlalchemy import inspect
from sqlalchemy.exc import IntegrityError

from app.adaptive_learning.engine import MASTERY_THRESHOLD, bkt_update, recommended_difficulty
from app.core.security import hash_secret, verify_secret
from app.database.session import SessionLocal, engine
from app.models import (
    Grade,
    LearningPassport,
    Lesson,
    StudentProfile,
    StudentSkillProgress,
    Subject,
    User,
)
from app.services.mentor_service import detect_intent
from app.services.passport_service import touch_streak

REQUIRED_TABLES = {
    "users", "student_profiles", "avatars", "avatar_authentication", "subjects", "lessons", "learning_content",
    "educational_videos", "educational_games", "interactive_activities", "virtual_labs", "lab_experiments",
    "student_answers", "assessment_results", "learning_skills", "student_skill_progress", "adaptive_learning_paths",
    "learning_recommendations", "learning_feedback", "learning_passports", "passport_achievements",
    "admin_activity_logs", "system_settings", "grades", "questions", "educational_books", "book_pages",
    "lesson_progress", "game_results", "lab_results", "mentor_messages", "adaptive_path_steps", "revoked_tokens",
}


def test_migrations_created_all_tables():
    tables = set(inspect(engine).get_table_names())
    assert REQUIRED_TABLES <= tables
    assert "alembic_version" in tables


def test_foreign_keys_and_indexes_exist():
    insp = inspect(engine)
    fks = {fk["referred_table"] for fk in insp.get_foreign_keys("student_profiles")}
    assert {"users", "grades", "avatars"} <= fks
    idx = {i["name"] for i in insp.get_indexes("assessment_results")}
    assert "ix_results_student_created" in idx
    uniques = insp.get_unique_constraints("student_skill_progress")
    assert any(set(u["column_names"]) == {"student_id", "skill_id"} for u in uniques)


def test_crud_and_relationships():
    with SessionLocal() as db:
        grade = db.query(Grade).filter_by(number=3).one()
        subj = Subject(grade_id=grade.id, code="art", name_ar="فنون", name_en="Art")
        subj.lessons.append(Lesson(title_ar="ألوان", title_en="Colors"))
        db.add(subj)
        db.commit()
        assert db.get(Subject, subj.id).lessons[0].title_en == "Colors"
        assert subj in grade.subjects
        subj.name_en = "Arts"
        db.commit()
        assert db.get(Subject, subj.id).name_en == "Arts"
        lesson_id = subj.lessons[0].id
        db.delete(subj)
        db.commit()
        assert db.get(Lesson, lesson_id) is None  # cascade


def test_unique_username_enforced():
    with SessionLocal() as db:
        db.add(User(username="test.admin", display_name="dup", role="admin"))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()


def test_foreign_key_enforced():
    with SessionLocal() as db:
        db.add(Lesson(subject_id=987654, title_ar="x", title_en="x"))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()


def test_one_profile_per_user_and_one_passport_per_student():
    with SessionLocal() as db:
        profile = db.query(StudentProfile).first()
        db.add(StudentProfile(user_id=profile.user_id, grade_id=profile.grade_id, avatar_id=profile.avatar_id))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
        db.add(LearningPassport(student_id=profile.id, passport_number="PM-X1"))
        db.add(LearningPassport(student_id=profile.id, passport_number="PM-X2"))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()


def test_skill_progress_unique_per_student_skill():
    with SessionLocal() as db:
        profile = db.query(StudentProfile).first()
        from app.models import LearningSkill
        skill = db.query(LearningSkill).first()
        db.add(StudentSkillProgress(student_id=profile.id, skill_id=skill.id))
        db.add(StudentSkillProgress(student_id=profile.id, skill_id=skill.id))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()


# ---------- business logic unit tests ----------
def test_bkt_moves_in_the_right_direction():
    p = 0.3
    up = bkt_update(p, True)
    down = bkt_update(p, False)
    assert up > p and down < up
    for _ in range(6):
        p = bkt_update(p, True)
    assert p >= MASTERY_THRESHOLD
    assert 0 <= bkt_update(0.0, False) <= 1 and 0 <= bkt_update(1.0, True) <= 1


def test_recommended_difficulty():
    assert recommended_difficulty(0.2) == 1
    assert recommended_difficulty(0.6) == 2
    assert recommended_difficulty(0.9) == 3


def test_hashing():
    h1, h2 = hash_secret("same"), hash_secret("same")
    assert h1 != h2  # salted
    assert verify_secret("same", h1) and not verify_secret("other", h1)
    assert not verify_secret("x", None) and not verify_secret("x", "garbage")


def test_streak():
    p = LearningPassport(streak_days=0)
    today = date(2026, 1, 10)
    touch_streak(p, today - timedelta(days=2))
    touch_streak(p, today - timedelta(days=1))
    touch_streak(p, today)
    touch_streak(p, today)
    assert p.streak_days == 3
    touch_streak(p, today + timedelta(days=3))
    assert p.streak_days == 1


@pytest.mark.parametrize("text,intent", [
    ("مرحبا", "greeting"), ("ماذا أدرس الآن؟", "next"), ("ما نقاط ضعفي", "weak"),
    ("كيف تقدمي؟", "progress"), ("I am tired", "motivate"), ("what is a cell", "explain"),
])
def test_mentor_intents(text, intent):
    assert detect_intent(text) == intent


# ---------- grades 1-6 + game halls ----------
def test_only_grades_one_to_six():
    with SessionLocal() as db:
        numbers = sorted(g.number for g in db.query(Grade).all())
        assert numbers == [1, 2, 3, 4, 5, 6]
        from app.models import EducationalBook, VirtualLab
        assert all(b.max_grade <= 6 for b in db.query(EducationalBook).all())
        assert all(l.max_grade <= 6 for l in db.query(VirtualLab).all())


def test_every_grade_has_one_game_per_hall():
    from app.models import EducationalGame
    with SessionLocal() as db:
        for grade in db.query(Grade).all():
            slots = sorted(
                g.building_slot for s in grade.subjects
                for g in db.query(EducationalGame).filter_by(subject_id=s.id).all() if g.building_slot
            )
            assert slots == [1, 2, 3, 4, 5, 6], (grade.number, slots)


def test_ensure_games_is_idempotent():
    from app.database.seed import ensure_games
    with SessionLocal() as db:
        assert ensure_games(db) == 0


def test_popup_book_lab_is_seeded_and_idempotent():
    from app.database.seed import ensure_labs
    from app.models import VirtualLab
    with SessionLocal() as db:
        lab = db.query(VirtualLab).filter_by(code="popup_book").one()
        assert lab.lab_type == "book3d" and lab.experiments[0].config["url"] == "/books/science-popup/index.html"
        assert ensure_labs(db) == 0


def test_constellation_game_in_every_grade_and_idempotent():
    from app.database.seed import ensure_star_games
    from app.models import EducationalGame
    with SessionLocal() as db:
        assert ensure_star_games(db) == 0  # already added by the seed
        for grade in db.query(Grade).all():
            math = next(s for s in grade.subjects if s.code == "math")
            stars = db.query(EducationalGame).filter_by(subject_id=math.id, game_type="constellation").all()
            assert len(stars) == 1 and stars[0].building_slot is None, grade.number

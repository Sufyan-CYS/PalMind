"""Educational content: grades (city buildings), subjects, lessons, media, games, labs, books."""
from __future__ import annotations

from typing import Any, Optional

from sqlalchemy import JSON, Boolean, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base


class Grade(Base):
    """A school grade. In the UI every grade is one building in the PalMind city."""

    __tablename__ = "grades"

    id: Mapped[int] = mapped_column(primary_key=True)
    number: Mapped[int] = mapped_column(Integer, unique=True)
    name_ar: Mapped[str] = mapped_column(String(60))
    name_en: Mapped[str] = mapped_column(String(60))
    color: Mapped[str] = mapped_column(String(9), default="#2A9690")

    subjects: Mapped[list["Subject"]] = relationship(back_populates="grade", order_by="Subject.order_index")


class Subject(Base):
    __tablename__ = "subjects"
    __table_args__ = (UniqueConstraint("grade_id", "code", name="uq_subject_grade_code"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    grade_id: Mapped[int] = mapped_column(ForeignKey("grades.id", ondelete="CASCADE"), index=True)
    code: Mapped[str] = mapped_column(String(40))
    name_ar: Mapped[str] = mapped_column(String(80))
    name_en: Mapped[str] = mapped_column(String(80))
    icon: Mapped[str] = mapped_column(String(16), default="📘")
    color: Mapped[str] = mapped_column(String(9), default="#2A9690")
    order_index: Mapped[int] = mapped_column(Integer, default=0)

    grade: Mapped[Grade] = relationship(back_populates="subjects")
    lessons: Mapped[list["Lesson"]] = relationship(
        back_populates="subject", order_by="Lesson.order_index", cascade="all, delete-orphan"
    )


class LearningSkill(Base):
    __tablename__ = "learning_skills"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(80), unique=True)
    subject_id: Mapped[int] = mapped_column(ForeignKey("subjects.id", ondelete="CASCADE"), index=True)
    name_ar: Mapped[str] = mapped_column(String(120))
    name_en: Mapped[str] = mapped_column(String(120))

    subject: Mapped[Subject] = relationship()


class Lesson(Base):
    __tablename__ = "lessons"
    __table_args__ = (Index("ix_lessons_subject_order", "subject_id", "order_index"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    subject_id: Mapped[int] = mapped_column(ForeignKey("subjects.id", ondelete="CASCADE"))
    title_ar: Mapped[str] = mapped_column(String(160))
    title_en: Mapped[str] = mapped_column(String(160))
    summary_ar: Mapped[str] = mapped_column(Text, default="")
    summary_en: Mapped[str] = mapped_column(Text, default="")
    order_index: Mapped[int] = mapped_column(Integer, default=0)
    difficulty: Mapped[int] = mapped_column(Integer, default=1)
    is_published: Mapped[bool] = mapped_column(Boolean, default=True)

    subject: Mapped[Subject] = relationship(back_populates="lessons")
    contents: Mapped[list["LearningContent"]] = relationship(
        back_populates="lesson", order_by="LearningContent.order_index", cascade="all, delete-orphan"
    )
    videos: Mapped[list["EducationalVideo"]] = relationship(back_populates="lesson", cascade="all, delete-orphan")
    activities: Mapped[list["InteractiveActivity"]] = relationship(
        back_populates="lesson", order_by="InteractiveActivity.order_index", cascade="all, delete-orphan"
    )
    games: Mapped[list["EducationalGame"]] = relationship(back_populates="lesson")


class LearningContent(Base):
    __tablename__ = "learning_content"

    id: Mapped[int] = mapped_column(primary_key=True)
    lesson_id: Mapped[int] = mapped_column(ForeignKey("lessons.id", ondelete="CASCADE"), index=True)
    order_index: Mapped[int] = mapped_column(Integer, default=0)
    kind: Mapped[str] = mapped_column(String(20), default="text")  # text | tip | example
    body_ar: Mapped[str] = mapped_column(Text)
    body_en: Mapped[str] = mapped_column(Text)

    lesson: Mapped[Lesson] = relationship(back_populates="contents")


class EducationalVideo(Base):
    """A lesson video: either a local video file or an animated, narrated scene sequence."""

    __tablename__ = "educational_videos"

    id: Mapped[int] = mapped_column(primary_key=True)
    lesson_id: Mapped[int] = mapped_column(ForeignKey("lessons.id", ondelete="CASCADE"), index=True)
    title_ar: Mapped[str] = mapped_column(String(160))
    title_en: Mapped[str] = mapped_column(String(160))
    kind: Mapped[str] = mapped_column(String(20), default="scene")  # scene | file
    file_path: Mapped[Optional[str]] = mapped_column(String(255))
    scenes: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    duration_sec: Mapped[int] = mapped_column(Integer, default=0)

    lesson: Mapped[Lesson] = relationship(back_populates="videos")


class InteractiveActivity(Base):
    __tablename__ = "interactive_activities"

    id: Mapped[int] = mapped_column(primary_key=True)
    lesson_id: Mapped[int] = mapped_column(ForeignKey("lessons.id", ondelete="CASCADE"), index=True)
    title_ar: Mapped[str] = mapped_column(String(160))
    title_en: Mapped[str] = mapped_column(String(160))
    activity_type: Mapped[str] = mapped_column(String(20), default="quiz")
    instructions_ar: Mapped[str] = mapped_column(Text, default="")
    instructions_en: Mapped[str] = mapped_column(Text, default="")
    order_index: Mapped[int] = mapped_column(Integer, default=0)
    pass_percent: Mapped[int] = mapped_column(Integer, default=70)

    lesson: Mapped[Lesson] = relationship(back_populates="activities")
    questions: Mapped[list["Question"]] = relationship(
        back_populates="activity", cascade="all, delete-orphan", order_by="Question.id"
    )


class Question(Base):
    __tablename__ = "questions"

    id: Mapped[int] = mapped_column(primary_key=True)
    activity_id: Mapped[int] = mapped_column(ForeignKey("interactive_activities.id", ondelete="CASCADE"), index=True)
    skill_id: Mapped[Optional[int]] = mapped_column(ForeignKey("learning_skills.id", ondelete="SET NULL"), index=True)
    prompt_ar: Mapped[str] = mapped_column(Text)
    prompt_en: Mapped[str] = mapped_column(Text)
    options: Mapped[list[dict[str, str]]] = mapped_column(JSON)  # [{"ar": "...", "en": "..."}]
    correct_index: Mapped[int] = mapped_column(Integer)
    difficulty: Mapped[int] = mapped_column(Integer, default=1)  # 1 easy .. 3 hard
    explanation_ar: Mapped[str] = mapped_column(Text, default="")
    explanation_en: Mapped[str] = mapped_column(Text, default="")

    activity: Mapped[InteractiveActivity] = relationship(back_populates="questions")
    skill: Mapped[Optional[LearningSkill]] = relationship()


class EducationalGame(Base):
    __tablename__ = "educational_games"

    id: Mapped[int] = mapped_column(primary_key=True)
    subject_id: Mapped[int] = mapped_column(ForeignKey("subjects.id", ondelete="CASCADE"), index=True)
    lesson_id: Mapped[Optional[int]] = mapped_column(ForeignKey("lessons.id", ondelete="SET NULL"))
    skill_id: Mapped[Optional[int]] = mapped_column(ForeignKey("learning_skills.id", ondelete="SET NULL"))
    title_ar: Mapped[str] = mapped_column(String(160))
    title_en: Mapped[str] = mapped_column(String(160))
    game_type: Mapped[str] = mapped_column(String(30))  # quick_math | memory | word_order | constellation
    config: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    points: Mapped[int] = mapped_column(Integer, default=30)
    # which of the six game-hall buildings in the city shows this game (1..6)
    building_slot: Mapped[Optional[int]] = mapped_column(Integer, index=True)

    subject: Mapped[Subject] = relationship()
    lesson: Mapped[Optional[Lesson]] = relationship(back_populates="games")


class VirtualLab(Base):
    """'مختبر بلا مختبر' - a simulated science lab available for a range of grades."""

    __tablename__ = "virtual_labs"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(40), unique=True)
    lab_type: Mapped[str] = mapped_column(String(30))  # circuit | density | plant
    title_ar: Mapped[str] = mapped_column(String(160))
    title_en: Mapped[str] = mapped_column(String(160))
    description_ar: Mapped[str] = mapped_column(Text, default="")
    description_en: Mapped[str] = mapped_column(Text, default="")
    min_grade: Mapped[int] = mapped_column(Integer, default=1)
    max_grade: Mapped[int] = mapped_column(Integer, default=12)

    experiments: Mapped[list["LabExperiment"]] = relationship(
        back_populates="lab", cascade="all, delete-orphan", order_by="LabExperiment.order_index"
    )


class LabExperiment(Base):
    __tablename__ = "lab_experiments"

    id: Mapped[int] = mapped_column(primary_key=True)
    lab_id: Mapped[int] = mapped_column(ForeignKey("virtual_labs.id", ondelete="CASCADE"), index=True)
    title_ar: Mapped[str] = mapped_column(String(160))
    title_en: Mapped[str] = mapped_column(String(160))
    goal_ar: Mapped[str] = mapped_column(Text, default="")
    goal_en: Mapped[str] = mapped_column(Text, default="")
    config: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    order_index: Mapped[int] = mapped_column(Integer, default=0)

    lab: Mapped[VirtualLab] = relationship(back_populates="experiments")


class EducationalBook(Base):
    """An interactive 3D flip-book."""

    __tablename__ = "educational_books"

    id: Mapped[int] = mapped_column(primary_key=True)
    subject_code: Mapped[str] = mapped_column(String(40), index=True)
    min_grade: Mapped[int] = mapped_column(Integer, default=1)
    max_grade: Mapped[int] = mapped_column(Integer, default=12)
    title_ar: Mapped[str] = mapped_column(String(160))
    title_en: Mapped[str] = mapped_column(String(160))
    cover_color: Mapped[str] = mapped_column(String(9), default="#5866A8")

    pages: Mapped[list["BookPage"]] = relationship(
        back_populates="book", cascade="all, delete-orphan", order_by="BookPage.page_number"
    )


class BookPage(Base):
    __tablename__ = "book_pages"
    __table_args__ = (UniqueConstraint("book_id", "page_number", name="uq_book_page"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    book_id: Mapped[int] = mapped_column(ForeignKey("educational_books.id", ondelete="CASCADE"))
    page_number: Mapped[int] = mapped_column(Integer)
    title_ar: Mapped[str] = mapped_column(String(160))
    title_en: Mapped[str] = mapped_column(String(160))
    body_ar: Mapped[str] = mapped_column(Text)
    body_en: Mapped[str] = mapped_column(Text)
    icon: Mapped[str] = mapped_column(String(16), default="📖")

    book: Mapped[EducationalBook] = relationship(back_populates="pages")

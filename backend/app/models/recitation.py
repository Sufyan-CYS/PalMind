"""Memorisation & recitation (تسميع): Quran surahs, poems and other texts to learn by heart."""
from __future__ import annotations

from datetime import date, datetime
from typing import Any, Optional

from sqlalchemy import JSON, Date, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base
from app.models.content import Lesson, Subject
from app.models.users import utcnow


class RecitationItem(Base):
    """A text to memorise. ``kind='quran'`` is never read by a synthetic voice; a teacher can
    attach a recorded recitation (``audio_path``) for the student to listen to."""

    __tablename__ = "recitation_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    subject_id: Mapped[int] = mapped_column(ForeignKey("subjects.id", ondelete="CASCADE"), index=True)
    lesson_id: Mapped[Optional[int]] = mapped_column(ForeignKey("lessons.id", ondelete="SET NULL"))
    kind: Mapped[str] = mapped_column(String(20), default="text")  # quran | poem | text
    title: Mapped[str] = mapped_column(String(160))
    source: Mapped[str] = mapped_column(String(160), default="")
    lines: Mapped[list[str]] = mapped_column(JSON, default=list)
    audio_path: Mapped[Optional[str]] = mapped_column(String(255))
    order_index: Mapped[int] = mapped_column(Integer, default=0)

    subject: Mapped[Subject] = relationship()
    lesson: Mapped[Optional[Lesson]] = relationship()


class RecitationAttempt(Base):
    __tablename__ = "recitation_attempts"

    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id", ondelete="CASCADE"), index=True)
    item_id: Mapped[int] = mapped_column(ForeignKey("recitation_items.id", ondelete="CASCADE"), index=True)
    line_index: Mapped[Optional[int]] = mapped_column(Integer)  # None = whole text
    transcript: Mapped[str] = mapped_column(Text, default="")
    score: Mapped[float] = mapped_column(Float)  # 0..1 share of words recited correctly
    words: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)  # per-word result
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class MemorizationProgress(Base):
    """Spaced-repetition state of one student for one text."""

    __tablename__ = "memorization_progress"
    __table_args__ = (UniqueConstraint("student_id", "item_id", name="uq_memo_student_item"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id", ondelete="CASCADE"), index=True)
    item_id: Mapped[int] = mapped_column(ForeignKey("recitation_items.id", ondelete="CASCADE"), index=True)
    level: Mapped[int] = mapped_column(Integer, default=0)  # 0 new .. 5 memorised for a long time
    best_score: Mapped[float] = mapped_column(Float, default=0)
    last_score: Mapped[float] = mapped_column(Float, default=0)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    next_review: Mapped[Optional[date]] = mapped_column(Date)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

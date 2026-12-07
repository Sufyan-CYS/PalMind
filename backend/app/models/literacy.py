"""Literacy & numeracy: quick one-to-one level checks (ASER-style) and the leveled story library."""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.session import Base
from app.models.users import utcnow


class LevelAssessment(Base):
    """One quick one-to-one check by the teacher: the child's reading or maths level (0-4, ASER-style)."""

    __tablename__ = "level_assessments"

    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id", ondelete="CASCADE"), index=True)
    domain: Mapped[str] = mapped_column(String(20), index=True)  # reading | math
    level: Mapped[int] = mapped_column(Integer)
    card_set: Mapped[str] = mapped_column(String(2), default="A")
    assessor_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class Story(Base):
    """A short leveled story (1 = first sentences ... 4 = longer story), read along with the narrator."""

    __tablename__ = "stories"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(120))
    level: Mapped[int] = mapped_column(Integer, index=True)
    emoji: Mapped[str] = mapped_column(String(16), default="📖")
    text: Mapped[str] = mapped_column(Text)
    source: Mapped[str] = mapped_column(String(20), default="builtin")  # builtin | teacher
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class StoryRead(Base):
    __tablename__ = "story_reads"

    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id", ondelete="CASCADE"), index=True)
    story_id: Mapped[int] = mapped_column(ForeignKey("stories.id", ondelete="CASCADE"), index=True)
    listened: Mapped[bool] = mapped_column(Boolean, default=True)  # read along with the narrator
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

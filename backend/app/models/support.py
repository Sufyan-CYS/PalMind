"""Return-to-school support: placement (diagnostic) results and daily wellbeing check-ins."""
from __future__ import annotations

from datetime import date, datetime
from typing import Any, Optional

from sqlalchemy import JSON, Boolean, Date, DateTime, Float, ForeignKey, Integer, LargeBinary, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database.session import Base
from app.models.users import utcnow


class PlacementResult(Base):
    """Where a returning student really is in one subject (may be below their enrolled grade)."""

    __tablename__ = "placement_results"

    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id", ondelete="CASCADE"), index=True)
    subject_code: Mapped[str] = mapped_column(String(40), index=True)
    enrolled_grade: Mapped[int] = mapped_column(Integer)
    placed_level: Mapped[int] = mapped_column(Integer)  # grade level the student masters (0 = below grade 1)
    answers: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class WellbeingCheckin(Base):
    """One emoji mood per student per day ("كيف حاسس اليوم؟"). No diagnosis - only a signal for the teacher."""

    __tablename__ = "wellbeing_checkins"
    __table_args__ = (UniqueConstraint("student_id", "day", name="uq_wellbeing_student_day"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id", ondelete="CASCADE"), index=True)
    day: Mapped[date] = mapped_column(Date, index=True)
    mood: Mapped[str] = mapped_column(String(20))  # happy | calm | tired | sad | angry | worried
    note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class JournalEntry(Base):
    """«دفتري»: a private gratitude / drawing entry. Only the student sees the content."""

    __tablename__ = "journal_entries"

    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id", ondelete="CASCADE"), index=True)
    prompt: Mapped[str] = mapped_column(String(200), default="")
    text: Mapped[str] = mapped_column(Text, default="")
    drawing: Mapped[Optional[bytes]] = mapped_column(LargeBinary)  # PNG, small canvas
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class SafeguardAlert(Base):
    """A child wrote something worrying (harm, danger) - the teacher / counsellor is told at once."""

    __tablename__ = "safeguard_alerts"

    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id", ondelete="CASCADE"), index=True)
    source: Mapped[str] = mapped_column(String(20), default="mentor")
    category: Mapped[str] = mapped_column(String(30))  # self_harm | abuse | danger
    excerpt: Mapped[str] = mapped_column(Text, default="")
    resolved: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))


class ReadingPassage(Base):
    """A short grade-level passage for the oral reading fluency check (words correct per minute)."""

    __tablename__ = "reading_passages"

    id: Mapped[int] = mapped_column(primary_key=True)
    grade_id: Mapped[int] = mapped_column(ForeignKey("grades.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    text: Mapped[str] = mapped_column(Text)
    order_index: Mapped[int] = mapped_column(Integer, default=0)


class ReadingCheck(Base):
    __tablename__ = "reading_checks"

    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id", ondelete="CASCADE"), index=True)
    passage_id: Mapped[int] = mapped_column(ForeignKey("reading_passages.id", ondelete="CASCADE"), index=True)
    words_total: Mapped[int] = mapped_column(Integer)
    words_correct: Mapped[int] = mapped_column(Integer)
    duration_s: Mapped[float] = mapped_column(Float)
    wcpm: Mapped[float] = mapped_column(Float)  # words correct per minute
    accuracy: Mapped[float] = mapped_column(Float)
    transcript: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)

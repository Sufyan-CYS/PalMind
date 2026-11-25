"""Return-to-school support: placement (diagnostic) results and daily wellbeing check-ins."""
from __future__ import annotations

from datetime import date, datetime
from typing import Any

from sqlalchemy import JSON, Date, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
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

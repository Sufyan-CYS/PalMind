"""Student devices: the latest battery / power-save state each device reports (for «أجهزة الصف»)."""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database.session import Base
from app.models.users import utcnow


class DeviceStatus(Base):
    """One row per student: the last device they used, its battery and whether power-save is on."""

    __tablename__ = "device_status"

    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id", ondelete="CASCADE"), unique=True, index=True)
    battery: Mapped[Optional[int]] = mapped_column(Integer)  # 0-100, None when the browser cannot tell
    charging: Mapped[Optional[bool]] = mapped_column(Boolean)
    power_save: Mapped[bool] = mapped_column(Boolean, default=False)
    device: Mapped[str] = mapped_column(String(40), default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

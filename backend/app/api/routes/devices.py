"""Power-save support: student devices report their battery; the teacher sees «أجهزة الصف»."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import require_admin, require_student
from app.database.session import get_db
from app.models import Grade, StudentProfile, User
from app.models.devices import DeviceStatus

router = APIRouter(tags=["Power & devices"])

LOW = 20  # % - shown first, «اشحن الجهاز»
STALE = timedelta(minutes=15)  # no report since then: probably switched off or asleep


class DeviceIn(BaseModel):
    battery: int | None = Field(default=None, ge=0, le=100)
    charging: bool | None = None
    power_save: bool = False
    device: str = Field(default="", max_length=40)


@router.post("/api/me/device", status_code=204, summary="This device's battery and power-save state (sent every few minutes)")
def report_device(payload: DeviceIn, db: Session = Depends(get_db), profile: StudentProfile = Depends(require_student)):
    row = db.scalar(select(DeviceStatus).where(DeviceStatus.student_id == profile.id))
    if row is None:
        row = DeviceStatus(student_id=profile.id)
        db.add(row)
    row.battery, row.charging, row.power_save = payload.battery, payload.charging, payload.power_save
    row.device = payload.device.strip()[:40]
    row.updated_at = datetime.now(timezone.utc)
    db.commit()


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


@router.get("/api/admin/class/{grade_number}/devices", summary="Battery of each student's device, low ones first")
def class_devices(grade_number: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    grade = db.scalar(select(Grade).where(Grade.number == grade_number))
    if grade is None:
        raise HTTPException(404, "Grade not found")
    now = datetime.now(timezone.utc)
    rows = db.execute(select(StudentProfile, User, DeviceStatus).join(User, User.id == StudentProfile.user_id)
                      .outerjoin(DeviceStatus, DeviceStatus.student_id == StudentProfile.id)
                      .where(StudentProfile.grade_id == grade.id, User.is_active.is_(True))).all()
    out = []
    for p, u, d in rows:
        if d is None:
            out.append({"user_id": u.id, "name": u.display_name, "seen": False})
            continue
        age = now - _aware(d.updated_at)
        out.append({"user_id": u.id, "name": u.display_name, "seen": True, "battery": d.battery, "charging": d.charging,
                    "power_save": d.power_save, "device": d.device, "minutes_ago": int(age.total_seconds() // 60),
                    "online": age < STALE,
                    "low": d.battery is not None and d.battery <= LOW and not d.charging})
    out.sort(key=lambda r: (not r.get("low", False), not r.get("online", False), r.get("battery") if r.get("battery") is not None else 101, r["name"]))
    online = [r for r in out if r.get("online")]
    return {"grade": grade.name_ar, "devices": out, "low_threshold": LOW,
            "summary": {"online": len(online), "low": sum(1 for r in online if r["low"]),
                        "power_save": sum(1 for r in online if r.get("power_save")),
                        "charging": sum(1 for r in online if r.get("charging"))}}

"""«نسيت كلمة السر؟»: reset a forgotten admin password with a one-time recovery code (offline)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth.dependencies import require_admin
from app.core.security import verify_secret
from app.database.session import get_db
from app.models import User
from app.services import recovery_service

router = APIRouter(tags=["Authentication"])


class RecoverIn(BaseModel):
    username: str = Field(min_length=1, max_length=50)
    code: str = Field(min_length=8, max_length=20)
    new_password: str = Field(min_length=10, max_length=200)


@router.post("/api/auth/admin-recover", summary="Forgot password: set a new one with a recovery code")
def admin_recover(payload: RecoverIn, db: Session = Depends(get_db)):
    left = recovery_service.recover(db, payload.username, payload.code, payload.new_password)
    return {"ok": True, "codes_left": left}


@router.get("/api/admin/recovery-codes", summary="How many unused recovery codes this admin has")
def codes_status(db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    return {"remaining": recovery_service.remaining(db, admin), "total": recovery_service.CODE_COUNT}


class NewCodesIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=200)


@router.post("/api/admin/recovery-codes", summary="Make 8 new recovery codes (old ones stop working)")
def new_codes(payload: NewCodesIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    if not verify_secret(payload.current_password, admin.password_hash):
        raise HTTPException(403, "كلمة السر الحالية غير صحيحة / The current password is wrong")
    return {"codes": recovery_service.generate(db, admin)}

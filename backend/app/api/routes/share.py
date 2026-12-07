"""Admin: «شارك مع الصف» - open the desktop app to devices on the same Wi-Fi (opt-in)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.auth.dependencies import require_admin
from app.database.session import get_db
from app.models import User
from app.services import lan_share
from app.services.admin_log import log_admin

router = APIRouter(prefix="/api/admin/share", tags=["Admin"])


class ShareIn(BaseModel):
    on: bool


@router.get("", summary="Is the desktop app shared with the class, and at which addresses")
def share_status(_: User = Depends(require_admin)):
    return lan_share.status()


@router.post("", summary="Switch sharing with the class on or off")
def set_share(payload: ShareIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    try:
        out = lan_share.start() if payload.on else lan_share.stop()
    except lan_share.ShareError as e:
        raise HTTPException(422, str(e)) from e
    log_admin(db, admin, "share_on" if payload.on else "share_off", "server", None, {"urls": out["urls"]})
    db.commit()
    return out

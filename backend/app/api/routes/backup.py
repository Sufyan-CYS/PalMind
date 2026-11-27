"""Admin: backups of the school's database (automatic, manual, USB stick, restore)."""
from __future__ import annotations

import tempfile
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth.dependencies import require_admin
from app.database.session import get_db
from app.models import User
from app.services import backup_service as bs
from app.services.admin_log import log_admin

router = APIRouter(prefix="/api/admin/backups", tags=["Admin"])

MAX_RESTORE_BYTES = 1024 * 1024 * 1024


def _err(e: bs.BackupError) -> HTTPException:
    return HTTPException(422, str(e))


@router.get("", summary="Backups on this computer and when the last automatic one ran")
def list_backups(_: User = Depends(require_admin)):
    return {"backups": bs.list_backups(), "last_auto": bs.last_auto(), "every_hours": bs.AUTO_EVERY_S // 3600,
            "keep": bs.KEEP_PER_KIND, "folder": str(bs.BACKUP_DIR)}


@router.post("", status_code=201, summary="Make a backup now")
def backup_now(db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    try:
        info = bs.create_backup("manual")
    except bs.BackupError as e:
        raise _err(e) from e
    log_admin(db, admin, "backup_create", "database", None, {"name": info["name"]})
    db.commit()
    return info


@router.get("/usb", summary="USB sticks plugged into this computer")
def usb(_: User = Depends(require_admin)):
    return bs.usb_drives()


class UsbCopyIn(BaseModel):
    name: str
    drive: str
    password: str | None = Field(default=None, min_length=8, max_length=200)  # encrypts the copy (recommended)


@router.post("/usb", summary="Copy a backup onto a USB stick (folder PalMind-Backups)")
def copy_to_usb(payload: UsbCopyIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    try:
        out = bs.copy_to_usb(payload.name, payload.drive, payload.password)
    except bs.BackupError as e:
        raise _err(e) from e
    log_admin(db, admin, "backup_usb", "database", None,
              {"name": payload.name, "drive": payload.drive, "encrypted": out["encrypted"]})
    db.commit()
    return out


@router.get("/{name}", summary="Download a backup file")
def download(name: str, _: User = Depends(require_admin)):
    try:
        path = bs.backup_file(name)
    except bs.BackupError as e:
        raise HTTPException(404, str(e)) from e
    return FileResponse(path, media_type="application/octet-stream", filename=name)


@router.post("/restore", summary="Replace all data with a backup (the current data is backed up first)")
async def restore(file: UploadFile = File(...), password: str | None = Form(None), admin: User = Depends(require_admin)):
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "restore.db"
        size = 0
        with open(path, "wb") as out:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_RESTORE_BYTES:
                    raise HTTPException(413, "File too large")
                out.write(chunk)
        try:
            result = bs.restore(path, password or None)
        except bs.PasswordNeeded as e:
            raise HTTPException(428, str(e)) from e  # the page then asks for the backup password
        except bs.BackupError as e:
            raise _err(e) from e
    # the admin row may differ in the restored data, so the audit entry goes into the restored database
    from app.database.session import SessionLocal
    with SessionLocal() as db:
        restored_admin = db.get(User, admin.id)
        if restored_admin is not None and restored_admin.role == "admin":
            log_admin(db, restored_admin, "backup_restore", "database", None, {"safety_backup": result["safety_backup"]})
            db.commit()
    return result

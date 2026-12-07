"""USB-file sync between PalMind servers and the student's QR progress card."""
from __future__ import annotations

import json

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.auth.dependencies import require_admin, require_student
from app.database.session import get_db
from app.models import StudentProfile, User
from app.services import sync_service
from app.services.admin_log import log_admin

router = APIRouter(prefix="/api", tags=["Offline sync"])

MAX_SYNC_BYTES = 30 * 1024 * 1024


@router.get("/admin/sync/export", summary="Download students + progress as one file (for a USB stick)")
def sync_export(grade: int | None = None, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    data = sync_service.export(db, grade_number=grade, server_name="PalMind")
    log_admin(db, admin, "sync_export", "students", None, {"grade": grade, "count": len(data["students"])})
    db.commit()
    name = f"palmind-sync{'-grade' + str(grade) if grade else ''}.json"
    return JSONResponse(data, headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.post("/admin/sync/import", summary="Merge a sync file from another PalMind server (idempotent)")
async def sync_import(file: UploadFile = File(...), db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    raw = await file.read(MAX_SYNC_BYTES + 1)
    if len(raw) > MAX_SYNC_BYTES:
        raise HTTPException(413, "File too large")
    try:
        data = json.loads(raw.decode("utf-8"))
        stats = sync_service.merge(db, data)
    except (UnicodeDecodeError, ValueError) as e:  # SyncError is a ValueError
        raise HTTPException(422, str(e) if isinstance(e, sync_service.SyncError) else "Not a PalMind sync file") from e
    log_admin(db, admin, "sync_import", "students", None, stats)
    db.commit()
    return stats


@router.get("/admin/server-info", summary="Addresses other devices in this network can open (shown as QR)")
def server_info(request: Request, _: User = Depends(require_admin)):
    import socket

    ips: set[str] = set()
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))  # no packet is sent; picks the LAN interface
        ips.add(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    port = request.url.port or 80
    return {"urls": [f"http://{ip}:{port}" for ip in sorted(ips) if not ip.startswith("127.")],
            "frontend_port_note": "In development the app runs on port 5173; the portable server uses one port."}


@router.get("/me/card", summary="My progress card (shown as a QR code to carry to another school)")
def my_card(profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    card = sync_service.student_summary(db, profile)
    db.commit()
    return card

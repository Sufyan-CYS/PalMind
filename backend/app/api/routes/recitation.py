"""Memorisation & recitation (تسميع) endpoints for students and teachers."""
from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user, require_admin, require_student
from app.core.config import MEDIA_DIR
from app.database.session import get_db
from app.models import StudentProfile, Subject, User
from app.models.recitation import MemorizationProgress, RecitationAttempt, RecitationItem
from app.services import recitation_service, voice_service
from app.services.admin_log import log_admin

router = APIRouter(prefix="/api", tags=["Recitation & Memorisation"])

MAX_AUDIO = 8 * 1024 * 1024
AUDIO_TYPES = {".mp3", ".m4a", ".ogg", ".wav", ".webm"}


def _item_out(item: RecitationItem, prog: MemorizationProgress | None) -> dict:
    return {
        "id": item.id, "subject_id": item.subject_id, "subject_name_ar": item.subject.name_ar,
        "subject_name_en": item.subject.name_en, "subject_icon": item.subject.icon, "lesson_id": item.lesson_id,
        "kind": item.kind, "title": item.title, "source": item.source, "lines": item.lines,
        "has_audio": bool(item.audio_path), "progress": recitation_service.progress_dict(prog),
    }


def _student_item(db: Session, profile: StudentProfile, item_id: int) -> RecitationItem:
    item = db.get(RecitationItem, item_id)
    if item is None:
        raise HTTPException(404, "Text not found")
    if item.subject.grade_id != profile.grade_id:
        raise HTTPException(403, "This text belongs to another grade")
    return item


@router.get("/recitations", summary="Texts to memorise for my grade, with my memorisation level")
def list_recitations(profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    items = db.scalars(select(RecitationItem).join(Subject).where(Subject.grade_id == profile.grade_id)
                       .order_by(Subject.order_index, RecitationItem.order_index)).all()
    progress = {p.item_id: p for p in db.scalars(select(MemorizationProgress)
                                                 .where(MemorizationProgress.student_id == profile.id))}
    return [_item_out(i, progress.get(i.id)) for i in items]


@router.get("/recitations/{item_id}", summary="One text with my last attempts")
def get_recitation(item_id: int, profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    item = _student_item(db, profile, item_id)
    prog = db.scalar(select(MemorizationProgress).where(MemorizationProgress.student_id == profile.id,
                                                        MemorizationProgress.item_id == item.id))
    attempts = db.scalars(select(RecitationAttempt).where(RecitationAttempt.student_id == profile.id,
                                                          RecitationAttempt.item_id == item.id)
                          .order_by(RecitationAttempt.id.desc()).limit(5)).all()
    out = _item_out(item, prog)
    out["attempts"] = [{"id": a.id, "score": a.score, "line_index": a.line_index, "created_at": a.created_at.isoformat()}
                       for a in attempts]
    return out


@router.post("/recitations/{item_id}/attempt", summary="Recite from memory (audio) - the local AI listens and scores")
async def recite(item_id: int, audio: UploadFile = File(...), line_index: int | None = Query(None, ge=0),
                 language: str = Query("ar", pattern="^(ar|en)$"),
                 profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    item = _student_item(db, profile, item_id)
    if line_index is not None and line_index >= len(item.lines):
        raise HTTPException(422, "No such line")
    data = await audio.read(MAX_AUDIO + 1)
    if not data:
        raise HTTPException(422, "Empty recording")
    if len(data) > MAX_AUDIO:
        raise HTTPException(413, "Recording too long")
    lang = "en" if item.subject.code == "english" else "ar"
    try:
        transcript = await run_in_threadpool(voice_service.transcribe_accurate, data, lang)
    except voice_service.VoiceUnavailable as e:
        raise HTTPException(503, str(e))
    except Exception:
        raise HTTPException(422, "Could not understand the recording")
    return recitation_service.record_attempt(db, profile, item, transcript, line_index, language)


@router.get("/recitations/{item_id}/audio", summary="The teacher's recorded recitation")
def recitation_audio(item_id: int, db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    item = db.get(RecitationItem, item_id)
    if item is None or not item.audio_path:
        raise HTTPException(404, "No recording")
    path = (MEDIA_DIR / item.audio_path).resolve()
    if MEDIA_DIR.resolve() not in path.parents or not path.is_file():
        raise HTTPException(404, "No recording")
    return FileResponse(path)


# ---------------------------------------------------------------- teachers / admins
class RecitationIn(BaseModel):
    subject_id: int
    lesson_id: int | None = None
    kind: str = Field(default="text", pattern="^(quran|poem|text)$")
    title: str = Field(min_length=1, max_length=160)
    source: str = ""
    lines: list[str] = Field(min_length=1, max_length=60)
    order_index: int = 0


@router.get("/admin/recitations", summary="All memorisation texts")
def admin_list(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return [{**_item_out(i, None), "audio_path": i.audio_path}
            for i in db.scalars(select(RecitationItem).order_by(RecitationItem.subject_id, RecitationItem.order_index))]


@router.post("/admin/recitations", status_code=201, summary="Add a text to memorise")
def admin_create(payload: RecitationIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    if db.get(Subject, payload.subject_id) is None:
        raise HTTPException(422, "Unknown subject")
    item = RecitationItem(**payload.model_dump())
    db.add(item)
    db.flush()
    log_admin(db, admin, "create", "recitations", item.id, {"title": item.title})
    db.commit()
    return _item_out(item, None)


@router.delete("/admin/recitations/{item_id}", status_code=204, summary="Delete a text")
def admin_delete(item_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    item = db.get(RecitationItem, item_id)
    if item is None:
        raise HTTPException(404, "Text not found")
    db.delete(item)
    log_admin(db, admin, "delete", "recitations", item_id, {})
    db.commit()


@router.post("/admin/recitations/{item_id}/audio", summary="Upload the teacher's recorded recitation")
async def admin_audio(item_id: int, file: UploadFile = File(...), db: Session = Depends(get_db),
                      admin: User = Depends(require_admin)):
    item = db.get(RecitationItem, item_id)
    if item is None:
        raise HTTPException(404, "Text not found")
    name = file.filename or "audio"
    ext = ("." + name.rsplit(".", 1)[-1].lower()) if "." in name else ""
    if ext not in AUDIO_TYPES:
        raise HTTPException(422, f"Audio file expected ({', '.join(sorted(AUDIO_TYPES))})")
    data = await file.read(MAX_AUDIO * 3 + 1)
    if len(data) > MAX_AUDIO * 3:
        raise HTTPException(413, "File too large")
    stored = f"recitation-{item.id}-{uuid.uuid4().hex[:8]}{ext}"
    MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    (MEDIA_DIR / stored).write_bytes(data)
    item.audio_path = stored
    log_admin(db, admin, "upload", "recitations", item.id, {"file": stored})
    db.commit()
    return {"audio_path": stored}


@router.get("/admin/students/{user_id}/memorization", summary="A student's memorisation progress")
def admin_student_memo(user_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    user = db.get(User, user_id)
    if user is None or user.student_profile is None:
        raise HTTPException(404, "Student not found")
    rows = db.execute(select(MemorizationProgress, RecitationItem)
                      .join(RecitationItem, RecitationItem.id == MemorizationProgress.item_id)
                      .where(MemorizationProgress.student_id == user.student_profile.id)).all()
    return [{"title": i.title, "kind": i.kind, **recitation_service.progress_dict(p)} for p, i in rows]


"""Care & reading: private gratitude/drawing journal, safeguarding alerts for teachers, reading fluency."""
from __future__ import annotations

import base64
import binascii
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import require_admin, require_student
from app.database.session import get_db
from app.models import StudentProfile, User
from app.models.support import JournalEntry, ReadingCheck, ReadingPassage, SafeguardAlert
from app.services import reading_service, voice_service
from app.services.admin_log import log_admin
from app.services.passport_service import award, get_or_create_passport

router = APIRouter(prefix="/api", tags=["Care & reading"])

MAX_PNG = 400 * 1024
MAX_AUDIO = 8 * 1024 * 1024
JOURNAL_PROMPTS = [
    "شو إشي حلو صار معك اليوم؟",
    "مين الشخص اللي بتحب تشكره اليوم، وليش؟",
    "ارسم مكان بتحس فيه بالأمان.",
    "شو الإشي اللي تعلّمته اليوم وفرّحك؟",
    "ارسم حالك وإنت كبير، شو بتحب تكون؟",
    "اكتب أو ارسم ثلاث أشياء بتحبها.",
]


# ------------------------------------------------------------------ journal (private to the student)
class JournalIn(BaseModel):
    prompt: str = Field(default="", max_length=200)
    text: str = Field(default="", max_length=1000)
    drawing_png: str | None = Field(default=None, description="data:image/png;base64,... (optional)")


def _entry_out(e: JournalEntry) -> dict:
    return {"id": e.id, "prompt": e.prompt, "text": e.text, "has_drawing": e.drawing is not None,
            "created_at": e.created_at.isoformat()}


@router.get("/journal/prompt", summary="Today's gentle journal prompt")
def journal_prompt(profile: StudentProfile = Depends(require_student)):
    day = datetime.now(timezone.utc).toordinal()
    return {"prompt": JOURNAL_PROMPTS[(day + profile.id) % len(JOURNAL_PROMPTS)]}


@router.get("/journal", summary="My journal entries (only I can see them)")
def journal_list(profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    rows = db.scalars(select(JournalEntry).where(JournalEntry.student_id == profile.id)
                      .order_by(JournalEntry.created_at.desc()).limit(60))
    return [_entry_out(e) for e in rows]


@router.post("/journal", status_code=201, summary="Write or draw in my journal")
def journal_add(payload: JournalIn, profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    png = None
    if payload.drawing_png:
        raw = payload.drawing_png.split(",", 1)[-1]
        try:
            png = base64.b64decode(raw, validate=True)
        except (binascii.Error, ValueError) as e:
            raise HTTPException(422, "Bad drawing") from e
        if not png.startswith(b"\x89PNG") or len(png) > MAX_PNG:
            raise HTTPException(422, "Drawing must be a PNG under 400 KB")
    if not payload.text.strip() and png is None:
        raise HTTPException(422, "Write or draw something first")
    e = JournalEntry(student_id=profile.id, prompt=payload.prompt.strip(), text=payload.text.strip(), drawing=png)
    db.add(e)
    award(db, get_or_create_passport(db, profile), "journal_writer")
    db.commit()
    return _entry_out(e)


@router.get("/journal/{entry_id}/drawing", summary="The drawing of one of my entries (PNG)")
def journal_drawing(entry_id: int, profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    e = db.get(JournalEntry, entry_id)
    if e is None or e.student_id != profile.id or e.drawing is None:
        raise HTTPException(404, "Not found")
    return Response(e.drawing, media_type="image/png", headers={"Cache-Control": "private, max-age=3600"})


@router.delete("/journal/{entry_id}", status_code=204, summary="Delete one of my entries")
def journal_delete(entry_id: int, profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    e = db.get(JournalEntry, entry_id)
    if e is None or e.student_id != profile.id:
        raise HTTPException(404, "Not found")
    db.delete(e)
    db.commit()


# ------------------------------------------------------------------ safeguarding (teachers)
@router.get("/admin/safeguarding", summary="Worrying messages that need a caring adult")
def safeguarding_list(include_resolved: bool = False, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    q = (select(SafeguardAlert, User).join(StudentProfile, StudentProfile.id == SafeguardAlert.student_id)
         .join(User, User.id == StudentProfile.user_id).order_by(SafeguardAlert.created_at.desc()))
    if not include_resolved:
        q = q.where(SafeguardAlert.resolved.is_(False))
    return [{"id": a.id, "student": u.display_name, "user_id": u.id, "category": a.category, "excerpt": a.excerpt,
             "source": a.source, "created_at": a.created_at.isoformat(), "resolved": a.resolved, "note": a.note}
            for a, u in db.execute(q.limit(200)).all()]


class ResolveIn(BaseModel):
    note: str = Field(default="", max_length=500)


@router.post("/admin/safeguarding/{alert_id}/resolve", summary="Mark an alert as followed up")
def safeguarding_resolve(alert_id: int, payload: ResolveIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    a = db.get(SafeguardAlert, alert_id)
    if a is None:
        raise HTTPException(404, "Not found")
    a.resolved, a.note, a.resolved_at = True, payload.note.strip(), datetime.now(timezone.utc)
    log_admin(db, admin, "safeguarding_resolve", "safeguard_alert", a.id, {})
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ reading fluency
@router.get("/reading", summary="Reading passages for my grade, with my last result")
def reading_list(profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    out = []
    for p in db.scalars(select(ReadingPassage).where(ReadingPassage.grade_id == profile.grade_id).order_by(ReadingPassage.order_index)):
        last = db.scalar(select(ReadingCheck).where(ReadingCheck.student_id == profile.id, ReadingCheck.passage_id == p.id)
                         .order_by(ReadingCheck.created_at.desc()))
        out.append({"id": p.id, "title": p.title, "text": p.text, "words": len(p.text.split()),
                    "last": {"wcpm": last.wcpm, "accuracy": last.accuracy, "at": last.created_at.isoformat()} if last else None})
    return out


@router.post("/reading/{passage_id}/attempt", summary="Read a passage aloud: words correct per minute")
async def reading_attempt(passage_id: int, duration_ms: int = Form(..., ge=1000, le=600000), audio: UploadFile = File(...),
                          profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    p = db.get(ReadingPassage, passage_id)
    if p is None or p.grade_id != profile.grade_id:
        raise HTTPException(404, "Passage not found")
    data = await audio.read(MAX_AUDIO + 1)
    if len(data) > MAX_AUDIO:
        raise HTTPException(413, "Recording too long")
    try:
        transcript = await run_in_threadpool(voice_service.transcribe_accurate, data, "ar")
    except voice_service.VoiceUnavailable as e:
        raise HTTPException(503, "Speech recognition is not installed on this server") from e
    f = reading_service.score(p.text, transcript, duration_ms / 1000)
    check = ReadingCheck(student_id=profile.id, passage_id=p.id, words_total=f.words_total, words_correct=f.words_correct,
                         duration_s=duration_ms / 1000, wcpm=f.wcpm, accuracy=f.accuracy, transcript=transcript[:2000])
    db.add(check)
    award(db, get_or_create_passport(db, profile), "reader")
    db.commit()
    return {"wcpm": f.wcpm, "accuracy": f.accuracy, "words_total": f.words_total, "words_correct": f.words_correct,
            "band": reading_service.band(f.wcpm, profile.grade.number), "words": f.words, "transcript": transcript}

"""Local-AI helpers: notebook photo check (students) and textbook PDF -> lesson drafts (teachers)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth.dependencies import require_admin, require_student
from app.database.session import get_db
from app.models import StudentProfile, Subject, User
from app.services import pdf_lessons, vision_service
from app.services.admin_log import log_admin

router = APIRouter(prefix="/api", tags=["Local AI tools"])


@router.get("/notebook/status", summary="Is the notebook photo check available on this server?")
def notebook_status(_: StudentProfile = Depends(require_student)):
    return {"available": vision_service.available()}


@router.post("/notebook/check", summary="Look at a photo of my notebook and give kind feedback")
async def notebook_check(task: str = Form(..., min_length=1, max_length=300), image: UploadFile = File(...),
                         profile: StudentProfile = Depends(require_student)):
    data = await image.read(vision_service.MAX_BYTES + 1)
    if len(data) > vision_service.MAX_BYTES:
        raise HTTPException(413, "Image too large")
    if not vision_service.is_image(data):
        raise HTTPException(415, "Send a JPEG, PNG or WebP photo")
    try:
        return await run_in_threadpool(vision_service.check_notebook, data, task, profile.grade.number)
    except vision_service.VisionUnavailable as e:
        raise HTTPException(503, "Notebook check is not available on this server") from e


# ------------------------------------------------------------------ PDF -> lesson drafts
@router.post("/admin/pdf-import", summary="Upload a textbook PDF; returns its pages' text")
async def pdf_upload(file: UploadFile = File(...), _: User = Depends(require_admin)):
    data = await file.read(pdf_lessons.MAX_PDF_BYTES + 1)
    if len(data) > pdf_lessons.MAX_PDF_BYTES:
        raise HTTPException(413, "PDF too large")
    if not data.startswith(b"%PDF"):
        raise HTTPException(415, "Not a PDF file")
    token = pdf_lessons.store(data)
    try:
        pages = await run_in_threadpool(pdf_lessons.extract, token)
    except Exception as e:  # noqa: BLE001 - corrupt PDF
        raise HTTPException(422, "Could not read this PDF") from e
    return {"token": token, "pages": [{k: p[k] for k in ("page", "chars", "scanned")} | {"preview": p["text"][:160]}
                                      for p in pages]}


class DraftIn(BaseModel):
    token: str = Field(pattern="^[0-9a-f]{32}$")
    subject_id: int
    first_page: int = Field(ge=1)
    last_page: int = Field(ge=1)


@router.post("/admin/pdf-import/draft", summary="Draft one lesson from a page range (local AI, teacher reviews it)")
async def pdf_draft(payload: DraftIn, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    subject = db.get(Subject, payload.subject_id)
    if subject is None:
        raise HTTPException(404, "Subject not found")
    if payload.last_page < payload.first_page or payload.last_page - payload.first_page + 1 > pdf_lessons.MAX_PAGES_PER_DRAFT:
        raise HTTPException(422, f"Choose 1-{pdf_lessons.MAX_PAGES_PER_DRAFT} pages")
    try:
        text = await run_in_threadpool(pdf_lessons.page_text, payload.token, payload.first_page, payload.last_page)
    except FileNotFoundError as e:
        raise HTTPException(404, "Upload the PDF again") from e
    d = await run_in_threadpool(pdf_lessons.draft, text, subject)
    return {**d, "source_text": text[:3000]}


class QuestionDraft(BaseModel):
    prompt_ar: str = Field(min_length=1, max_length=300)
    prompt_en: str = Field(default="", max_length=300)
    options: list[dict[str, str]] = Field(min_length=2, max_length=4)
    correct_index: int = Field(ge=0, le=3)
    difficulty: int = Field(default=1, ge=1, le=3)
    explanation_ar: str = Field(default="", max_length=300)
    explanation_en: str = Field(default="", max_length=300)


class CartoonLine(BaseModel):
    speaker: str = Field(default="owl", pattern="^(owl|noor|sami)$")
    say_ar: str = Field(min_length=1, max_length=200)
    say_en: str = Field(default="", max_length=200)
    bg: str = Field(default="classroom", max_length=20)


class LessonDraftIn(BaseModel):
    subject_id: int
    title_ar: str = Field(min_length=2, max_length=150)
    title_en: str = Field(default="", max_length=150)
    summary_ar: str = Field(default="", max_length=400)
    summary_en: str = Field(default="", max_length=400)
    explain_ar: str = Field(min_length=2, max_length=1500)
    explain_en: str = Field(default="", max_length=1500)
    cartoon: list[CartoonLine] = Field(default_factory=list, max_length=8)
    questions: list[QuestionDraft] = Field(default_factory=list, max_length=8)


@router.post("/admin/pdf-import/lesson", status_code=201, summary="Save a reviewed draft as an unpublished lesson")
def pdf_save(payload: LessonDraftIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    subject = db.get(Subject, payload.subject_id)
    if subject is None:
        raise HTTPException(404, "Subject not found")
    for q in payload.questions:
        if q.correct_index >= len(q.options) or any(not o.get("ar", "").strip() for o in q.options):
            raise HTTPException(422, "Every question needs filled options and a valid answer")
    lesson = pdf_lessons.create_lesson(db, subject, payload.model_dump())
    log_admin(db, admin, "pdf_import_lesson", "lesson", lesson.id, {"subject_id": subject.id})
    db.commit()
    return {"lesson_id": lesson.id, "is_published": lesson.is_published}

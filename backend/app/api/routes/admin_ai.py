"""Admin tools powered by the local language model + teacher view of mentor chats."""
from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import require_admin
from app.database.session import get_db
from app.models import InteractiveActivity, MentorMessage, User
from app.schemas.learning import MentorMessageOut
from app.services import llm_service
from app.services.admin_log import log_admin

router = APIRouter(prefix="/api/admin", tags=["Admin - Local AI"])


class SuggestIn(BaseModel):
    activity_id: int
    count: int = Field(default=3, ge=1, le=5)


DRAFT_PROMPT = """You write multiple-choice quiz questions for Palestinian children in {grade}.
Lesson "{title_ar}" / "{title_en}":
{content}

Already existing questions (do not repeat them):
{existing}

Write {count} NEW questions that test this lesson only. Return JSON exactly like:
{{"questions": [{{"prompt_ar": "...", "prompt_en": "...",
  "options": [{{"ar": "...", "en": "..."}}, {{"ar": "...", "en": "..."}}, {{"ar": "...", "en": "..."}}],
  "correct_index": 0, "difficulty": 1, "explanation_ar": "...", "explanation_en": "..."}}]}}
Rules: 3 or 4 options, exactly one correct, correct_index is its 0-based position (vary it),
difficulty 1-3, short child-friendly wording, Arabic must be correct Modern Standard Arabic."""


def _clean_draft(q: dict, activity: InteractiveActivity, skill_id: int | None) -> dict | None:
    try:
        options = [{"ar": str(o["ar"]).strip(), "en": str(o["en"]).strip()} for o in q["options"]][:4]
        correct = int(q["correct_index"])
        if len(options) < 3 or not 0 <= correct < len(options) or not str(q["prompt_ar"]).strip():
            return None
        if len({o["ar"] for o in options}) != len(options):
            return None
        return {
            "activity_id": activity.id, "skill_id": skill_id,
            "prompt_ar": str(q["prompt_ar"]).strip(), "prompt_en": str(q.get("prompt_en", "")).strip() or str(q["prompt_ar"]).strip(),
            "options": options, "correct_index": correct,
            "difficulty": min(3, max(1, int(q.get("difficulty", 1)))),
            "explanation_ar": str(q.get("explanation_ar", "")).strip(),
            "explanation_en": str(q.get("explanation_en", "")).strip(),
        }
    except (KeyError, TypeError, ValueError):
        return None


@router.post("/ai/suggest-questions", summary="Draft new quiz questions with the local AI (not saved)")
async def suggest_questions(payload: SuggestIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    activity = db.get(InteractiveActivity, payload.activity_id)
    if activity is None:
        raise HTTPException(404, "Activity not found")
    if not llm_service.available():
        raise HTTPException(503, "The local AI model is not running (start Ollama)")
    lesson = activity.lesson
    content = "\n".join(f"- {c.body_ar} | {c.body_en}" for c in lesson.contents)[:2500]
    existing = "\n".join(f"- {q.prompt_ar}" for q in activity.questions)[:1500] or "-"
    skill_id = next((q.skill_id for q in activity.questions if q.skill_id), None)
    prompt = DRAFT_PROMPT.format(grade=lesson.subject.grade.name_en, title_ar=lesson.title_ar, title_en=lesson.title_en,
                                 content=content, existing=existing, count=payload.count)
    try:
        raw = await run_in_threadpool(llm_service.chat, [{"role": "user", "content": prompt}],
                                      json_mode=True, max_tokens=1600, temperature=0.6)
        items = json.loads(raw).get("questions", [])
    except llm_service.LLMUnavailable as e:
        raise HTTPException(503, str(e))
    except (ValueError, AttributeError):
        raise HTTPException(502, "The model returned an unreadable answer, try again")
    drafts = [d for d in (_clean_draft(q, activity, skill_id) for q in items if isinstance(q, dict)) if d]
    log_admin(db, admin, "ai_suggest", "questions", activity.id, {"returned": len(drafts)})
    db.commit()
    return {"drafts": drafts, "model": llm_service.status()["model"]}


@router.get("/students/{user_id}/mentor", response_model=list[MentorMessageOut],
            summary="A student's conversation with the mentor (for teachers)")
def student_mentor_messages(user_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    user = db.get(User, user_id)
    if user is None or user.student_profile is None:
        raise HTTPException(404, "Student not found")
    rows = db.scalars(select(MentorMessage).where(MentorMessage.student_id == user.student_profile.id)
                      .order_by(MentorMessage.id.desc()).limit(200)).all()
    return list(reversed(rows))

"""Turn pages of a textbook PDF into lesson *drafts* for the teacher to review.

1. ``extract`` reads the text of every page (PyMuPDF, offline). Scanned pages without a
   text layer are reported so the teacher knows to type those lessons by hand.
2. ``draft`` asks the local model for a structured lesson (title, explanation, cartoon
   lines, quiz questions) built *only* from the given pages. Without the model a simple
   rule-based draft is returned.
3. The teacher edits the draft; ``create_lesson`` stores it unpublished until approved.
"""
from __future__ import annotations

import json
import re
import uuid
from pathlib import Path

from sqlalchemy.orm import Session

from app.core.config import CACHE_DIR
from app.models import Lesson, Subject
from app.services import llm_service

PDF_DIR = CACHE_DIR / "pdf-imports"
MAX_PDF_BYTES = 60 * 1024 * 1024
MAX_PAGES_PER_DRAFT = 6
_TOKEN = re.compile(r"^[0-9a-f]{32}$")


def _path(token: str) -> Path:
    if not _TOKEN.match(token):
        raise ValueError("bad token")
    return PDF_DIR / f"{token}.pdf"


def store(data: bytes) -> str:
    PDF_DIR.mkdir(parents=True, exist_ok=True)
    token = uuid.uuid4().hex
    _path(token).write_bytes(data)
    return token


def extract(token: str) -> list[dict]:
    import fitz  # PyMuPDF

    pages = []
    with fitz.open(_path(token)) as doc:
        for i, page in enumerate(doc):
            text = re.sub(r"[ \t]+", " ", page.get_text("text")).strip()
            pages.append({"page": i + 1, "chars": len(text), "text": text[:4000], "scanned": len(text) < 20})
    return pages


def page_text(token: str, first: int, last: int) -> str:
    pages = extract(token)
    chosen = [p["text"] for p in pages if first <= p["page"] <= last]
    return "\n\n".join(chosen).strip()


DRAFT_PROMPT = """أنت تساعد معلّمًا فلسطينيًا في تحويل صفحات من كتاب {subject} للصف {grade} إلى درس رقمي قصير.
نص الصفحات:
<<<
{text}
>>>
اعتمد على هذا النص فقط. أعد JSON بهذا الشكل بالضبط:
{{"title_ar": "...", "title_en": "...", "summary_ar": "جملة واحدة", "summary_en": "one sentence",
  "explain_ar": "شرح بسيط في 3-4 جمل", "explain_en": "simple explanation in 3-4 sentences",
  "cartoon": [{{"speaker": "owl|noor|sami", "say_ar": "جملة قصيرة", "say_en": "short line"}}],
  "questions": [{{"prompt_ar": "...", "prompt_en": "...", "options": [{{"ar": "...", "en": "..."}}],
                 "correct_index": 0, "difficulty": 1, "explanation_ar": "...", "explanation_en": "..."}}]}}
قواعد: 3-5 أسطر كرتون، 3-5 أسئلة، لكل سؤال 3 خيارات وواحد صحيح فقط، لغة بسيطة للأطفال."""


def _clean_draft(data: dict, text: str) -> dict:
    def s(k: str, n: int = 400) -> str:
        return str(data.get(k) or "").strip()[:n]

    questions = []
    for q in data.get("questions") or []:
        opts = [o for o in (q.get("options") or []) if isinstance(o, dict) and str(o.get("ar", "")).strip()]
        try:
            ci = int(q.get("correct_index", 0))
        except (TypeError, ValueError):
            continue
        if len(opts) < 2 or not 0 <= ci < len(opts) or not str(q.get("prompt_ar", "")).strip():
            continue
        questions.append({"prompt_ar": str(q["prompt_ar"])[:300], "prompt_en": str(q.get("prompt_en") or "")[:300],
                          "options": [{"ar": str(o["ar"])[:120], "en": str(o.get("en") or o["ar"])[:120]} for o in opts[:4]],
                          "correct_index": ci, "difficulty": min(3, max(1, int(q.get("difficulty") or 1))),
                          "explanation_ar": str(q.get("explanation_ar") or "")[:300],
                          "explanation_en": str(q.get("explanation_en") or "")[:300]})
    cartoon = [{"speaker": c.get("speaker") if c.get("speaker") in ("owl", "noor", "sami") else "owl",
                "say_ar": str(c.get("say_ar") or "")[:200], "say_en": str(c.get("say_en") or "")[:200],
                "bg": "classroom"}
               for c in (data.get("cartoon") or []) if isinstance(c, dict) and str(c.get("say_ar") or "").strip()]
    draft = {"title_ar": s("title_ar", 150), "title_en": s("title_en", 150), "summary_ar": s("summary_ar"),
             "summary_en": s("summary_en"), "explain_ar": s("explain_ar", 1500), "explain_en": s("explain_en", 1500),
             "cartoon": cartoon[:6], "questions": questions[:6]}
    for k in ("title_ar", "summary_ar", "explain_ar"):
        if draft[k] and not llm_service.language_ok(draft[k], "ar", text):
            draft[k] = ""
    return draft


def rule_based_draft(text: str) -> dict:
    lines = [ln.strip() for ln in text.splitlines() if len(ln.strip()) > 2]
    title = lines[0][:150] if lines else "درس جديد"
    body = " ".join(lines[1:])[:1500]
    sentences = [x.strip() for x in re.split(r"(?<=[.!؟?])\s+", body) if len(x.strip()) > 8][:4]
    return {"title_ar": title, "title_en": "", "summary_ar": sentences[0] if sentences else title, "summary_en": "",
            "explain_ar": body, "explain_en": "",
            "cartoon": [{"speaker": ("owl", "noor", "sami")[i % 3], "say_ar": t, "say_en": "", "bg": "classroom"}
                        for i, t in enumerate(sentences)], "questions": []}


def draft(text: str, subject: Subject) -> dict:
    if not text.strip():
        return {**rule_based_draft(""), "source": "empty"}
    if llm_service.available():
        prompt = DRAFT_PROMPT.format(subject=subject.name_ar, grade=subject.grade.number, text=text[:6000])
        try:
            raw = llm_service.chat([{"role": "user", "content": prompt}], json_mode=True, max_tokens=1600)
            d = _clean_draft(json.loads(raw), text)
            if d["title_ar"] and d["explain_ar"]:
                return {**d, "source": "ai"}
        except (llm_service.LLMUnavailable, ValueError):
            pass
    return {**rule_based_draft(text), "source": "rules"}


def create_lesson(db: Session, subject: Subject, d: dict) -> Lesson:
    """Store a reviewed draft as an *unpublished* lesson (the teacher publishes it from the content editor)."""
    from app.database.seed import _add_lesson

    order = max((ls.order_index for ls in subject.lessons), default=-1) + 1
    questions = [[q["prompt_ar"], q.get("prompt_en") or q["prompt_ar"],
                  [[o["ar"], o.get("en") or o["ar"]] for o in q["options"]], q["correct_index"], q.get("difficulty", 1),
                  q.get("explanation_ar", ""), q.get("explanation_en", "")] for q in d.get("questions", [])]
    cartoon = [{"bg": c.get("bg", "classroom"), "speaker": c.get("speaker", "owl"), "say_ar": c["say_ar"],
                "say_en": c.get("say_en") or c["say_ar"]} for c in d.get("cartoon", []) if c.get("say_ar")]
    data = {"title_ar": d["title_ar"], "title_en": d.get("title_en") or d["title_ar"],
            "summary_ar": d.get("summary_ar", ""), "summary_en": d.get("summary_en", ""),
            "skill": [f"pdf{uuid.uuid4().hex[:8]}", d["title_ar"][:120], (d.get("title_en") or d["title_ar"])[:120]],
            "contents": [["text", d.get("explain_ar", ""), d.get("explain_en") or d.get("explain_ar", "")]],
            "questions": questions}
    if cartoon:
        data["cartoon"] = cartoon
    else:
        data["scenes"] = [["📖", d["title_ar"], data["title_en"]]]
    lesson = _add_lesson(db, subject, order, data, subject.grade.number)
    lesson.is_published = False
    return lesson

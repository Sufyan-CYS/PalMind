"""Literacy & family: quick level check (ASER-style), weekly messages for parents, leveled stories."""
from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import require_admin, require_student
from app.database.session import get_db
from app.models import Grade, Lesson, LessonProgress, StudentProfile, User
from app.models.literacy import LevelAssessment, Story, StoryRead
from app.services import aser

router = APIRouter(tags=["Literacy & family"])


def _grade(db: Session, number: int) -> Grade:
    g = db.scalar(select(Grade).where(Grade.number == number))
    if g is None:
        raise HTTPException(404, "Grade not found")
    return g


def _students(db: Session, grade: Grade) -> list[tuple[StudentProfile, User]]:
    return [tuple(r) for r in db.execute(select(StudentProfile, User).join(User, User.id == StudentProfile.user_id)
                                         .where(StudentProfile.grade_id == grade.id, User.is_active.is_(True))
                                         .order_by(User.display_name)).all()]


def _levels(db: Session, sids: list[int]) -> dict[tuple[int, str], list[LevelAssessment]]:
    out: dict[tuple[int, str], list[LevelAssessment]] = {}
    if not sids:
        return out
    for a in db.scalars(select(LevelAssessment).where(LevelAssessment.student_id.in_(sids))
                        .order_by(LevelAssessment.created_at, LevelAssessment.id)):
        out.setdefault((a.student_id, a.domain), []).append(a)
    return out


# ---------------------------------------------------------------- quick level check (ASER-style)
@router.get("/api/admin/levels/cards", summary="Cards and guide for the quick one-to-one level check")
def level_cards(card_set: str = "A", _: User = Depends(require_admin)):
    if card_set not in aser.CARDS:
        raise HTTPException(404, "Unknown card set")
    return {"set": card_set, "cards": aser.CARDS[card_set], "levels": aser.LEVELS, "guide": aser.GUIDE}


class LevelIn(BaseModel):
    student_user_id: int
    domain: str = Field(pattern="^(reading|math)$")
    level: int = Field(ge=0, le=4)
    card_set: str = Field(default="A", pattern="^(A|B)$")


@router.post("/api/admin/levels", status_code=201, summary="Save one child's level from the quick check")
def save_level(payload: LevelIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    profile = db.scalar(select(StudentProfile).where(StudentProfile.user_id == payload.student_user_id))
    if profile is None:
        raise HTTPException(404, "Student not found")
    row = LevelAssessment(student_id=profile.id, domain=payload.domain, level=payload.level,
                          card_set=payload.card_set, assessor_id=admin.id)
    db.add(row)
    db.commit()
    return {"id": row.id, "level": row.level, "label": aser.LEVELS[payload.domain][payload.level]["ar"]}


@router.get("/api/admin/levels/{grade_number}", summary="Class levels: each child's first and latest check, and the distribution")
def class_levels(grade_number: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    grade = _grade(db, grade_number)
    students = _students(db, grade)
    levels = _levels(db, [p.id for p, _ in students])
    rows = []
    dist = {d: {"first": [0] * 5, "latest": [0] * 5} for d in ("reading", "math")}
    for p, u in students:
        row = {"user_id": u.id, "name": u.display_name}
        for d in ("reading", "math"):
            checks = levels.get((p.id, d), [])
            first, latest = (checks[0], checks[-1]) if checks else (None, None)
            row[d] = {"first": first.level if first else None, "latest": latest.level if latest else None,
                      "checked_at": latest.created_at.isoformat() if latest else None, "count": len(checks)}
            if first:
                dist[d]["first"][first.level] += 1
                dist[d]["latest"][latest.level] += 1
        rows.append(row)
    return {"grade": grade.name_ar, "levels": aser.LEVELS, "students": rows, "distribution": dist}


# ---------------------------------------------------------------- weekly messages for parents
CALL_GUIDE = [
    "كيف كان الأسبوع بالبيت؟ في إشي فرّح طفلكم أو ضايقه؟",
    "اطلبوا من طفلكم يقرأ لكم جملة من قصة أو من دفتره، وشجّعوه على المحاولة.",
    "اسألوه: شو تعلّمت اليوم؟ وخلّوه يشرحلكم كأنه المعلّم.",
    "جرّبوا النشاط المقترح سوا عشر دقائق.",
    "إذا لاحظتوا تعب أو خوف أو قلّة نوم، احكوا معنا، إحنا معكم.",
]


@router.get("/api/admin/class/{grade_number}/parent-messages",
            summary="A short weekly message per child for the family (copy to WhatsApp/SMS) and a 5-minute call guide")
def parent_messages(grade_number: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    from app.api.routes.teacher import home_cards

    grade = _grade(db, grade_number)
    students = _students(db, grade)
    since = datetime.now(timezone.utc) - timedelta(days=7)
    sids = [p.id for p, _ in students]
    done: dict[int, list[str]] = {}
    if sids:
        for lp, lesson in db.execute(select(LessonProgress, Lesson).join(Lesson, Lesson.id == LessonProgress.lesson_id)
                                     .where(LessonProgress.student_id.in_(sids), LessonProgress.status == "completed",
                                            LessonProgress.completed_at >= since)):
            done.setdefault(lp.student_id, []).append(lesson.title_ar)
    levels = _levels(db, sids)
    cards = {c["user_id"]: c for c in home_cards(grade_number, db, admin)["cards"]}
    teacher = admin.display_name
    out = []
    for p, u in students:
        lessons = done.get(p.id, [])
        reading = levels.get((p.id, "reading"), [])
        weak = cards.get(u.id, {}).get("skills", [])
        activity = weak[0]["activity"] if weak else "اقرؤوا معًا قصة قصيرة عشر دقائق، واسألوا طفلكم عن أكثر جزء أعجبه."
        lines = [f"السلام عليكم، أهل {u.display_name} الكرام 🌱"]
        if lessons:
            shown = "، ".join(lessons[:3]) + ("…" if len(lessons) > 3 else "")
            lines.append(f"📚 دروس هالأسبوع ({len(lessons)}): {shown}")
        else:
            lines.append("📚 هالأسبوع ما في دروس جديدة بالمنصّة. خلّونا نرجع نتعلّم سوا خطوة خطوة 💪")
        if reading:
            label = aser.READING_LEVELS[reading[-1].level]["ar"]
            change = ""
            if len(reading) > 1 and reading[-1].level > reading[0].level:
                change = " ⬆️ تحسّن عن أول فحص!"
            lines.append(f"📖 مستوى القراءة: {label}{change}")
        if weak:
            lines.append(f"🎯 نركّز هالأسبوع على: {weak[0]['name_ar']}")
        lines.append(f"🏠 نشاط عشر دقائق بالبيت: {activity}")
        lines.append("💛 كلمة تشجيع وحدة كل يوم بتعمل فرق كبير. شكرًا إلكم!")
        lines.append(f"— {teacher}، PalMind")
        out.append({"user_id": u.id, "name": u.display_name, "lessons_this_week": len(lessons), "text": "\n".join(lines)})
    return {"grade": grade.name_ar, "since": since.date().isoformat(), "messages": out, "call_guide": CALL_GUIDE,
            "note": "رسالة قصيرة كل أسبوع ومكالمة خمس دقائق مع الأهل: في تجربة ببوتسوانا رفعت الرسائل مع المكالمات التعلّم، والرسائل وحدها لم تكفِ."}


# ---------------------------------------------------------------- leveled stories («اقرأ معي»)
def _sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!؟?])\s+", text.strip())
    return [p.strip() for p in parts if p.strip()]


def _story_out(s: Story, read: bool = False) -> dict:
    return {"id": s.id, "title": s.title, "level": s.level, "emoji": s.emoji, "source": s.source,
            "sentences": _sentences(s.text), "words": len(s.text.split()), "read": read}


@router.get("/api/stories", summary="Story shelf for the student, with the level that suits them")
def story_shelf(db: Session = Depends(get_db), profile: StudentProfile = Depends(require_student)):
    latest = db.scalar(select(LevelAssessment).where(LevelAssessment.student_id == profile.id,
                                                     LevelAssessment.domain == "reading")
                       .order_by(LevelAssessment.created_at.desc(), LevelAssessment.id.desc()).limit(1))
    suggested = aser.story_level_for(latest.level if latest else None, profile.grade.number)
    read_ids = set(db.scalars(select(StoryRead.story_id).where(StoryRead.student_id == profile.id)))
    stories = db.scalars(select(Story).order_by(Story.level, Story.id)).all()
    return {"suggested_level": suggested, "stories": [_story_out(s, s.id in read_ids) for s in stories]}


@router.get("/api/stories/{story_id}", summary="One story, split into sentences for read-along")
def story(story_id: int, db: Session = Depends(get_db), _: StudentProfile = Depends(require_student)):
    s = db.get(Story, story_id)
    if s is None:
        raise HTTPException(404, "Story not found")
    return _story_out(s)


class ReadIn(BaseModel):
    listened: bool = True


@router.post("/api/stories/{story_id}/read", summary="The child finished a story: record it and give points (once per story)")
def story_read(story_id: int, payload: ReadIn, db: Session = Depends(get_db),
               profile: StudentProfile = Depends(require_student)):
    from app.services import passport_service

    if db.get(Story, story_id) is None:
        raise HTTPException(404, "Story not found")
    first = db.scalar(select(StoryRead.id).where(StoryRead.student_id == profile.id, StoryRead.story_id == story_id)) is None
    db.add(StoryRead(student_id=profile.id, story_id=story_id, listened=payload.listened))
    points = 10 if first else 0
    if points:
        passport_service.add_points(db, profile, points)
    db.commit()
    return {"points_earned": points, "first_time": first}


class StoryIn(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    level: int = Field(ge=1, le=4)
    emoji: str = Field(default="📖", max_length=16)
    text: str = Field(min_length=10, max_length=3000)


@router.get("/api/admin/stories", summary="All stories, with how many children read each")
def admin_stories(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    counts: dict[int, int] = {}
    for sid in db.scalars(select(StoryRead.story_id)):
        counts[sid] = counts.get(sid, 0) + 1
    return [{**_story_out(s), "text": s.text, "reads": counts.get(s.id, 0)}
            for s in db.scalars(select(Story).order_by(Story.level, Story.id))]


@router.post("/api/admin/stories", status_code=201, summary="Add a story (written or AI-drafted, reviewed by the teacher)")
def add_story(payload: StoryIn, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    s = Story(title=payload.title.strip(), level=payload.level, emoji=payload.emoji or "📖",
              text=payload.text.strip(), source="teacher")
    db.add(s)
    db.commit()
    return _story_out(s)


@router.put("/api/admin/stories/{story_id}", summary="Edit a story")
def edit_story(story_id: int, payload: StoryIn, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    s = db.get(Story, story_id)
    if s is None:
        raise HTTPException(404, "Story not found")
    s.title, s.level, s.emoji, s.text = payload.title.strip(), payload.level, payload.emoji or "📖", payload.text.strip()
    db.commit()
    return _story_out(s)


@router.delete("/api/admin/stories/{story_id}", status_code=204, summary="Delete a story")
def delete_story(story_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    s = db.get(Story, story_id)
    if s is None:
        raise HTTPException(404, "Story not found")
    db.delete(s)
    db.commit()


LEVEL_HINT = {1: "3 جمل قصيرة جدًا، كل جملة 3 أو 4 كلمات سهلة",
              2: "5 جمل قصيرة بكلمات مألوفة",
              3: "7 جمل بسيطة فيها حوار قصير",
              4: "9 جمل، فيها بداية ومشكلة صغيرة ونهاية سعيدة"}
DRAFT_PROMPT = """اكتب قصة قصيرة للأطفال بالعربية الفصحى البسيطة عن: {topic}.
الطول: {hint}. بيئة فلسطينية دافئة (بيت، مدرسة، بحر، زيتون، أسرة، أصدقاء).
ممنوع: العنف، الحرب، الخوف الشديد، الأسماء التجارية. النهاية مطمئنة ولطيفة.
أعد JSON فقط: {{"title": "عنوان من كلمتين أو ثلاث", "emoji": "رمز تعبيري واحد", "text": "نص القصة"}}"""


class DraftIn(BaseModel):
    level: int = Field(ge=1, le=4)
    topic: str = Field(min_length=2, max_length=120)


@router.post("/api/admin/stories/draft", summary="The local AI drafts a leveled story; the teacher reviews it before saving")
def draft_story(payload: DraftIn, _: User = Depends(require_admin)):
    import json as _json

    from app.services import llm_service

    if not llm_service.available():
        raise HTTPException(503, "المرشد الذكي غير متاح الآن. اكتب القصة بنفسك أو شغّل Ollama.")
    prompt = DRAFT_PROMPT.format(topic=payload.topic.strip(), hint=LEVEL_HINT[payload.level])
    try:
        d = _json.loads(llm_service.chat([{"role": "user", "content": prompt}], json_mode=True, max_tokens=700))
    except (llm_service.LLMUnavailable, ValueError) as e:
        raise HTTPException(503, "ما قدر المرشد يكتب مسودّة هالمرة، جرّب مرة ثانية.") from e
    text = str(d.get("text") or "").strip()
    title = str(d.get("title") or payload.topic).strip()[:120]
    if len(text) < 20 or not llm_service.language_ok(text, "ar", prompt):
        raise HTTPException(503, "المسودّة طلعت مش مناسبة، جرّب موضوع ثاني.")
    return {"title": title, "emoji": str(d.get("emoji") or "📖")[:16], "level": payload.level, "text": text}

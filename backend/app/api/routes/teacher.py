"""Teacher class view: skill heatmap, remediation groups and printable worksheets."""
from __future__ import annotations

import random

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import require_admin
from app.database.session import get_db
from app.models import Grade, LearningSkill, Question, StudentProfile, StudentSkillProgress, Subject, User
from app.models.support import PlacementResult

router = APIRouter(prefix="/api/admin/class", tags=["Admin"])

WEAK = 0.5  # mastery below this (after at least one try) puts the student in the skill's support group
STRONG = 0.8  # mastery from here on: the student can be a peer buddy ("الصديق المعلّم") for that skill


@router.get("/{grade_number}", summary="Class heatmap: every student x every skill of a grade")
def class_overview(grade_number: int, subject_code: str | None = None, db: Session = Depends(get_db),
                   _: User = Depends(require_admin)):
    grade = db.scalar(select(Grade).where(Grade.number == grade_number))
    if grade is None:
        raise HTTPException(404, "Grade not found")
    skill_q = select(LearningSkill, Subject).join(Subject).where(Subject.grade_id == grade.id)
    if subject_code:
        skill_q = skill_q.where(Subject.code == subject_code)
    skills = db.execute(skill_q.order_by(Subject.order_index, LearningSkill.id)).all()
    students = db.execute(select(StudentProfile, User).join(User, User.id == StudentProfile.user_id)
                          .where(StudentProfile.grade_id == grade.id).order_by(User.display_name)).all()
    sids = [p.id for p, _ in students]
    progress = {(r.student_id, r.skill_id): r for r in db.scalars(
        select(StudentSkillProgress).where(StudentSkillProgress.student_id.in_(sids or [0])))}
    placements: dict[int, dict[str, int]] = {}
    for r in db.scalars(select(PlacementResult).where(PlacementResult.student_id.in_(sids or [0]))
                        .order_by(PlacementResult.created_at)):
        placements.setdefault(r.student_id, {})[r.subject_code] = r.placed_level

    rows, groups, strong = [], {s.id: [] for s, _ in skills}, {s.id: [] for s, _ in skills}
    for p, u in students:
        cells = []
        for s, _ in skills:
            sp = progress.get((p.id, s.id))
            m = round(sp.mastery, 2) if sp and sp.attempts else None
            cells.append(m)
            if m is not None and m < WEAK:
                groups[s.id].append({"user_id": u.id, "name": u.display_name, "mastery": m})
            if m is not None and m >= STRONG:
                strong[s.id].append({"user_id": u.id, "name": u.display_name, "mastery": m})
        rows.append({"user_id": u.id, "name": u.display_name, "cells": cells, "placement": placements.get(p.id, {})})
    skill_list = [{"id": s.id, "name_ar": s.name_ar, "name_en": s.name_en, "subject_code": subj.code,
                   "subject_ar": subj.name_ar, "subject_en": subj.name_en} for s, subj in skills]
    remediation = [{"skill": sk, "students": sorted(groups[sk["id"]], key=lambda x: x["mastery"]),
                    "buddies": sorted(strong[sk["id"]], key=lambda x: -x["mastery"])[:3]}
                   for sk in skill_list if groups[sk["id"]]]
    remediation.sort(key=lambda g: -len(g["students"]))
    return {"grade": {"number": grade.number, "name_ar": grade.name_ar, "name_en": grade.name_en},
            "skills": skill_list, "students": rows, "remediation_groups": remediation}


@router.get("/{grade_number}/worksheet", summary="Printable worksheet for one skill (questions + answer key)")
def worksheet(grade_number: int, skill_id: int, count: int = Query(8, ge=3, le=20), seed: int = 0,
              db: Session = Depends(get_db), _: User = Depends(require_admin)):
    skill = db.get(LearningSkill, skill_id)
    if skill is None or skill.subject.grade.number != grade_number:
        raise HTTPException(404, "Skill not found in this grade")
    qs = list(db.scalars(select(Question).where(Question.skill_id == skill_id).order_by(Question.difficulty, Question.id)))
    if not qs:  # skill has no tagged questions: use the subject's questions instead
        from app.models import InteractiveActivity, Lesson
        qs = list(db.scalars(select(Question).join(InteractiveActivity).join(Lesson)
                             .where(Lesson.subject_id == skill.subject_id).order_by(Question.difficulty, Question.id)))
    rnd = random.Random(seed or skill_id)
    picked = rnd.sample(qs, min(count, len(qs)))
    picked.sort(key=lambda q: q.difficulty)
    return {"skill": {"id": skill.id, "name_ar": skill.name_ar, "name_en": skill.name_en,
                      "subject_ar": skill.subject.name_ar, "subject_en": skill.subject.name_en},
            "grade_number": grade_number,
            "questions": [{"n": i + 1, "prompt_ar": q.prompt_ar, "prompt_en": q.prompt_en, "options": q.options,
                           "answer_index": q.correct_index} for i, q in enumerate(picked)]}


# ---------------------------------------------------------------- impact (before / after)
def _avg(xs: list[float]) -> float | None:
    return round(sum(xs) / len(xs), 1) if xs else None


@router.get("/{grade_number}/impact", summary="Before/after evidence per student and for the class (real data only)")
def impact(grade_number: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    from app.models import AssessmentResult, LessonProgress
    from app.models.support import ReadingCheck

    grade = db.scalar(select(Grade).where(Grade.number == grade_number))
    if grade is None:
        raise HTTPException(404, "Grade not found")
    students = db.execute(select(StudentProfile, User).join(User, User.id == StudentProfile.user_id)
                          .where(StudentProfile.grade_id == grade.id).order_by(User.display_name)).all()
    rows = []
    for p, u in students:
        quiz = [r.percent for r in db.scalars(select(AssessmentResult).where(AssessmentResult.student_id == p.id)
                                              .order_by(AssessmentResult.created_at))]
        reads = [r.wcpm for r in db.scalars(select(ReadingCheck).where(ReadingCheck.student_id == p.id)
                                            .order_by(ReadingCheck.created_at))]
        place: dict[str, list[int]] = {}
        for r in db.scalars(select(PlacementResult).where(PlacementResult.student_id == p.id).order_by(PlacementResult.created_at)):
            place.setdefault(r.subject_code, []).append(r.placed_level)
        done = db.query(LessonProgress).filter(LessonProgress.student_id == p.id, LessonProgress.status == "completed").count()
        rows.append({
            "user_id": u.id, "name": u.display_name, "lessons_completed": done, "quizzes": len(quiz),
            "quiz_start": _avg(quiz[:3]), "quiz_now": _avg(quiz[-3:]) if len(quiz) > 3 else None,
            "wcpm_start": reads[0] if reads else None, "wcpm_now": reads[-1] if len(reads) > 1 else None,
            "placement": {c: {"start": v[0], "now": v[-1] if len(v) > 1 else None} for c, v in place.items()},
        })
    with_quiz = [r for r in rows if r["quiz_now"] is not None and r["quiz_start"] is not None]
    with_read = [r for r in rows if r["wcpm_now"] is not None]
    summary = {
        "students": len(rows),
        "active": sum(1 for r in rows if r["quizzes"] or r["lessons_completed"]),
        "lessons_completed": sum(r["lessons_completed"] for r in rows),
        "quiz_start_avg": _avg([r["quiz_start"] for r in with_quiz]), "quiz_now_avg": _avg([r["quiz_now"] for r in with_quiz]),
        "quiz_improved": sum(1 for r in with_quiz if r["quiz_now"] > r["quiz_start"]), "quiz_compared": len(with_quiz),
        "wcpm_start_avg": _avg([r["wcpm_start"] for r in with_read]), "wcpm_now_avg": _avg([r["wcpm_now"] for r in with_read]),
        "wcpm_compared": len(with_read),
    }
    return {"grade": {"number": grade.number, "name_ar": grade.name_ar, "name_en": grade.name_en}, "summary": summary, "students": rows}


# ---------------------------------------------------------------- weekly plan per support group (Teaching at the Right Level)
OFFLINE_ACTIVITY = {
    "arabic": "بطاقات حروف وكلمات: كل زوج يبني كلمات من البطاقات ويقرأها بصوت عالٍ، ثم يكتبها في الدفتر.",
    "math": "ألعاب العدّ بالحصى أو الأغطية: تكوين الأعداد، والجمع والطرح بالأشياء الملموسة، ثم الرسم في الدفتر.",
    "english": "Word cards and a picture game: say the word, act it out, then match and write it.",
    "science": "تجربة بسيطة بمواد من البيئة (ماء، تراب، بذور) مع ملاحظة ورسم النتائج.",
    "islamic": "حلقة قصيرة للمراجعة الشفهية مع المعلّم، وبطاقات للقيم والآداب.",
    "national": "خريطة مرسومة على الورق وحوار عن البيت والحي والوطن.",
}


@router.get("/{grade_number}/weekly-plan", summary="A 5-day plan for each support group, with peer buddies")
def weekly_plan(grade_number: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    from app.models import InteractiveActivity, Lesson

    data = class_overview(grade_number, None, db, admin)
    plans = []
    for g in data["remediation_groups"][:6]:
        sk = g["skill"]
        lessons = list(db.scalars(select(Lesson).join(InteractiveActivity).join(Question)
                                  .where(Question.skill_id == sk["id"], Lesson.is_published.is_(True)).distinct().order_by(Lesson.order_index)))
        first = lessons[0] if lessons else None
        lesson_name = first.title_ar if first else sk["name_ar"]
        days = [
            {"day": 1, "title": "مراجعة مع الفيديو الكرتوني", "detail": f"شاهدوا درس «{lesson_name}» معًا، ثم أعيدوا شرح الفكرة بكلمات الأطفال.", "lesson_id": first.id if first else None},
            {"day": 2, "title": "تدريب قصير في المنصّة", "detail": "تدريبات الدرس على التابلت بالأزواج؛ يجلس كل طفل بجانب صديقه المعلّم.", "lesson_id": first.id if first else None},
            {"day": 3, "title": "نشاط بدون أجهزة", "detail": OFFLINE_ACTIVITY.get(sk["subject_code"], "نشاط جماعي قصير بمواد بسيطة."), "lesson_id": None},
            {"day": 4, "title": "لعبة أو مختبر", "detail": "لعبة المادة في قاعة الألعاب أو تجربة في المختبر، مع تشجيع على الجهد.", "lesson_id": None},
            {"day": 5, "title": "ورقة عمل قصيرة واحتفال", "detail": "ورقة العمل المطبوعة لهذه المهارة، ثم يُكتب اسم كل متقدّم على شجرة زيتون الصف.", "lesson_id": None},
        ]
        plans.append({"skill": sk, "students": g["students"], "buddies": g.get("buddies", []), "days": days})
    return {"grade": data["grade"], "plans": plans}


@router.post("/students/{user_id}/peer-tutor", summary="Thank a student who helped classmates: «معلّم صغير» badge")
def peer_tutor(user_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    from app.services.admin_log import log_admin
    from app.services.passport_service import award, get_or_create_passport

    u = db.get(User, user_id)
    if u is None or u.student_profile is None:
        raise HTTPException(404, "Student not found")
    ach = award(db, get_or_create_passport(db, u.student_profile), "peer_tutor")
    log_admin(db, admin, "peer_tutor_badge", "student", u.id, {})
    db.commit()
    return {"awarded": ach is not None}


# ---------------------------------------------------------------- AI lesson plan (teacher assistant)
class PlanIn(BaseModel):
    skill_id: int
    minutes: int = Field(default=40, ge=15, le=90)
    devices: bool = Field(default=False, description="are tablets available in this lesson?")


PLAN_PROMPT = """أنت مساعد لمعلّم فلسطيني في {grade} يعلّم أطفالًا عادوا للمدرسة بعد انقطاع.
اكتب خطة حصة مدتها {minutes} دقيقة لمهارة «{skill}» في مادة {subject}. {devices}
راعِ الدعم النفسي: بداية هادئة، مدح الجهد، عمل بالأزواج. أعد JSON فقط بهذا الشكل:
{{"objective": "هدف واحد واضح", "warmup": "نشاط افتتاحي هادئ (5 دقائق)",
  "steps": ["خطوة 1", "خطوة 2", "خطوة 3"], "pairs_activity": "نشاط بالأزواج بمواد بسيطة",
  "check": "طريقة سريعة للتأكد من الفهم", "support": "كيف أساعد الطفل الذي يجد صعوبة", "closing": "ختام إيجابي"}}
اكتب بالعربية الفصحى البسيطة فقط."""


def _template_plan(skill: str, subject_code: str, minutes: int) -> dict:
    return {
        "objective": f"أن يتقن الطفل مهارة «{skill}» بخطوات صغيرة.",
        "warmup": "دقيقة تنفّس هادئ، ثم سؤال: «كيف حاسس اليوم؟» بكلمة واحدة.",
        "steps": ["تذكير قصير بالفكرة مع مثال من حياة الأطفال.", "تمرين موجَّه على اللوح بمشاركة الأطفال.",
                  "تمرين فردي قصير مع جولة المعلّم للمساعدة."],
        "pairs_activity": OFFLINE_ACTIVITY.get(subject_code, "نشاط بالأزواج بمواد بسيطة من البيئة."),
        "check": "ثلاثة أسئلة سريعة على بطاقات؛ يرفع الطفل البطاقة الصحيحة.",
        "support": "أجلس الطفل بجانب «صديق معلّم»، وقسّم المهمة لخطوات أصغر، وامدح كل محاولة.",
        "closing": f"كل طفل يقول إشي تعلّمه اليوم، ونسقي شجرة زيتون الصف ({minutes} دقيقة).",
        "source": "template",
    }


@router.post("/{grade_number}/lesson-plan", summary="Teacher assistant: a lesson plan for a weak skill (local AI or template)")
def lesson_plan(grade_number: int, payload: PlanIn, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    import json as _json

    from app.services import llm_service

    skill = db.get(LearningSkill, payload.skill_id)
    if skill is None or skill.subject.grade.number != grade_number:
        raise HTTPException(404, "Skill not found in this grade")
    base = _template_plan(skill.name_ar, skill.subject.code, payload.minutes)
    if not llm_service.available():
        return base
    prompt = PLAN_PROMPT.format(grade=skill.subject.grade.name_ar, minutes=payload.minutes, skill=skill.name_ar,
                                subject=skill.subject.name_ar,
                                devices="تتوفر أجهزة تابلت لبعض الوقت." if payload.devices else "لا تتوفر أجهزة في هذه الحصة.")
    try:
        raw = llm_service.chat([{"role": "user", "content": prompt}], json_mode=True, max_tokens=900)
        d = _json.loads(raw)
    except (llm_service.LLMUnavailable, ValueError):
        return base
    out = {}
    for k in ("objective", "warmup", "pairs_activity", "check", "support", "closing"):
        v = str(d.get(k) or "").strip()[:400]
        out[k] = v if v and llm_service.language_ok(v, "ar", prompt) else base[k]
    steps = [str(x).strip()[:300] for x in (d.get("steps") or []) if str(x).strip()]
    steps = [x for x in steps if llm_service.language_ok(x, "ar", prompt)][:6]
    out["steps"] = steps or base["steps"]
    out["source"] = "ai"
    return out


# ---------------------------------------------------------------- home cards for caregivers
HOME_ACTIVITY = {
    "arabic": "اقرؤوا معًا كلمة أو جملة من الدرس كل يوم، واطلبوا من الطفل أن يبحث عن الحرف في أسماء الأشياء في البيت.",
    "math": "عدّوا معًا أشياء من البيت (ملاعق، حبات زيتون)، واجمعوا واطرحوا بها خلال الطبخ أو اللعب.",
    "english": "Say three English words a day together (colours, numbers, family) and point to them at home.",
    "science": "لاحظوا معًا شيئًا من الطبيعة (نبتة، سماء، ماء) واسألوا الطفل: ماذا ترى؟ لماذا؟",
    "islamic": "استمعوا معًا لتلاوة السورة من المعلّم، وردّدوها بهدوء قبل النوم.",
    "national": "احكوا للطفل حكاية عن الحي أو القرية، واطلبوا منه أن يرسمها.",
}


@router.get("/{grade_number}/home-cards", summary="Printable home-activity cards for each child's weakest skills")
def home_cards(grade_number: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    data = class_overview(grade_number, None, db, admin)
    cards = []
    for row in data["students"]:
        weak = sorted([(m, sk) for m, sk in zip(row["cells"], data["skills"]) if m is not None and m < 0.6], key=lambda x: x[0])[:2]
        cards.append({"user_id": row["user_id"], "name": row["name"],
                      "skills": [{"name_ar": sk["name_ar"], "subject_ar": sk["subject_ar"],
                                  "activity": HOME_ACTIVITY.get(sk["subject_code"], "خصّصوا عشر دقائق يوميًّا للتعلّم واللعب معًا.")}
                                 for _, sk in weak]})
    return {"grade": data["grade"], "cards": cards,
            "note": "عشر دقائق يوميًّا من اللعب والتعلّم مع الطفل، مع كثير من التشجيع، تصنع فرقًا كبيرًا."}

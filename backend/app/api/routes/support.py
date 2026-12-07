"""Return-to-school support: placement test, wellbeing check-ins, calm activity, class olive tree."""
from __future__ import annotations

from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.dependencies import require_admin, require_student
from app.database.session import get_db
from app.models import LearningPassport, StudentProfile, User
from app.models.support import PlacementResult, WellbeingCheckin
from app.schemas.catalog import QuestionPublic
from app.services import placement_service as ps
from app.services.passport_service import award, get_or_create_passport

router = APIRouter(prefix="/api", tags=["Return-to-school support"])

MOODS = ("happy", "calm", "tired", "sad", "angry", "worried")
LOW_MOODS = {"sad", "angry", "worried"}


# ---------------------------------------------------------------- placement
class PlacementAnswer(BaseModel):
    question_id: int
    selected_index: int = Field(ge=0, le=9)


class PlacementStep(BaseModel):
    subject_code: str = Field(pattern="^(arabic|math|english)$")
    answers: list[PlacementAnswer] = Field(default_factory=list, max_length=ps.MAX_QUESTIONS + 2)


@router.get("/placement/status", summary="Which core subjects still need a placement test, and the results so far")
def placement_status(profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    results = ps.latest_results(db, profile)
    return {
        "enrolled_grade": profile.grade.number,
        "subjects": [{"subject_code": c, "done": c in results,
                      "placed_level": results[c].placed_level if c in results else None} for c in ps.CORE_SUBJECTS],
        "needs_placement": any(c not in results for c in ps.CORE_SUBJECTS),
        "plan": ps.remediation_plan(db, profile),
    }


@router.post("/placement/next", summary="Adaptive placement: grade the answers so far, return the next question or the result")
def placement_next(payload: PlacementStep, profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    enrolled = profile.grade.number
    state, graded = ps.replay(db, enrolled, [a.model_dump() for a in payload.answers])
    if state.level is not None:
        q = ps.pick_question(db, payload.subject_code, state.level, state.asked, seed=profile.id * 31 + len(graded))
        if q is not None:
            return {"done": False, "question": QuestionPublic.model_validate(q).model_dump(),
                    "asked": len(graded), "max": ps.MAX_QUESTIONS}
        state.lo = max(state.lo, 0)  # no questions at that level: stop with what we know
    result = PlacementResult(student_id=profile.id, subject_code=payload.subject_code, enrolled_grade=enrolled,
                             placed_level=state.lo, answers=graded)
    db.add(result)
    db.flush()
    new = []
    if all(c in ps.latest_results(db, profile) for c in ps.CORE_SUBJECTS):
        if ach := award(db, get_or_create_passport(db, profile), "placement_done"):
            new.append(ach)
    db.commit()
    return {"done": True, "placed_level": state.lo, "enrolled_grade": enrolled, "asked": len(graded),
            "gap": max(0, enrolled - state.lo), "new_achievements": new}


# ---------------------------------------------------------------- wellbeing
class CheckinIn(BaseModel):
    mood: str = Field(pattern="^(" + "|".join(MOODS) + ")$")
    note: str = Field(default="", max_length=300)


@router.get("/wellbeing/today", summary="Did I already tell how I feel today?")
def wellbeing_today(profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    c = db.scalar(select(WellbeingCheckin).where(WellbeingCheckin.student_id == profile.id,
                                                 WellbeingCheckin.day == date.today()))
    return {"mood": c.mood if c else None}


@router.post("/wellbeing/checkin", summary="Daily mood check-in (one per day, can be changed)")
def wellbeing_checkin(payload: CheckinIn, profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    c = db.scalar(select(WellbeingCheckin).where(WellbeingCheckin.student_id == profile.id,
                                                 WellbeingCheckin.day == date.today()))
    if c is None:
        c = WellbeingCheckin(student_id=profile.id, day=date.today(), mood=payload.mood, note=payload.note.strip())
        db.add(c)
    else:
        c.mood, c.note = payload.mood, payload.note.strip()
    db.commit()
    return {"mood": c.mood, "suggest_calm": c.mood in LOW_MOODS}


@router.get("/admin/wellbeing", summary="Gentle signals for the teacher (no diagnosis)")
def admin_wellbeing(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    since = date.today() - timedelta(days=6)
    rows = db.execute(select(WellbeingCheckin, User).join(StudentProfile, StudentProfile.id == WellbeingCheckin.student_id)
                      .join(User, User.id == StudentProfile.user_id).where(WellbeingCheckin.day >= since)).all()
    per_student: dict[int, dict] = {}
    totals = {m: 0 for m in MOODS}
    for c, u in rows:
        totals[c.mood] += 1
        s = per_student.setdefault(u.id, {"user_id": u.id, "name": u.display_name, "low": 0, "days": 0, "last": None})
        s["days"] += 1
        s["low"] += c.mood in LOW_MOODS
        s["last"] = max(s["last"] or c.day.isoformat(), c.day.isoformat())
    alerts = sorted([s for s in per_student.values() if s["low"] >= 3], key=lambda s: -s["low"])
    return {"since": since.isoformat(), "totals": totals, "alerts": alerts}


# ---------------------------------------------------------------- class olive tree (shared goal)
TREE_STAGES = [0, 300, 900, 1800, 3200, 5000]  # class points needed for each growth stage


@router.get("/class/tree", summary="My class's shared olive tree: grows with everyone's points")
def class_tree(profile: StudentProfile = Depends(require_student), db: Session = Depends(get_db)):
    total, members = db.execute(
        select(func.coalesce(func.sum(LearningPassport.points), 0), func.count(LearningPassport.id))
        .join(StudentProfile, StudentProfile.id == LearningPassport.student_id)
        .where(StudentProfile.grade_id == profile.grade_id)).one()
    stage = max(i for i, need in enumerate(TREE_STAGES) if total >= need)
    nxt = TREE_STAGES[stage + 1] if stage + 1 < len(TREE_STAGES) else None
    mine = get_or_create_passport(db, profile).points
    db.commit()
    return {"grade_name_ar": profile.grade.name_ar, "grade_name_en": profile.grade.name_en, "points": int(total),
            "members": int(members), "stage": stage, "max_stage": len(TREE_STAGES) - 1, "next_stage_points": nxt,
            "my_points": mine, "olives": min(40, int(total) // 120)}


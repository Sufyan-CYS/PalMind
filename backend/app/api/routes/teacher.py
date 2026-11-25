"""Teacher class view: skill heatmap, remediation groups and printable worksheets."""
from __future__ import annotations

import random

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import require_admin
from app.database.session import get_db
from app.models import Grade, LearningSkill, Question, StudentProfile, StudentSkillProgress, Subject, User
from app.models.support import PlacementResult

router = APIRouter(prefix="/api/admin/class", tags=["Admin"])

WEAK = 0.5  # mastery below this (after at least one try) puts the student in the skill's support group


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

    rows, groups = [], {s.id: [] for s, _ in skills}
    for p, u in students:
        cells = []
        for s, _ in skills:
            sp = progress.get((p.id, s.id))
            m = round(sp.mastery, 2) if sp and sp.attempts else None
            cells.append(m)
            if m is not None and m < WEAK:
                groups[s.id].append({"user_id": u.id, "name": u.display_name, "mastery": m})
        rows.append({"user_id": u.id, "name": u.display_name, "cells": cells, "placement": placements.get(p.id, {})})
    skill_list = [{"id": s.id, "name_ar": s.name_ar, "name_en": s.name_en, "subject_code": subj.code,
                   "subject_ar": subj.name_ar, "subject_en": subj.name_en} for s, subj in skills]
    remediation = [{"skill": sk, "students": sorted(groups[sk["id"]], key=lambda x: x["mastery"])}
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

"""Games, virtual labs ('مختبر بلا مختبر') and 3D books."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.adaptive_learning.engine import bkt_update, P_INIT
from app.auth.dependencies import get_current_user, require_student
from app.database.session import get_db
from app.models import (
    EducationalBook,
    EducationalGame,
    GameResult,
    LabExperiment,
    LabResult,
    StudentProfile,
    StudentSkillProgress,
    Subject,
    User,
    VirtualLab,
)
from app.schemas.catalog import BookDetail, BookOut, GameOut, LabDetail, LabOut
from app.schemas.learning import ActivityRewardOut, GameResultIn, LabResultIn
from app.services import access
from app.services.passport_service import add_points

router = APIRouter(prefix="/api", tags=["Games, Labs & Books"])


def _profile(user: User) -> StudentProfile | None:
    return user.student_profile if user.role == "student" else None


# ---------------- games ----------------
@router.get("/games", response_model=list[GameOut], summary="Educational games for my grade")
def list_games(subject_id: int | None = None, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    profile = _profile(user)
    stmt = select(EducationalGame).join(Subject)
    if profile is not None:
        stmt = stmt.where(Subject.grade_id == profile.grade_id)
    if subject_id is not None:
        stmt = stmt.where(EducationalGame.subject_id == subject_id)
    return db.scalars(stmt.order_by(Subject.order_index, EducationalGame.id)).all()


@router.get("/games/{game_id}", response_model=GameOut)
def get_game(game_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    game = db.get(EducationalGame, game_id)
    if game is None:
        raise HTTPException(404, "Game not found")
    access.ensure_subject_access(_profile(user), game.subject)
    return game


@router.post("/games/{game_id}/results", response_model=ActivityRewardOut, summary="Save a game score")
def game_result(game_id: int, payload: GameResultIn, profile: StudentProfile = Depends(require_student),
                db: Session = Depends(get_db)):
    game = db.get(EducationalGame, game_id)
    if game is None:
        raise HTTPException(404, "Game not found")
    access.ensure_subject_access(profile, game.subject)
    if payload.score > payload.max_score:
        raise HTTPException(422, "score cannot exceed max_score")
    if payload.client_ref:
        prev = db.scalar(select(GameResult).where(GameResult.client_ref == payload.client_ref))
        if prev:
            return ActivityRewardOut(id=prev.id, points_earned=0, new_achievements=[])
    res = GameResult(student_id=profile.id, game_id=game.id, score=payload.score, max_score=payload.max_score,
                     duration_sec=payload.duration_sec, client_ref=payload.client_ref)
    db.add(res)
    ratio = payload.score / payload.max_score
    if game.skill_id:  # a good game run is evidence of the skill
        row = db.scalar(select(StudentSkillProgress).where(StudentSkillProgress.student_id == profile.id,
                                                           StudentSkillProgress.skill_id == game.skill_id))
        if row is None:
            row = StudentSkillProgress(student_id=profile.id, skill_id=game.skill_id, mastery=P_INIT,
                                       attempts=0, correct=0)
            db.add(row)
        row.mastery = bkt_update(row.mastery, ratio >= 0.7)
        row.attempts += 1
        row.correct += int(ratio >= 0.7)
    points = round(game.points * ratio)
    _, new = add_points(db, profile, points, game_played=True)
    db.commit()
    return ActivityRewardOut(id=res.id, points_earned=points, new_achievements=new)


# ---------------- virtual labs ----------------
@router.get("/labs", response_model=list[LabOut], summary="Virtual labs available for my grade")
def list_labs(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    profile = _profile(user)
    stmt = select(VirtualLab).order_by(VirtualLab.id)
    if profile is not None:
        g = profile.grade.number
        stmt = stmt.where(VirtualLab.min_grade <= g, VirtualLab.max_grade >= g)
    return db.scalars(stmt).all()


@router.get("/labs/{lab_id}", response_model=LabDetail, summary="Lab with its experiments")
def get_lab(lab_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    lab = db.get(VirtualLab, lab_id)
    if lab is None:
        raise HTTPException(404, "Lab not found")
    access.ensure_grade_range(_profile(user), lab.min_grade, lab.max_grade)
    return lab


@router.post("/labs/{lab_id}/results", response_model=ActivityRewardOut, summary="Save an experiment result")
def lab_result(lab_id: int, payload: LabResultIn, profile: StudentProfile = Depends(require_student),
               db: Session = Depends(get_db)):
    lab = db.get(VirtualLab, lab_id)
    if lab is None:
        raise HTTPException(404, "Lab not found")
    access.ensure_grade_range(profile, lab.min_grade, lab.max_grade)
    exp = db.get(LabExperiment, payload.experiment_id)
    if exp is None or exp.lab_id != lab.id:
        raise HTTPException(422, "Experiment does not belong to this lab")
    if payload.client_ref:
        prev = db.scalar(select(LabResult).where(LabResult.client_ref == payload.client_ref))
        if prev:
            return ActivityRewardOut(id=prev.id, points_earned=0, new_achievements=[])
    first_success = payload.success and not db.scalar(select(LabResult.id).where(
        LabResult.student_id == profile.id, LabResult.experiment_id == exp.id, LabResult.success.is_(True)))
    res = LabResult(student_id=profile.id, experiment_id=exp.id, observations=payload.observations,
                    conclusion=payload.conclusion, success=payload.success, client_ref=payload.client_ref)
    db.add(res)
    points = 40 if first_success else (10 if payload.success else 5)
    _, new = add_points(db, profile, points, lab_completed=bool(first_success))
    db.commit()
    return ActivityRewardOut(id=res.id, points_earned=points, new_achievements=new)


# ---------------- 3D books ----------------
@router.get("/books", response_model=list[BookOut], summary="3D books for my grade")
def list_books(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    profile = _profile(user)
    stmt = select(EducationalBook).order_by(EducationalBook.id)
    if profile is not None:
        g = profile.grade.number
        stmt = stmt.where(EducationalBook.min_grade <= g, EducationalBook.max_grade >= g)
    return db.scalars(stmt).all()


@router.get("/books/{book_id}", response_model=BookDetail, summary="A book with its pages")
def get_book(book_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    book = db.get(EducationalBook, book_id)
    if book is None:
        raise HTTPException(404, "Book not found")
    access.ensure_grade_range(_profile(user), book.min_grade, book.max_grade)
    return book

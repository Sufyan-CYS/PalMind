"""Generic, audited CRUD for every kind of educational content (admin only).

Each resource gets:  GET list (with optional parent filter) / GET one / POST / PUT / DELETE
under ``/api/admin/content/{resource}``. Foreign keys are enforced by SQLite, and
integrity errors are returned as 409 instead of crashing.

NOTE: no ``from __future__ import annotations`` here - FastAPI must see the real
(locally created) schema classes in the endpoint signatures.
"""
from dataclasses import dataclass
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.dependencies import require_admin
from app.database.session import Base, get_db
from app.models import (
    Avatar,
    BookPage,
    EducationalBook,
    EducationalGame,
    EducationalVideo,
    InteractiveActivity,
    LabExperiment,
    LearningContent,
    LearningSkill,
    Lesson,
    Question,
    Subject,
    User,
    VirtualLab,
)
from app.schemas import admin as s
from app.services.admin_log import log_admin

router = APIRouter(prefix="/api/admin/content", tags=["Admin - Content CRUD"])


@dataclass
class Resource:
    name: str
    model: type[Base]
    schema_in: type[BaseModel]
    parent_field: str | None = None
    order_by: str = "id"


RESOURCES = [
    Resource("subjects", Subject, s.SubjectIn, "grade_id", "order_index"),
    Resource("lessons", Lesson, s.LessonIn, "subject_id", "order_index"),
    Resource("contents", LearningContent, s.ContentIn, "lesson_id", "order_index"),
    Resource("videos", EducationalVideo, s.VideoIn, "lesson_id"),
    Resource("activities", InteractiveActivity, s.ActivityIn, "lesson_id", "order_index"),
    Resource("questions", Question, s.QuestionIn, "activity_id"),
    Resource("skills", LearningSkill, s.SkillIn, "subject_id"),
    Resource("games", EducationalGame, s.GameIn, "subject_id"),
    Resource("labs", VirtualLab, s.LabIn),
    Resource("experiments", LabExperiment, s.ExperimentIn, "lab_id", "order_index"),
    Resource("books", EducationalBook, s.BookIn),
    Resource("pages", BookPage, s.BookPageIn, "book_id", "page_number"),
    Resource("avatars", Avatar, s.AvatarIn),
]


def _register(res: Resource) -> None:
    Out = s.with_id(res.schema_in)
    Update = s.partial(res.schema_in)
    In = res.schema_in
    model = res.model

    def get_obj(db: Session, obj_id: int):
        obj = db.get(model, obj_id)
        if obj is None:
            raise HTTPException(404, f"{res.name[:-1]} not found")
        return obj

    def commit(db: Session) -> None:
        try:
            db.commit()
        except IntegrityError as e:
            db.rollback()
            raise HTTPException(409, f"Integrity error: {str(e.orig)[:200]}")

    @router.get(f"/{res.name}", response_model=list[Out], summary=f"List {res.name}", name=f"list_{res.name}")
    def list_items(parent_id: int | None = Query(None, description=f"Filter by {res.parent_field}"),
                   db: Session = Depends(get_db), _: User = Depends(require_admin)):
        stmt = select(model)
        if parent_id is not None and res.parent_field:
            stmt = stmt.where(getattr(model, res.parent_field) == parent_id)
        return db.scalars(stmt.order_by(getattr(model, res.order_by), model.id).limit(1000)).all()

    @router.get(f"/{res.name}/{{obj_id}}", response_model=Out, summary=f"Get one of {res.name}", name=f"get_{res.name}")
    def get_item(obj_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
        return get_obj(db, obj_id)

    @router.post(f"/{res.name}", response_model=Out, status_code=201, summary=f"Create {res.name[:-1]}",
                 name=f"create_{res.name}")
    def create_item(payload: In, db: Session = Depends(get_db), admin: User = Depends(require_admin)):  # type: ignore[valid-type]
        obj = model(**payload.model_dump())
        db.add(obj)
        try:
            db.flush()
        except IntegrityError as e:
            db.rollback()
            raise HTTPException(409, f"Integrity error: {str(e.orig)[:200]}")
        log_admin(db, admin, "create", res.name, obj.id, _summary(payload.model_dump()))
        commit(db)
        return obj

    @router.put(f"/{res.name}/{{obj_id}}", response_model=Out, summary=f"Update {res.name[:-1]}",
                name=f"update_{res.name}")
    def update_item(obj_id: int, payload: Update, db: Session = Depends(get_db),  # type: ignore[valid-type]
                    admin: User = Depends(require_admin)):
        obj = get_obj(db, obj_id)
        data = payload.model_dump(exclude_unset=True)
        for k, v in data.items():
            if v is None and k in In.model_fields and In.model_fields[k].is_required():
                raise HTTPException(422, f"{k} cannot be null")
            setattr(obj, k, v)
        log_admin(db, admin, "update", res.name, obj.id, _summary(data))
        commit(db)
        db.refresh(obj)
        return obj

    @router.delete(f"/{res.name}/{{obj_id}}", status_code=204, summary=f"Delete {res.name[:-1]}",
                   name=f"delete_{res.name}")
    def delete_item(obj_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
        obj = get_obj(db, obj_id)
        db.delete(obj)
        log_admin(db, admin, "delete", res.name, obj_id, {})
        commit(db)


def _summary(data: dict[str, Any]) -> dict[str, Any]:
    """Keep audit entries small: only short scalar fields."""
    return {k: v for k, v in data.items() if isinstance(v, (int, float, bool)) or (isinstance(v, str) and len(v) <= 80)}


for _r in RESOURCES:
    _register(_r)

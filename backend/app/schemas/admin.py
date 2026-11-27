"""Admin-side schemas: student management, dashboard, settings and content CRUD payloads."""
from __future__ import annotations

import copy
from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, Field, create_model, field_validator

from app.schemas.auth import validate_symbols

USERNAME_PATTERN = r"^[a-z0-9_.-]{2,50}$"


# ---------- students ----------
class StudentCreate(BaseModel):
    username: str = Field(pattern=USERNAME_PATTERN)
    display_name: str = Field(min_length=2, max_length=100)
    grade_id: int
    avatar_id: int
    symbols: list[str]
    school_name: Optional[str] = Field(default=None, max_length=120)
    preferred_language: str = Field(default="ar", pattern="^(ar|en)$")

    _v = field_validator("symbols")(validate_symbols)

    @field_validator("username", mode="before")
    @classmethod
    def _lower(cls, v: str) -> str:
        return v.strip().lower() if isinstance(v, str) else v


class StudentUpdate(BaseModel):
    display_name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    grade_id: Optional[int] = None
    avatar_id: Optional[int] = None
    symbols: Optional[list[str]] = None
    school_name: Optional[str] = Field(default=None, max_length=120)
    is_active: Optional[bool] = None
    unlock: Optional[bool] = None

    @field_validator("symbols")
    @classmethod
    def _sym(cls, v: Optional[list[str]]) -> Optional[list[str]]:
        return validate_symbols(v) if v is not None else v


class StudentAdminOut(BaseModel):
    id: int  # user id
    profile_id: int
    username: str
    display_name: str
    is_active: bool
    locked: bool
    grade_id: int
    grade_number: int
    avatar_id: int
    avatar_emoji: str
    school_name: Optional[str]
    created_at: datetime
    last_login_at: Optional[datetime]
    points: int = 0
    level: int = 1
    lessons_completed: int = 0
    average_percent: float = 0


class LogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    admin_user_id: Optional[int]
    action: str
    entity_type: str
    entity_id: Optional[int]
    details: dict[str, Any]
    created_at: datetime


class SettingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    key: str
    value: str
    description: str
    updated_at: datetime


class SettingUpdate(BaseModel):
    value: str = Field(max_length=2000)


class DashboardOut(BaseModel):
    totals: dict[str, int]
    average_percent: float
    activity_last_7_days: list[dict[str, Any]]
    students_per_grade: list[dict[str, Any]]
    weakest_skills: list[dict[str, Any]]
    top_students: list[dict[str, Any]]
    recent_feedback: list[dict[str, Any]]
    recent_logs: list[LogOut]


# ---------- content CRUD payloads ----------
class _In(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class SubjectIn(_In):
    grade_id: int
    code: str = Field(min_length=2, max_length=40)
    name_ar: str = Field(min_length=1, max_length=80)
    name_en: str = Field(min_length=1, max_length=80)
    icon: str = "📘"
    color: str = Field(default="#2A9690", pattern=r"^#[0-9A-Fa-f]{6}$")
    order_index: int = 0


class LessonIn(_In):
    subject_id: int
    title_ar: str = Field(min_length=1, max_length=160)
    title_en: str = Field(min_length=1, max_length=160)
    summary_ar: str = ""
    summary_en: str = ""
    order_index: int = 0
    difficulty: int = Field(default=1, ge=1, le=3)
    is_published: bool = True


class ContentIn(_In):
    lesson_id: int
    order_index: int = 0
    kind: str = Field(default="text", pattern="^(text|tip|example)$")
    body_ar: str = Field(min_length=1)
    body_en: str = Field(min_length=1)


class VideoIn(_In):
    lesson_id: int
    title_ar: str
    title_en: str
    kind: str = Field(default="scene", pattern="^(scene|file|cartoon)$")
    file_path: Optional[str] = None
    scenes: list[dict[str, Any]] = Field(default_factory=list)
    duration_sec: int = 0


class ActivityIn(_In):
    lesson_id: int
    title_ar: str
    title_en: str
    activity_type: str = "quiz"
    instructions_ar: str = ""
    instructions_en: str = ""
    order_index: int = 0
    pass_percent: int = Field(default=70, ge=1, le=100)


class QuestionIn(_In):
    activity_id: int
    skill_id: Optional[int] = None
    prompt_ar: str = Field(min_length=1)
    prompt_en: str = Field(min_length=1)
    options: list[dict[str, str]] = Field(min_length=2, max_length=6)
    correct_index: int = Field(ge=0, le=5)
    difficulty: int = Field(default=1, ge=1, le=3)
    explanation_ar: str = ""
    explanation_en: str = ""


class SkillIn(_In):
    code: str = Field(min_length=2, max_length=80)
    subject_id: int
    name_ar: str
    name_en: str


class GameIn(_In):
    subject_id: int
    lesson_id: Optional[int] = None
    skill_id: Optional[int] = None
    title_ar: str
    title_en: str
    game_type: str = Field(pattern="^(quick_math|memory|word_order|constellation|phonics)$")
    config: dict[str, Any] = Field(default_factory=dict)
    points: int = Field(default=30, ge=0, le=1000)
    building_slot: Optional[int] = Field(default=None, ge=1, le=6)


class LabIn(_In):
    code: str = Field(min_length=2, max_length=40)
    lab_type: str = Field(pattern="^(circuit|density|plant|book3d|tracing|mathlab|sort)$")
    title_ar: str
    title_en: str
    description_ar: str = ""
    description_en: str = ""
    min_grade: int = Field(default=1, ge=1, le=6)
    max_grade: int = Field(default=6, ge=1, le=6)


class ExperimentIn(_In):
    lab_id: int
    title_ar: str
    title_en: str
    goal_ar: str = ""
    goal_en: str = ""
    config: dict[str, Any] = Field(default_factory=dict)
    order_index: int = 0


class BookIn(_In):
    subject_code: str
    min_grade: int = Field(default=1, ge=1, le=6)
    max_grade: int = Field(default=6, ge=1, le=6)
    title_ar: str
    title_en: str
    cover_color: str = Field(default="#5866A8", pattern=r"^#[0-9A-Fa-f]{6}$")


class BookPageIn(_In):
    book_id: int
    page_number: int = Field(ge=1)
    title_ar: str
    title_en: str
    body_ar: str
    body_en: str
    icon: str = "📖"


class AvatarIn(_In):
    code: str = Field(min_length=2, max_length=40)
    name_ar: str
    name_en: str
    emoji: str
    color: str = Field(default="#2A9690", pattern=r"^#[0-9A-Fa-f]{6}$")
    is_active: bool = True


def partial(model: type[BaseModel]) -> type[BaseModel]:
    """Build an 'update' schema where every field of ``model`` becomes optional."""
    fields = {}
    for name, f in model.model_fields.items():
        fi = copy.copy(f)  # keep validation constraints (min_length, pattern, ge/le...)
        fi.default = None
        fi.default_factory = None
        fields[name] = (Optional[f.annotation], fi)
    return create_model(f"{model.__name__.removesuffix('In')}Update", **fields)  # type: ignore[call-overload]


def with_id(model: type[BaseModel]) -> type[BaseModel]:
    return create_model(f"{model.__name__.removesuffix('In')}Out", __base__=model, id=(int, ...))  # type: ignore[call-overload]

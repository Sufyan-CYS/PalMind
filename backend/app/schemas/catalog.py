"""Read models for the content catalog served to students."""
from __future__ import annotations

from typing import Any, Optional

from pydantic import BaseModel, ConfigDict


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class GradeOut(ORM):
    id: int
    number: int
    name_ar: str
    name_en: str
    color: str


class SubjectOut(ORM):
    id: int
    grade_id: int
    code: str
    name_ar: str
    name_en: str
    icon: str
    color: str
    order_index: int


class SubjectWithStats(SubjectOut):
    lessons_count: int = 0
    completed_count: int = 0
    mastery: float = 0


class LessonBrief(ORM):
    id: int
    subject_id: int
    title_ar: str
    title_en: str
    summary_ar: str
    summary_en: str
    order_index: int
    difficulty: int
    status: Optional[str] = None
    best_percent: Optional[float] = None


class ContentOut(ORM):
    id: int
    order_index: int
    kind: str
    body_ar: str
    body_en: str


class VideoOut(ORM):
    id: int
    title_ar: str
    title_en: str
    kind: str
    file_path: Optional[str]
    scenes: list[dict[str, Any]]
    duration_sec: int


class LessonDetail(LessonBrief):
    subject: SubjectOut
    contents: list[ContentOut]
    videos: list[VideoOut]


class QuestionPublic(ORM):
    """A question as shown to students: the correct answer is never sent."""

    id: int
    prompt_ar: str
    prompt_en: str
    options: list[dict[str, str]]
    difficulty: int
    skill_id: Optional[int]


class ActivityOut(ORM):
    id: int
    lesson_id: int
    title_ar: str
    title_en: str
    activity_type: str
    instructions_ar: str
    instructions_en: str
    pass_percent: int
    recommended_difficulty: int = 1
    questions: list[QuestionPublic]


class GameOut(ORM):
    id: int
    subject_id: int
    lesson_id: Optional[int]
    title_ar: str
    title_en: str
    game_type: str
    config: dict[str, Any]
    points: int
    building_slot: Optional[int] = None


class ExperimentOut(ORM):
    id: int
    lab_id: int
    title_ar: str
    title_en: str
    goal_ar: str
    goal_en: str
    config: dict[str, Any]
    order_index: int


class LabOut(ORM):
    id: int
    code: str
    lab_type: str
    title_ar: str
    title_en: str
    description_ar: str
    description_en: str
    min_grade: int
    max_grade: int


class LabDetail(LabOut):
    experiments: list[ExperimentOut]


class BookPageOut(ORM):
    id: int
    page_number: int
    title_ar: str
    title_en: str
    body_ar: str
    body_en: str
    icon: str


class BookOut(ORM):
    id: int
    subject_code: str
    min_grade: int
    max_grade: int
    title_ar: str
    title_en: str
    cover_color: str


class BookDetail(BookOut):
    pages: list[BookPageOut]

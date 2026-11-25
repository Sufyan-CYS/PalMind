"""Schemas for student activity: assessments, adaptive path, passport, mentor, feedback."""
from __future__ import annotations

from datetime import date, datetime
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.catalog import LessonBrief


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- assessments ----------
class AnswerIn(BaseModel):
    question_id: int
    selected_index: int = Field(ge=0, le=9)
    time_ms: int = Field(default=0, ge=0, le=3_600_000)


class AssessmentSubmitIn(BaseModel):
    activity_id: int
    answers: list[AnswerIn] = Field(min_length=1, max_length=100)
    client_ref: Optional[str] = Field(default=None, max_length=64, description="Idempotency key for offline sync")


class AnswerFeedback(BaseModel):
    question_id: int
    selected_index: int
    correct_index: int
    is_correct: bool
    explanation_ar: str
    explanation_en: str


class SkillChange(BaseModel):
    skill_id: int
    name_ar: str
    name_en: str
    before: float
    after: float


class AssessmentResultOut(BaseModel):
    result_id: int
    score: int
    total: int
    percent: float
    passed: bool
    points_earned: int
    answers: list[AnswerFeedback]
    skills: list[SkillChange]
    new_achievements: list[dict[str, str]]


class ResultSummary(ORM):
    id: int
    activity_id: int
    lesson_id: int
    score: int
    total: int
    percent: float
    passed: bool
    created_at: datetime


# ---------- progress ----------
class SkillProgressOut(BaseModel):
    skill_id: int
    code: str
    name_ar: str
    name_en: str
    subject_id: int
    mastery: float
    attempts: int
    correct: int


class SubjectProgress(BaseModel):
    subject_id: int
    name_ar: str
    name_en: str
    icon: str
    color: str
    lessons_total: int
    lessons_completed: int
    mastery: float


class ProgressOut(BaseModel):
    lessons_completed: int
    lessons_total: int
    average_percent: float
    subjects: list[SubjectProgress]
    skills: list[SkillProgressOut]
    recent_results: list[ResultSummary]


# ---------- adaptive ----------
class PathStepOut(BaseModel):
    order_index: int
    status: str
    mastery: float
    reason_ar: str
    reason_en: str
    lesson: LessonBrief
    subject_name_ar: str
    subject_name_en: str
    subject_icon: str


class RecommendationOut(ORM):
    id: int
    rec_type: str
    target_type: str
    target_id: int
    message_ar: str
    message_en: str
    priority: int


class PathOut(BaseModel):
    version: int
    generated_at: datetime
    focus_ar: str
    focus_en: str
    steps: list[PathStepOut]
    recommendations: list[RecommendationOut]


# ---------- games & labs ----------
class GameResultIn(BaseModel):
    score: int = Field(ge=0, le=10_000)
    max_score: int = Field(ge=1, le=10_000)
    duration_sec: int = Field(default=0, ge=0, le=36_000)
    client_ref: Optional[str] = Field(default=None, max_length=64)


class LabResultIn(BaseModel):
    experiment_id: int
    observations: dict[str, Any] = Field(default_factory=dict)
    conclusion: str = Field(default="", max_length=2000)
    success: bool = False
    client_ref: Optional[str] = Field(default=None, max_length=64)


class ActivityRewardOut(BaseModel):
    id: int
    points_earned: int
    new_achievements: list[dict[str, str]]


# ---------- passport ----------
class AchievementOut(ORM):
    code: str
    title_ar: str
    title_en: str
    icon: str
    earned_at: datetime


class PassportOut(ORM):
    passport_number: str
    level: int
    points: int
    next_level_points: int
    lessons_completed: int
    labs_completed: int
    games_played: int
    streak_days: int
    last_activity_date: Optional[date]
    issued_at: datetime
    student_name: str
    grade_name_ar: str
    grade_name_en: str
    avatar_emoji: str
    achievements: list[AchievementOut]
    stamps: list[dict[str, Any]]


# ---------- mentor ----------
class MentorAskIn(BaseModel):
    message: str = Field(min_length=1, max_length=500)
    language: str = Field(default="ar", pattern="^(ar|en)$")


class MentorExplainIn(BaseModel):
    question_id: int
    language: str = Field(default="ar", pattern="^(ar|en)$")


class MentorMessageOut(ORM):
    id: int
    sender: str
    text: str
    meta: dict[str, Any]
    created_at: datetime


class MentorReplyOut(BaseModel):
    reply: MentorMessageOut
    question: MentorMessageOut


# ---------- feedback ----------
class FeedbackIn(BaseModel):
    lesson_id: Optional[int] = None
    rating: int = Field(ge=1, le=5)
    comment: str = Field(default="", max_length=1000)


class FeedbackOut(ORM):
    id: int
    lesson_id: Optional[int]
    rating: int
    comment: str
    created_at: datetime


class StudentMeUpdate(BaseModel):
    display_name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    preferred_language: Optional[str] = Field(default=None, pattern="^(ar|en)$")
    avatar_id: Optional[int] = None

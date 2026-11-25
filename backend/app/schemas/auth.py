from __future__ import annotations

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

# The fixed picture alphabet a student chooses their secret sequence from.
SYMBOLS: list[dict[str, str]] = [
    {"code": "sun", "emoji": "☀️"},
    {"code": "moon", "emoji": "🌙"},
    {"code": "star", "emoji": "⭐"},
    {"code": "tree", "emoji": "🌳"},
    {"code": "olive", "emoji": "🫒"},
    {"code": "book", "emoji": "📘"},
    {"code": "heart", "emoji": "❤️"},
    {"code": "fish", "emoji": "🐟"},
    {"code": "bird", "emoji": "🕊️"},
    {"code": "flower", "emoji": "🌸"},
    {"code": "key", "emoji": "🔑"},
    {"code": "apple", "emoji": "🍎"},
]
SYMBOL_CODES = {s["code"] for s in SYMBOLS}


def validate_symbols(v: list[str]) -> list[str]:
    if not 3 <= len(v) <= 4:
        raise ValueError("symbol sequence must have 3 or 4 symbols")
    bad = [s for s in v if s not in SYMBOL_CODES]
    if bad:
        raise ValueError(f"unknown symbols: {bad}")
    return v


class AvatarOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    code: str
    name_ar: str
    name_en: str
    emoji: str
    color: str


class LoginOptions(BaseModel):
    avatars: list[AvatarOut]
    symbols: list[dict[str, str]]


class StudentLoginIn(BaseModel):
    username: str = Field(min_length=2, max_length=50)
    avatar_id: int
    symbols: list[str]

    _v = field_validator("symbols")(validate_symbols)

    @field_validator("username")
    @classmethod
    def _norm(cls, v: str) -> str:
        return v.strip().lower()


class AdminLoginIn(BaseModel):
    username: str = Field(min_length=2, max_length=50)
    password: str = Field(min_length=1, max_length=200)


class SessionUser(BaseModel):
    id: int
    username: str
    display_name: str
    role: str
    preferred_language: str
    grade_id: Optional[int] = None
    grade_number: Optional[int] = None
    avatar: Optional[AvatarOut] = None


class LoginOut(BaseModel):
    user: SessionUser
    access_token: str
    token_type: str = "bearer"
    expires_at: datetime

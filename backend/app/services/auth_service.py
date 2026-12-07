"""Login logic for students (avatar picture-password) and admins (password), with lockout."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token, symbols_to_secret, verify_secret
from app.models import RevokedToken, User
from app.schemas.auth import AvatarOut, SessionUser

INVALID = "بيانات الدخول غير صحيحة / Invalid credentials"


def _aware(dt: datetime | None) -> datetime | None:
    if dt is not None and dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _check_lock(user: User) -> None:
    locked = _aware(user.locked_until)
    if locked and locked > datetime.now(timezone.utc):
        raise HTTPException(423, "الحساب مقفل مؤقتًا، حاول لاحقًا / Account temporarily locked")


def _register_failure(db: Session, user: User) -> None:
    user.failed_login_attempts += 1
    if user.failed_login_attempts >= settings.max_failed_logins:
        user.locked_until = datetime.now(timezone.utc) + timedelta(minutes=settings.lockout_minutes)
        user.failed_login_attempts = 0
    db.commit()


def _register_success(db: Session, user: User) -> None:
    user.failed_login_attempts = 0
    user.locked_until = None
    user.last_login_at = datetime.now(timezone.utc)
    db.commit()


def session_user(user: User) -> SessionUser:
    p = user.student_profile
    return SessionUser(
        id=user.id, username=user.username, display_name=user.display_name, role=user.role,
        preferred_language=user.preferred_language,
        grade_id=p.grade_id if p else None,
        grade_number=p.grade.number if p else None,
        avatar=AvatarOut.model_validate(p.avatar) if p else None,
    )


def login_student(db: Session, username: str, avatar_id: int, symbols: list[str]) -> tuple[User, str, datetime]:
    user = db.scalar(select(User).where(User.username == username, User.role == "student"))
    if user is None or not user.is_active or user.avatar_auth is None:
        raise HTTPException(401, INVALID)
    _check_lock(user)
    ok = user.avatar_auth.avatar_id == avatar_id and verify_secret(
        symbols_to_secret(symbols), user.avatar_auth.secret_hash
    )
    if not ok:
        _register_failure(db, user)
        raise HTTPException(401, INVALID)
    _register_success(db, user)
    token, _, exp = create_access_token(user.id, user.role)
    return user, token, exp


def login_admin(db: Session, username: str, password: str) -> tuple[User, str, datetime]:
    user = db.scalar(select(User).where(User.username == username.strip().lower(), User.role == "admin"))
    if user is None or not user.is_active:
        raise HTTPException(401, INVALID)
    _check_lock(user)
    if not verify_secret(password, user.password_hash):
        _register_failure(db, user)
        raise HTTPException(401, INVALID)
    _register_success(db, user)
    token, _, exp = create_access_token(user.id, user.role)
    return user, token, exp


def revoke(db: Session, jti: str, exp_ts: int) -> None:
    if not db.scalar(select(RevokedToken.id).where(RevokedToken.jti == jti)):
        db.add(RevokedToken(jti=jti, expires_at=datetime.fromtimestamp(exp_ts, tz=timezone.utc)))
    # housekeeping: drop expired revocations
    db.query(RevokedToken).filter(RevokedToken.expires_at < datetime.now(timezone.utc)).delete()
    db.commit()

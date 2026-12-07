"""«نسيت كلمة السر؟» for admins, without internet: one-time recovery codes.

PalMind runs offline, so there is no e-mail or SMS. Instead the admin gets 8 one-time codes
(e.g. K7QM-3XPD) when the account is created or from Settings, and keeps them on paper. A code plus
the username resets the password once. Only salted hashes of the codes are stored; wrong codes count
as failed logins, so the normal lock-out stops guessing.
"""
from __future__ import annotations

import re
import secrets
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_secret, verify_secret
from app.models import AdminActivityLog, AdminRecoveryCode, User
from app.services.auth_service import _check_lock, _register_failure

CODE_COUNT = 8
# no 0/O, 1/I/L: easy to read aloud and copy from paper
ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
INVALID = "اسم المستخدم أو رمز الاسترجاع غير صحيح / Wrong username or recovery code"


def _normalise(code: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", code.upper())


def _new_code() -> str:
    raw = "".join(secrets.choice(ALPHABET) for _ in range(8))
    return f"{raw[:4]}-{raw[4:]}"


def generate(db: Session, user: User) -> list[str]:
    """Replace the admin's codes with 8 new ones and return them (shown once, never stored in clear)."""
    for old in db.scalars(select(AdminRecoveryCode).where(AdminRecoveryCode.user_id == user.id)):
        db.delete(old)
    codes = [_new_code() for _ in range(CODE_COUNT)]
    for c in codes:
        db.add(AdminRecoveryCode(user_id=user.id, code_hash=hash_secret(_normalise(c))))
    db.add(AdminActivityLog(admin_user_id=user.id, action="recovery_codes_created", entity_type="users",
                            entity_id=user.id, details={"count": CODE_COUNT}))
    db.commit()
    return codes


def remaining(db: Session, user: User) -> int:
    return len(db.scalars(select(AdminRecoveryCode.id).where(
        AdminRecoveryCode.user_id == user.id, AdminRecoveryCode.used_at.is_(None))).all())


def recover(db: Session, username: str, code: str, new_password: str) -> int:
    """Reset a forgotten admin password with one unused code. Returns how many codes are left."""
    user = db.scalar(select(User).where(User.username == username.strip().lower(), User.role == "admin"))
    if user is None or not user.is_active:
        raise HTTPException(401, INVALID)
    _check_lock(user)
    wanted = _normalise(code)
    unused = db.scalars(select(AdminRecoveryCode).where(
        AdminRecoveryCode.user_id == user.id, AdminRecoveryCode.used_at.is_(None))).all()
    match = next((c for c in unused if len(wanted) == 8 and verify_secret(wanted, c.code_hash)), None)
    if match is None:
        _register_failure(db, user)  # counts towards the normal lock-out
        raise HTTPException(401, INVALID)
    match.used_at = datetime.now(timezone.utc)
    user.password_hash = hash_secret(new_password)
    user.failed_login_attempts = 0
    user.locked_until = None
    db.add(AdminActivityLog(admin_user_id=user.id, action="password_recovered", entity_type="users",
                            entity_id=user.id, details={"via": "recovery code"}))
    db.commit()
    return len(unused) - 1

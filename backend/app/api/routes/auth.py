from __future__ import annotations

from fastapi import APIRouter, Depends, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import AuthContext, get_auth_context
from app.core.config import settings
from app.database.session import get_db
from app.models import Avatar
from app.schemas.auth import SYMBOLS, AdminLoginIn, AvatarOut, LoginOptions, LoginOut, SessionUser, StudentLoginIn
from app.services import auth_service

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _set_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        settings.cookie_name, token, httponly=True, samesite="lax", secure=settings.cookie_secure,
        max_age=settings.access_token_minutes * 60, path="/",
    )


@router.get("/login-options", response_model=LoginOptions, summary="Avatars and picture symbols for the login screen")
def login_options(db: Session = Depends(get_db)):
    """Public: returns the avatar gallery and symbol alphabet only - never any student data."""
    avatars = db.scalars(select(Avatar).where(Avatar.is_active.is_(True)).order_by(Avatar.id)).all()
    return LoginOptions(avatars=[AvatarOut.model_validate(a) for a in avatars], symbols=SYMBOLS)


@router.post("/student-login", response_model=LoginOut, summary="Avatar authentication for students")
def student_login(payload: StudentLoginIn, response: Response, db: Session = Depends(get_db)):
    user, token, exp = auth_service.login_student(db, payload.username, payload.avatar_id, payload.symbols)
    _set_cookie(response, token)
    return LoginOut(user=auth_service.session_user(user), access_token=token, expires_at=exp)


@router.post("/admin-login", response_model=LoginOut, summary="Password login for administrators")
def admin_login(payload: AdminLoginIn, response: Response, db: Session = Depends(get_db)):
    user, token, exp = auth_service.login_admin(db, payload.username, payload.password)
    _set_cookie(response, token)
    return LoginOut(user=auth_service.session_user(user), access_token=token, expires_at=exp)


@router.post("/logout", status_code=204, summary="Revoke the current session")
def logout(response: Response, ctx: AuthContext = Depends(get_auth_context), db: Session = Depends(get_db)):
    auth_service.revoke(db, ctx.jti, int(ctx.claims["exp"]))
    response.delete_cookie(settings.cookie_name, path="/")
    response.status_code = 204
    return response


@router.get("/me", response_model=SessionUser, summary="Current session user")
def me(ctx: AuthContext = Depends(get_auth_context)):
    return auth_service.session_user(ctx.user)

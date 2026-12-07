"""Authentication + Role-Based Access Control dependencies.

Tokens are accepted from the httpOnly session cookie (browser) or an
``Authorization: Bearer`` header (Swagger UI, scripts, tests). Every protected
route re-checks the role on the server - the frontend is never trusted.
"""
from __future__ import annotations

from dataclasses import dataclass

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import decode_access_token
from app.database.session import get_db
from app.models import RevokedToken, StudentProfile, User

bearer_scheme = HTTPBearer(auto_error=False, description="JWT returned by the login endpoints")

UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
CSRF_HEADER = "x-palmind-client"


@dataclass
class AuthContext:
    user: User
    jti: str
    claims: dict


def _unauthorized(detail: str = "Not authenticated") -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=detail)


def get_auth_context(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> AuthContext:
    token: str | None = credentials.credentials if credentials else None
    from_cookie = False
    if not token:
        token = request.cookies.get(settings.cookie_name)
        from_cookie = token is not None
    if not token:
        raise _unauthorized()

    # CSRF defence for cookie sessions: state-changing requests must carry a custom
    # header, which a cross-site HTML form cannot set.
    if from_cookie and request.method in UNSAFE_METHODS and request.headers.get(CSRF_HEADER) != "web":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Missing client header")

    try:
        claims = decode_access_token(token)
    except jwt.ExpiredSignatureError:
        raise _unauthorized("Session expired")
    except jwt.PyJWTError:
        raise _unauthorized("Invalid token")

    jti = claims.get("jti", "")
    if db.scalar(select(RevokedToken.id).where(RevokedToken.jti == jti)):
        raise _unauthorized("Session ended")

    user = db.get(User, int(claims["sub"]))
    if not user or not user.is_active or user.role != claims.get("role"):
        raise _unauthorized("User not available")
    return AuthContext(user=user, jti=jti, claims=claims)


def get_current_user(ctx: AuthContext = Depends(get_auth_context)) -> User:
    return ctx.user


def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin role required")
    return user


def require_student(user: User = Depends(get_current_user)) -> StudentProfile:
    if user.role != "student" or user.student_profile is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Student role required")
    return user.student_profile

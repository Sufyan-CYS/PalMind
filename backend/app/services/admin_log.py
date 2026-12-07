from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.models import AdminActivityLog, User


def log_admin(db: Session, admin: User, action: str, entity_type: str,
              entity_id: int | None = None, details: dict[str, Any] | None = None) -> None:
    """Append an audit entry (committed together with the caller's transaction)."""
    db.add(AdminActivityLog(admin_user_id=admin.id, action=action, entity_type=entity_type,
                            entity_id=entity_id, details=details or {}))

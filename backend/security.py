from __future__ import annotations

import hashlib
import json
import re
import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from backend.config import settings
from backend.database import get_db
from backend.models import ApiKey, AuditLog, User, UserSession


def hash_password(password: str) -> str:
    pw_bytes = password.encode("utf-8")
    return bcrypt.hashpw(pw_bytes, bcrypt.gensalt()).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False


def hash_token(raw: str) -> str:
    return hashlib.sha256(f"{settings.SECRET_KEY}:{raw}".encode("utf-8")).hexdigest()


def hash_api_key(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def create_session_token(db: Session, user: User, user_agent: Optional[str] = None) -> tuple[str, datetime]:
    raw_token = secrets.token_urlsafe(36)
    expires_at = datetime.now(timezone.utc) + timedelta(hours=settings.SESSION_EXPIRE_HOURS)
    db.add(
        UserSession(
            user_id=user.id,
            token_hash=hash_token(raw_token),
            user_agent=(user_agent or "")[:250],
            expires_at=expires_at,
        )
    )
    db.commit()
    return raw_token, expires_at


def _extract_bearer(request: Request) -> Optional[str]:
    auth = request.headers.get("Authorization", "")
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    return None


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    bearer = _extract_bearer(request)
    api_key = request.headers.get("X-API-Key", "").strip()
    cookie_token = request.cookies.get("scholarone_session")

    # Explicit API key header takes precedence over ambient session cookie
    if api_key and not bearer:
        key_row = (
            db.query(ApiKey)
            .filter(ApiKey.key_hash == hash_api_key(api_key), ApiKey.is_active == True)  # noqa: E712
            .first()
        )
        if not key_row:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or revoked API key.")
        key_row.last_used_at = datetime.now(timezone.utc)
        user = db.query(User).filter(User.id == key_row.user_id, User.is_active == True).first()  # noqa: E712
        db.commit()
        if not user:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="API key owner account is inactive.")
        return user

    token = bearer or cookie_token
    if token:
        token_hash = hash_token(token)
        session_row = db.query(UserSession).filter(UserSession.token_hash == token_hash).first()
        if not session_row or _ensure_utc(session_row.expires_at) < datetime.now(timezone.utc):
            if session_row:
                db.delete(session_row)
                db.commit()
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired or invalid. Please log in again.")
        user = db.query(User).filter(User.id == session_row.user_id, User.is_active == True).first()  # noqa: E712
        if not user:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account is inactive or not found.")
        return user

    raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")


def get_optional_user(request: Request, db: Session = Depends(get_db)) -> Optional[User]:
    try:
        return get_current_user(request, db)
    except HTTPException:
        return None


def require_roles(*roles: str):
    def _checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied. Required role: {', '.join(roles)}.",
            )
        return user

    return _checker


def sanitize_filename(name: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", name.strip())
    return cleaned[-120:] or "document"


def log_audit(
    db: Session,
    actor_id: Optional[int],
    action: str,
    entity_type: str,
    entity_id: Optional[str | int] = None,
    details: Optional[dict] = None,
) -> None:
    db.add(
        AuditLog(
            actor_id=actor_id,
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id) if entity_id is not None else None,
            details_json=json.dumps(details or {}),
        )
    )


class InMemoryRateLimiter:
    """Lightweight sliding-window rate limiter for auth and sensitive endpoints."""

    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str, max_requests: int, window_seconds: int) -> None:
        now = time.monotonic()
        bucket = self._hits[key]
        while bucket and now - bucket[0] > window_seconds:
            bucket.popleft()
        if len(bucket) >= max_requests:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please wait a moment and try again.",
            )
        bucket.append(now)


rate_limiter = InMemoryRateLimiter()

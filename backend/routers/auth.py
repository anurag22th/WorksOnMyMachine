from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from backend.config import settings
from backend.database import get_db
from backend.models import PasswordResetToken, StudentProfile, User, UserSession
from backend.schemas import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
)
from backend.security import (
    create_session_token,
    get_current_user,
    hash_password,
    hash_token,
    log_audit,
    rate_limiter,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _serialize_user(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "phone": user.phone,
        "role": user.role,
        "is_active": user.is_active,
        "email_notifications_enabled": user.email_notifications_enabled,
        "deadline_reminders_enabled": user.deadline_reminders_enabled,
        "created_at": user.created_at.isoformat() if user.created_at else None,
    }


def _set_auth_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key="scholarone_session",
        value=token,
        httponly=True,
        samesite="lax",
        secure=(settings.APP_ENV == "production"),
        max_age=settings.SESSION_EXPIRE_HOURS * 3600,
    )


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    client_ip = request.client.host if request.client else "unknown"
    rate_limiter.check(f"register:{client_ip}", max_requests=10, window_seconds=60)

    existing = db.query(User).filter(User.email == payload.email).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists.")

    # Security: Public self-registration ALWAYS assigns student role
    user = User(
        email=payload.email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        phone=payload.phone.strip() if payload.phone else None,
        role="student",
    )
    db.add(user)
    db.flush()

    profile = StudentProfile(
        user_id=user.id,
        full_name=user.full_name,
        contact_email=user.email,
        phone=user.phone,
        draft_step=1,
        is_submitted=False,
        completion_percent=17,
    )
    db.add(profile)
    log_audit(db, user.id, "user.register", "user", user.id, {"role": user.role})
    db.commit()
    db.refresh(user)

    token, expires_at = create_session_token(db, user, request.headers.get("User-Agent"))
    _set_auth_cookie(response, token)

    return {
        "token": token,
        "expires_at": expires_at.isoformat(),
        "user": _serialize_user(user),
    }


@router.post("/login")
def login(payload: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    client_ip = request.client.host if request.client else "unknown"
    rate_limiter.check(f"login:{client_ip}", max_requests=20, window_seconds=60)

    user = db.query(User).filter(User.email == payload.email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Your account has been deactivated. Contact an administrator.")

    token, expires_at = create_session_token(db, user, request.headers.get("User-Agent"))
    _set_auth_cookie(response, token)
    log_audit(db, user.id, "user.login", "user", user.id)
    db.commit()

    return {
        "token": token,
        "expires_at": expires_at.isoformat(),
        "user": _serialize_user(user),
    }


@router.post("/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    auth_header = request.headers.get("Authorization", "")
    raw_token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else request.cookies.get("scholarone_session")
    if raw_token:
        db.query(UserSession).filter(UserSession.token_hash == hash_token(raw_token)).delete()
        db.commit()
    response.delete_cookie("scholarone_session")
    return {"message": "Logged out successfully."}


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return {"user": _serialize_user(user)}


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, request: Request, db: Session = Depends(get_db)):
    client_ip = request.client.host if request.client else "unknown"
    rate_limiter.check(f"forgot:{client_ip}", max_requests=8, window_seconds=60)

    user = db.query(User).filter(User.email == payload.email).first()
    generic_msg = "If an account exists for that email, a 6-digit password reset code has been generated."
    if not user:
        return {"message": generic_msg, "email_sent": bool(settings.SMTP_HOST)}

    # Invalidate older unused reset tokens for this user
    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == user.id,
        PasswordResetToken.used_at.is_(None),
    ).delete()

    otp = f"{secrets.randbelow(900000) + 100000}"
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=settings.RESET_TOKEN_MINUTES)
    db.add(
        PasswordResetToken(
            user_id=user.id,
            otp_hash=hash_token(f"{user.id}:{otp}"),
            expires_at=expires_at,
        )
    )
    log_audit(db, user.id, "user.password_reset_requested", "user", user.id)
    db.commit()

    resp = {
        "message": generic_msg,
        "expires_in_minutes": settings.RESET_TOKEN_MINUTES,
        "email_sent": bool(settings.SMTP_HOST),
    }
    if settings.APP_ENV != "production" and not settings.SMTP_HOST:
        resp["dev_notice"] = "SMTP is not configured in this environment. Use the local development reset code below to test password reset."
        resp["dev_otp"] = otp
    return resp


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, request: Request, db: Session = Depends(get_db)):
    client_ip = request.client.host if request.client else "unknown"
    rate_limiter.check(f"reset:{client_ip}", max_requests=10, window_seconds=60)

    user = db.query(User).filter(User.email == payload.email).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid email or reset code.")

    token_row = (
        db.query(PasswordResetToken)
        .filter(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
        )
        .order_by(PasswordResetToken.created_at.desc())
        .first()
    )
    if not token_row:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No active password reset request found. Please request a new code.")

    expires_at = token_row.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Reset code has expired. Please request a new one.")
    if token_row.attempts >= 5:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Too many invalid attempts. Request a new reset code.")

    expected_hash = hash_token(f"{user.id}:{payload.otp.strip()}")
    if not secrets.compare_digest(token_row.otp_hash, expected_hash):
        token_row.attempts += 1
        db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid reset code.")

    user.password_hash = hash_password(payload.new_password)
    token_row.used_at = datetime.now(timezone.utc)
    # Revoke existing sessions on password reset
    db.query(UserSession).filter(UserSession.user_id == user.id).delete()
    log_audit(db, user.id, "user.password_reset_completed", "user", user.id)
    db.commit()

    return {"message": "Password reset successfully. You can now log in with your new password."}


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect.")
    user.password_hash = hash_password(payload.new_password)
    log_audit(db, user.id, "user.password_changed", "user", user.id)
    db.commit()
    return {"message": "Password updated successfully."}

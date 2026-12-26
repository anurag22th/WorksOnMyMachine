from __future__ import annotations

import json
import secrets
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import ApiKey, User
from backend.schemas import ApiKeyCreateIn
from backend.security import get_current_user, hash_api_key, log_audit, require_roles
from backend.services.integrations import ADAPTER_REGISTRY, list_adapters_status

router = APIRouter(prefix="/api/developer", tags=["Developer Portal"])


API_CATALOG = [
    {"method": "GET", "path": "/api/health", "auth": "Public", "category": "Internal API", "description": "Service and database health status."},
    {"method": "POST", "path": "/api/auth/register", "auth": "Public", "category": "Internal API", "description": "Create a new student account."},
    {"method": "POST", "path": "/api/auth/login", "auth": "Public", "category": "Internal API", "description": "Authenticate and issue session token."},
    {"method": "GET", "path": "/api/scholarships", "auth": "Public / Optional Bearer", "category": "Internal API", "description": "Search, filter, paginate, and sort published scholarships."},
    {"method": "GET", "path": "/api/scholarships/{id}", "auth": "Public / Optional Bearer", "category": "Internal API", "description": "Scholarship detail with rules, documents, and official source."},
    {"method": "POST", "path": "/api/eligibility/check", "auth": "Bearer or X-API-Key", "category": "Internal API", "description": "Run deterministic rule-based eligibility evaluation."},
    {"method": "GET", "path": "/api/students/{id}/profile", "auth": "Bearer (Owner or Admin)", "category": "Internal API", "description": "Fetch reusable student profile (access-controlled)."},
    {"method": "POST", "path": "/api/applications", "auth": "Bearer", "category": "Internal API", "description": "Create or resume an application preparation draft."},
    {"method": "GET", "path": "/api/applications/{id}", "auth": "Bearer (Owner or Admin)", "category": "Internal API", "description": "Retrieve application details, readiness, and history."},
    {"method": "GET", "path": "/api/developer/sandbox/{adapter_key}", "auth": "Public / Developer", "category": "Sandbox Adapter", "description": "Test clearly labelled simulated NSP / MahaDBT / Google Calendar payloads."},
]


@router.get("/overview")
def developer_overview():
    return {
        "openapi_url": "/openapi.json",
        "swagger_url": "/docs",
        "redoc_url": "/redoc",
        "endpoints": API_CATALOG,
        "adapters": list_adapters_status(),
        "integration_tiers": [
            {
                "tier": "1. Working Internal APIs",
                "status": "Live",
                "description": "FastAPI + SQLite endpoints powering auth, scholarships, rule-based eligibility, vault, applications, notifications, calendar, and admin.",
            },
            {
                "tier": "2. Simulated Sandbox Integrations",
                "status": "Sandbox",
                "description": "Modular adapters for NSP, MahaDBT, and Google Calendar returning clearly labelled mock payloads for contract testing.",
            },
            {
                "tier": "3. Authorized Government Integrations",
                "status": "Not Connected",
                "description": "Requires official agency partnership, API credentials, legal authorization, and security audit before enabling.",
            },
        ],
    }


@router.get("/sandbox/{adapter_key}")
def sandbox_adapter_test(adapter_key: str):
    adapter = ADAPTER_REGISTRY.get(adapter_key.lower())
    if not adapter:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Unknown adapter '{adapter_key}'. Available: {', '.join(ADAPTER_REGISTRY.keys())}",
        )
    return adapter.sandbox_preview_schemes()


@router.get("/keys")
def list_api_keys(
    user: User = Depends(require_roles("developer", "admin")),
    db: Session = Depends(get_db),
):
    rows = db.query(ApiKey).filter(ApiKey.user_id == user.id).order_by(ApiKey.created_at.desc()).all()
    return {
        "items": [
            {
                "id": k.id,
                "name": k.name,
                "key_prefix": k.key_prefix,
                "scopes": json.loads(k.scopes_json or "[]"),
                "is_active": k.is_active,
                "last_used_at": k.last_used_at.isoformat() if k.last_used_at else None,
                "revoked_at": k.revoked_at.isoformat() if k.revoked_at else None,
                "created_at": k.created_at.isoformat() if k.created_at else None,
            }
            for k in rows
        ]
    }


@router.post("/keys", status_code=status.HTTP_201_CREATED)
def create_api_key(
    payload: ApiKeyCreateIn,
    user: User = Depends(require_roles("developer", "admin")),
    db: Session = Depends(get_db),
):
    raw_key = f"sk_one_{secrets.token_urlsafe(24)}"
    key_prefix = raw_key[:14] + "..."
    row = ApiKey(
        user_id=user.id,
        name=payload.name.strip(),
        key_prefix=key_prefix,
        key_hash=hash_api_key(raw_key),
        scopes_json=json.dumps(payload.scopes),
        is_active=True,
    )
    db.add(row)
    db.flush()
    log_audit(db, user.id, "api_key.create", "api_key", row.id, {"name": row.name})
    db.commit()
    db.refresh(row)

    return {
        "id": row.id,
        "name": row.name,
        "key_prefix": row.key_prefix,
        "api_key": raw_key,  # Shown ONCE on creation
        "warning": "Copy this API key now. For security reasons, it will not be shown again.",
        "scopes": payload.scopes,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


@router.delete("/keys/{key_id}")
def revoke_api_key(
    key_id: int,
    user: User = Depends(require_roles("developer", "admin")),
    db: Session = Depends(get_db),
):
    row = db.query(ApiKey).filter(ApiKey.id == key_id, ApiKey.user_id == user.id).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API key not found.")
    row.is_active = False
    row.revoked_at = datetime.now(timezone.utc)
    log_audit(db, user.id, "api_key.revoke", "api_key", row.id)
    db.commit()
    return {"revoked": True, "id": key_id}

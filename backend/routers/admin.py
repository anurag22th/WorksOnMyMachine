from __future__ import annotations

import json
import re
import uuid
from datetime import date, datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import (
    Application,
    AuditLog,
    EligibilityRule,
    IntegrationConfig,
    Notification,
    Scholarship,
    ScholarshipRequiredDocument,
    StudentProfile,
    User,
)
from backend.routers.scholarships import serialize_scholarship
from backend.schemas import AdminUserUpdateIn, NotificationCreateIn, ScholarshipIn
from backend.security import log_audit, require_roles
from backend.services.institute import institute_student_ids
from backend.services.integrations import list_adapters_status

router = APIRouter(prefix="/api/admin", tags=["Admin Panel"])


def _slugify(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:120]
    return f"{base}-{uuid.uuid4().hex[:6]}"


@router.get("/dashboard")
def admin_dashboard(
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    today_iso = date.today().isoformat()
    students = institute_student_ids(db, admin)
    total_students = len(students)
    total_scholarships = db.query(Scholarship).count()
    active_scholarships = db.query(Scholarship).filter(Scholarship.status == "published").count()
    draft_scholarships = db.query(Scholarship).filter(Scholarship.status == "draft").count()
    upcoming_deadlines = db.query(Scholarship).filter(
        Scholarship.status == "published",
        Scholarship.application_end_date.isnot(None),
        Scholarship.application_end_date >= today_iso,
    ).count()
    applications = db.query(Application).filter(Application.user_id.in_(students)).all()
    total_applications = len(applications)

    recent_logs = db.query(AuditLog).filter(AuditLog.actor_id.in_(students | {admin.id})).order_by(AuditLog.created_at.desc()).limit(15).all()
    apps_by_status: dict[str, int] = {}
    for a in applications:
        apps_by_status[a.status] = apps_by_status.get(a.status, 0) + 1

    sch_by_category: dict[str, int] = {}
    for s in db.query(Scholarship).filter(Scholarship.status != "archived").all():
        sch_by_category[s.category] = sch_by_category.get(s.category, 0) + 1

    return {
        "stats": {
            "total_students": total_students,
            "total_scholarships": total_scholarships,
            "active_scholarships": active_scholarships,
            "draft_scholarships": draft_scholarships,
            "upcoming_deadlines": upcoming_deadlines,
            "total_applications": total_applications,
        },
        "applications_by_status": apps_by_status,
        "scholarships_by_category": sch_by_category,
        "integrations": list_adapters_status(),
        "recent_activity": [
            {
                "id": l.id,
                "actor_id": l.actor_id,
                "action": l.action,
                "entity_type": l.entity_type,
                "entity_id": l.entity_id,
                "details": json.loads(l.details_json or "{}"),
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
            for l in recent_logs
        ],
    }


@router.get("/scholarships")
def admin_list_scholarships(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    q: Optional[str] = Query(default=None),
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    query = db.query(Scholarship)
    if status_filter and status_filter != "all":
        query = query.filter(Scholarship.status == status_filter)
    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(or_(Scholarship.name.ilike(like), Scholarship.provider.ilike(like)))
    rows = query.order_by(Scholarship.updated_at.desc()).all()
    return {"items": [serialize_scholarship(s, include_details=True) for s in rows], "total": len(rows)}


@router.post("/scholarships", status_code=status.HTTP_201_CREATED)
def admin_create_scholarship(
    payload: ScholarshipIn,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    sch = Scholarship(
        slug=_slugify(payload.name),
        name=payload.name.strip(),
        provider=payload.provider.strip(),
        category=payload.category.strip(),
        state=payload.state.strip(),
        education_level=payload.education_level.strip(),
        description=payload.description.strip(),
        benefits=payload.benefits,
        award_amount_display=payload.award_amount_display.strip(),
        award_amount_numeric=payload.award_amount_numeric,
        application_start_date=payload.application_start_date,
        application_end_date=payload.application_end_date,
        official_url=payload.official_url,
        official_tracking_url=payload.official_tracking_url,
        source_name=payload.source_name,
        application_instructions=payload.application_instructions,
        specific_fields_schema=json.dumps(payload.specific_fields_schema or []),
        status=payload.status,
        verification_status=payload.verification_status,
        last_verified_at=payload.last_verified_at or date.today().isoformat(),
        created_by=admin.id,
    )
    db.add(sch)
    db.flush()

    for idx, r in enumerate(payload.eligibility_rules):
        db.add(
            EligibilityRule(
                scholarship_id=sch.id,
                field_name=r.field_name,
                operator=r.operator,
                value_json=json.dumps(r.value),
                label=r.label,
                description=r.description,
                is_mandatory=r.is_mandatory,
                verification_required=r.verification_required,
                sort_order=idx,
            )
        )
    for d in payload.required_documents:
        db.add(
            ScholarshipRequiredDocument(
                scholarship_id=sch.id,
                document_type=d.document_type,
                label=d.label,
                description=d.description,
                is_mandatory=d.is_mandatory,
                max_size_mb=d.max_size_mb,
                accepted_formats=d.accepted_formats,
            )
        )

    log_audit(db, admin.id, "scholarship.create", "scholarship", sch.id, {"name": sch.name})
    db.commit()
    db.refresh(sch)
    return serialize_scholarship(sch, include_details=True)


@router.put("/scholarships/{scholarship_id}")
def admin_update_scholarship(
    scholarship_id: int,
    payload: ScholarshipIn,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    sch = db.query(Scholarship).filter(Scholarship.id == scholarship_id).first()
    if not sch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scholarship not found.")

    sch.name = payload.name.strip()
    sch.provider = payload.provider.strip()
    sch.category = payload.category.strip()
    sch.state = payload.state.strip()
    sch.education_level = payload.education_level.strip()
    sch.description = payload.description.strip()
    sch.benefits = payload.benefits
    sch.award_amount_display = payload.award_amount_display.strip()
    sch.award_amount_numeric = payload.award_amount_numeric
    sch.application_start_date = payload.application_start_date
    sch.application_end_date = payload.application_end_date
    sch.official_url = payload.official_url
    sch.official_tracking_url = payload.official_tracking_url
    sch.source_name = payload.source_name
    sch.application_instructions = payload.application_instructions
    sch.specific_fields_schema = json.dumps(payload.specific_fields_schema or [])
    sch.status = payload.status
    sch.verification_status = payload.verification_status
    sch.last_verified_at = payload.last_verified_at or date.today().isoformat()

    # Replace rules & required documents transactionally
    db.query(EligibilityRule).filter(EligibilityRule.scholarship_id == sch.id).delete()
    db.query(ScholarshipRequiredDocument).filter(ScholarshipRequiredDocument.scholarship_id == sch.id).delete()
    for idx, r in enumerate(payload.eligibility_rules):
        db.add(
            EligibilityRule(
                scholarship_id=sch.id,
                field_name=r.field_name,
                operator=r.operator,
                value_json=json.dumps(r.value),
                label=r.label,
                description=r.description,
                is_mandatory=r.is_mandatory,
                verification_required=r.verification_required,
                sort_order=idx,
            )
        )
    for d in payload.required_documents:
        db.add(
            ScholarshipRequiredDocument(
                scholarship_id=sch.id,
                document_type=d.document_type,
                label=d.label,
                description=d.description,
                is_mandatory=d.is_mandatory,
                max_size_mb=d.max_size_mb,
                accepted_formats=d.accepted_formats,
            )
        )

    log_audit(db, admin.id, "scholarship.update", "scholarship", sch.id, {"name": sch.name, "status": sch.status})
    db.commit()
    db.refresh(sch)
    return serialize_scholarship(sch, include_details=True)


@router.patch("/scholarships/{scholarship_id}/status")
def admin_set_scholarship_status(
    scholarship_id: int,
    new_status: str = Query(..., pattern="^(draft|published|archived)$"),
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    sch = db.query(Scholarship).filter(Scholarship.id == scholarship_id).first()
    if not sch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scholarship not found.")
    sch.status = new_status
    sch.updated_at = datetime.now(timezone.utc)
    log_audit(db, admin.id, f"scholarship.{new_status}", "scholarship", sch.id, {"name": sch.name})
    db.commit()
    return {"id": sch.id, "status": sch.status}


@router.get("/students")
def admin_list_students(
    q: Optional[str] = Query(default=None),
    active_only: Optional[bool] = Query(default=None),
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    """Returns student account & completion summaries WITHOUT exposing sensitive bank/disability/private document files."""
    query = db.query(User).filter(User.id.in_(institute_student_ids(db, admin)))
    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(or_(User.full_name.ilike(like), User.email.ilike(like)))
    if active_only is not None:
        query = query.filter(User.is_active == active_only)

    users = query.order_by(User.created_at.desc()).all()
    items = []
    for u in users:
        p = db.query(StudentProfile).filter(StudentProfile.user_id == u.id).first()
        app_count = db.query(Application).filter(Application.user_id == u.id).count()
        items.append({
            "id": u.id,
            "full_name": u.full_name,
            "email": u.email,
            "is_active": u.is_active,
            "state": p.state if p else None,
            "education_level": p.education_level if p else None,
            "profile_completion": p.completion_percent if p else 0,
            "applications_count": app_count,
            "created_at": u.created_at.isoformat() if u.created_at else None,
        })
    return {"items": items, "total": len(items)}


@router.patch("/users/{user_id}")
def admin_update_user(
    user_id: int,
    payload: AdminUserUpdateIn,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target or target.id not in institute_student_ids(db, admin):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    if payload.is_active is not None:
        target.is_active = payload.is_active
    if payload.role is not None:
        target.role = payload.role
    log_audit(db, admin.id, "user.admin_update", "user", target.id, payload.model_dump(exclude_unset=True))
    db.commit()
    return {"id": target.id, "is_active": target.is_active, "role": target.role}


@router.get("/notifications")
def admin_list_notifications(
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    students = institute_student_ids(db, admin)
    rows = db.query(Notification).filter(
        or_(Notification.user_id.is_(None), Notification.user_id.in_(students))
    ).order_by(Notification.created_at.desc()).limit(100).all()
    return {
        "items": [
            {
                "id": n.id,
                "user_id": n.user_id,
                "title": n.title,
                "message": n.message,
                "kind": n.kind,
                "action_url": n.action_url,
                "is_published": n.is_published,
                "created_at": n.created_at.isoformat() if n.created_at else None,
            }
            for n in rows
        ]
    }


@router.post("/notifications", status_code=status.HTTP_201_CREATED)
def admin_create_notification(
    payload: NotificationCreateIn,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    if payload.user_id is not None and payload.user_id not in institute_student_ids(db, admin):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    n = Notification(
        user_id=payload.user_id,
        title=payload.title.strip(),
        message=payload.message.strip(),
        kind=payload.kind,
        action_url=payload.action_url.strip() if payload.action_url else None,
        is_published=payload.is_published,
        created_by=admin.id,
    )
    db.add(n)
    db.flush()
    log_audit(db, admin.id, "notification.create", "notification", n.id, {"broadcast": n.user_id is None, "published": n.is_published})
    db.commit()
    db.refresh(n)
    return {"id": n.id, "title": n.title, "is_published": n.is_published}


@router.delete("/notifications/{notification_id}")
def admin_delete_notification(
    notification_id: int,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    n = db.query(Notification).filter(Notification.id == notification_id).first()
    if not n or (n.user_id is not None and n.user_id not in institute_student_ids(db, admin)):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")
    db.delete(n)
    log_audit(db, admin.id, "notification.delete", "notification", notification_id)
    db.commit()
    return {"deleted": True, "id": notification_id}


@router.get("/integrations")
def admin_integrations(
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    configs = db.query(IntegrationConfig).all()
    live_statuses = {s["key"]: s for s in list_adapters_status()}
    return {
        "items": [
            {
                "key": c.key,
                "name": c.name,
                "description": c.description,
                "category": c.category,
                "mode": live_statuses.get(c.key, {}).get("mode", c.mode),
                "status": live_statuses.get(c.key, {}).get("status", c.status),
                "endpoint_base": c.endpoint_base,
                "docs_note": c.docs_note,
                "live_integration_available": live_statuses.get(c.key, {}).get("live_integration_available", False),
            }
            for c in configs
        ]
    }

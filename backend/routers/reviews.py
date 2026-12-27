"""Institute review of student applications."""
from __future__ import annotations

import json
import re

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import (
    AdminInstitution,
    Application,
    ApplicationReview,
    Notification,
    StudentDocument,
    StudentProfile,
    User,
)
from backend.routers.applications import serialize_review
from backend.schemas import AdminInstitutionIn, ApplicationReviewIn
from backend.security import log_audit, require_roles
from backend.services.profile import serialize_profile

router = APIRouter(prefix="/api/admin", tags=["Institute Reviews"])

DECISION_LABELS = {
    "approved": "approved",
    "changes_requested": "asked for changes to",
    "rejected": "rejected",
}


def _normalize(name: str | None) -> str:
    """Compare institute names ignoring case, punctuation and spacing."""
    return " ".join(re.findall(r"\w+", (name or "").casefold()))


def _institution_of(db: Session, admin: User) -> str | None:
    row = db.get(AdminInstitution, admin.id)
    return row.institution if row else None


def _institute_students(db: Session, institution: str | None) -> dict[int, StudentProfile]:
    wanted = _normalize(institution)
    if not wanted:
        return {}
    return {p.user_id: p for p in db.query(StudentProfile).all() if _normalize(p.institution) == wanted}


def _reviewable_application(db: Session, admin: User, application_id: int):
    students = _institute_students(db, _institution_of(db, admin))
    app = db.get(Application, application_id)
    # Same response for "missing" and "another institute", so ids reveal nothing
    if not app or app.user_id not in students or app.status == "Draft":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found for your institute.")
    return app, students[app.user_id]


def _summary(app: Application) -> dict:
    return {
        "id": app.id,
        "student_name": app.user.full_name,
        "scholarship_name": app.scholarship.name,
        "status": app.status,
        "updated_at": app.updated_at.isoformat() if app.updated_at else None,
        "latest_review": serialize_review(app, app.reviews[0]) if app.reviews else None,
    }


@router.get("/institution")
def get_institution(admin: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    names = {p.institution.strip() for p in db.query(StudentProfile).all() if (p.institution or "").strip()}
    return {"institution": _institution_of(db, admin), "known_institutions": sorted(names)}


@router.put("/institution")
def set_institution(
    payload: AdminInstitutionIn,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    name = payload.institution.strip()
    if not _normalize(name):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Enter the institute name.")
    row = db.get(AdminInstitution, admin.id)
    if row:
        row.institution = name
    else:
        db.add(AdminInstitution(user_id=admin.id, institution=name))
    log_audit(db, admin.id, "admin.institution_set", "user", admin.id, {"institution": name})
    db.commit()
    return {"institution": name}


@router.get("/reviews")
def list_reviewable(admin: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    institution = _institution_of(db, admin)
    students = _institute_students(db, institution)
    apps = (
        db.query(Application)
        .filter(Application.user_id.in_(students), Application.status != "Draft")
        .order_by(Application.updated_at.desc())
        .all()
    )
    return {"institution": institution, "items": [_summary(a) for a in apps]}


@router.get("/reviews/{application_id}")
def get_review_form(
    application_id: int,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    app, profile = _reviewable_application(db, admin, application_id)
    uploads: dict[str, list[str]] = {}
    for doc in db.query(StudentDocument).filter(StudentDocument.user_id == app.user_id):
        uploads.setdefault(doc.category.lower(), []).append(doc.title)
    try:
        values = json.loads(app.specific_fields_json or "{}")
        schema = json.loads(app.scholarship.specific_fields_schema or "[]")
    except json.JSONDecodeError:
        values, schema = {}, []
    labels = {f.get("key"): f.get("label") for f in schema}
    return {
        **_summary(app),
        "student_email": app.user.email,
        # Bank, disability and address details are withheld from reviewers
        "profile": serialize_profile(profile, include_sensitive=False),
        "specific_fields": [{"label": labels.get(k, k), "value": v} for k, v in values.items()],
        "student_notes": app.student_notes,
        "documents": [
            {
                "label": rd.label,
                "is_mandatory": rd.is_mandatory,
                "uploads": uploads.get(rd.document_type.lower(), []),
            }
            for rd in app.scholarship.required_documents
        ],
        "reviews": [serialize_review(app, r) for r in app.reviews],
    }


@router.post("/reviews/{application_id}", status_code=status.HTTP_201_CREATED)
def submit_review(
    application_id: int,
    payload: ApplicationReviewIn,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    app, _profile = _reviewable_application(db, admin, application_id)
    review = ApplicationReview(
        application_id=app.id,
        reviewer_id=admin.id,
        institution=_institution_of(db, admin),
        decision=payload.decision,
        comment=(payload.comment or "").strip() or None,
        application_version=app.updated_at,
    )
    db.add(review)
    db.add(Notification(
        user_id=app.user_id,
        title="Institute review received",
        message=f"Your institute {DECISION_LABELS[payload.decision]} your application for {app.scholarship.name}.",
        kind="application",
        action_url=f"/student/applications/{app.id}",
    ))
    log_audit(db, admin.id, "application.review", "application", app.id, {"decision": payload.decision})
    db.commit()
    db.refresh(review)
    return serialize_review(app, review)

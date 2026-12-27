"""Institute review of student applications."""
from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import (
    Application,
    ApplicationReview,
    Notification,
    StudentDocument,
    StudentProfile,
    User,
)
from backend.routers.applications import serialize_review
from backend.routers.documents import _safe_doc_path
from backend.schemas import ApplicationReviewIn
from backend.security import log_audit, require_roles
from backend.services.institute import institute_student_ids, institution_of
from backend.services.profile import serialize_profile

router = APIRouter(prefix="/api/admin", tags=["Institute Reviews"])

DECISION_LABELS = {
    "approved": "approved",
    "changes_requested": "asked for changes to",
    "rejected": "rejected",
}


def _reviewable_application(db: Session, admin: User, application_id: int) -> Application:
    app = db.get(Application, application_id)
    # Same response for "missing" and "another institute", so ids reveal nothing
    if not app or app.user_id not in institute_student_ids(db, admin) or app.status == "Draft":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found for your institute.")
    return app


def _reviewable_documents(db: Session, app: Application) -> list[StudentDocument]:
    """The student's uploads that belong to this application, and nothing else from the vault."""
    wanted = {rd.document_type.lower() for rd in app.scholarship.required_documents}
    return [
        doc for doc in db.query(StudentDocument).filter(StudentDocument.user_id == app.user_id)
        if doc.category.lower() in wanted or doc.id == app.evidence_document_id
    ]


def _file_info(doc: StudentDocument) -> dict:
    return {"id": doc.id, "title": doc.title, "filename": doc.original_filename, "mime_type": doc.mime_type}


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
    # Read only: assigned on the server with backend/assign_institute.py
    return {"institution": institution_of(db, admin)}


@router.get("/reviews")
def list_reviewable(admin: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    institution = institution_of(db, admin)
    students = institute_student_ids(db, admin)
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
    app = _reviewable_application(db, admin, application_id)
    profile = db.query(StudentProfile).filter(StudentProfile.user_id == app.user_id).first()
    uploads = _reviewable_documents(db, app)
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
                "uploads": [_file_info(d) for d in uploads if d.category.lower() == rd.document_type.lower()],
            }
            for rd in app.scholarship.required_documents
        ],
        "submission_proof": next((_file_info(d) for d in uploads if d.id == app.evidence_document_id), None),
        "reviews": [serialize_review(app, r) for r in app.reviews],
    }


@router.get("/reviews/{application_id}/documents/{document_id}")
def get_review_document(
    application_id: int,
    document_id: int,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    app = _reviewable_application(db, admin, application_id)
    doc = next((d for d in _reviewable_documents(db, app) if d.id == document_id), None)
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found for this application.")
    path = _safe_doc_path(doc.stored_filename)
    if not path.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Stored file is missing on server.")
    log_audit(db, admin.id, "document.review_view", "student_document", doc.id, {"application_id": app.id})
    db.commit()
    return FileResponse(path=str(path), media_type=doc.mime_type, filename=doc.original_filename,
                        content_disposition_type="inline")


@router.post("/reviews/{application_id}", status_code=status.HTTP_201_CREATED)
def submit_review(
    application_id: int,
    payload: ApplicationReviewIn,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    app = _reviewable_application(db, admin, application_id)
    review = ApplicationReview(
        application_id=app.id,
        reviewer_id=admin.id,
        institution=institution_of(db, admin),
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

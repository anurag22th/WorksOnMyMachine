from __future__ import annotations

import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, object_session

from backend.database import get_db
from backend.models import (
    Application,
    ApplicationHistory,
    Scholarship,
    StudentDocument,
    StudentProfile,
    User,
)
from backend.schemas import (
    APPLICATION_STATUSES,
    STUDENT_REPORTABLE_STATUSES,
    ApplicationCreateRequest,
    ApplicationUpdateRequest,
)
from backend.security import get_current_user, log_audit
from backend.services.eligibility import evaluate_eligibility
from backend.services.institute import deadlines_for_student, institute_student_ids
from backend.services.profile import serialize_profile

router = APIRouter(prefix="/api/applications", tags=["Applications & Readiness"])


def _build_readiness(db: Session, user: User, scholarship: Scholarship, app: Application | None = None) -> dict:
    profile = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    elig = evaluate_eligibility(scholarship, profile)
    docs = db.query(StudentDocument).filter(StudentDocument.user_id == user.id).all()
    docs_by_cat: dict[str, list[dict]] = {}
    for d in docs:
        docs_by_cat.setdefault(d.category.lower(), []).append({
            "id": d.id,
            "title": d.title,
            "original_filename": d.original_filename,
            "expiry_date": d.expiry_date,
            "status": d.status,
        })

    available_docs = []
    missing_docs = []
    for rd in scholarship.required_documents:
        matches = docs_by_cat.get(rd.document_type.lower(), [])
        entry = {
            "document_type": rd.document_type,
            "label": rd.label,
            "description": rd.description,
            "is_mandatory": rd.is_mandatory,
            "accepted_formats": rd.accepted_formats,
            "max_size_mb": rd.max_size_mb,
            "matched_uploads": matches,
        }
        if matches:
            available_docs.append(entry)
        elif rd.is_mandatory:
            missing_docs.append(entry)
        else:
            available_docs.append({**entry, "optional_not_uploaded": True})

    try:
        specific_schema = json.loads(scholarship.specific_fields_schema) if scholarship.specific_fields_schema else []
    except json.JSONDecodeError:
        specific_schema = []
    try:
        specific_values = json.loads(app.specific_fields_json) if (app and app.specific_fields_json) else {}
    except json.JSONDecodeError:
        specific_values = {}
    try:
        checklist = json.loads(app.checklist_json) if (app and app.checklist_json) else {}
    except json.JSONDecodeError:
        checklist = {}

    missing_specific = [
        f["label"]
        for f in specific_schema
        if f.get("required") and not str(specific_values.get(f["key"], "")).strip()
    ]

    profile_data = serialize_profile(profile, include_sensitive=True)
    profile_ready = profile_data["completion_percent"] >= 60
    docs_ready = len(missing_docs) == 0
    fields_ready = len(missing_specific) == 0

    default_checklist = [
        {"key": "profile_reviewed", "label": "Reviewed reusable student profile details", "done": bool(checklist.get("profile_reviewed", False))},
        {"key": "eligibility_reviewed", "label": "Reviewed rule-based eligibility result", "done": bool(checklist.get("eligibility_reviewed", False))},
        {"key": "documents_verified", "label": "Verified required documents are clear and unexpired", "done": bool(checklist.get("documents_verified", False))},
        {"key": "instructions_read", "label": "Read official application instructions & deadline", "done": bool(checklist.get("instructions_read", False))},
    ]
    checklist_all_done = all(c["done"] for c in default_checklist)

    can_continue_to_portal = profile_ready and docs_ready and fields_ready and checklist_all_done

    blockers = []
    if not profile_ready:
        blockers.append(f"Profile completion is {profile_data['completion_percent']}% (recommended ≥60%).")
    if not docs_ready:
        blockers.append(f"{len(missing_docs)} mandatory document(s) missing from your Document Vault.")
    if not fields_ready:
        blockers.append(f"{len(missing_specific)} scholarship-specific field(s) still required.")
    if not checklist_all_done:
        blockers.append("Complete all final readiness checklist items before continuing to the official portal.")

    return {
        "scholarship": {
            "id": scholarship.id,
            "name": scholarship.name,
            "provider": scholarship.provider,
            "official_url": scholarship.official_url,
            "official_tracking_url": scholarship.official_tracking_url,
            "application_end_date": scholarship.application_end_date,
            "institute_deadline": deadlines_for_student(db, user).get(scholarship.id),
            "application_instructions": scholarship.application_instructions,
            "verification_status": scholarship.verification_status,
            "last_verified_at": scholarship.last_verified_at,
        },
        "profile_summary": profile_data,
        "eligibility": elig,
        "available_documents": available_docs,
        "missing_documents": missing_docs,
        "specific_fields_schema": specific_schema,
        "specific_fields_values": specific_values,
        "missing_specific_fields": missing_specific,
        "checklist": default_checklist,
        "can_continue_to_portal": can_continue_to_portal,
        "blockers": blockers,
    }


def serialize_review(app: Application, review) -> dict:
    return {
        "id": review.id,
        "decision": review.decision,
        "comment": review.comment,
        "institution": review.institution,
        "reviewer": review.reviewer.full_name if review.reviewer else None,
        "created_at": review.created_at.isoformat() if review.created_at else None,
        "changed_since_review": review.application_version != app.updated_at,
    }


def _serialize_app(app: Application, include_history: bool = False) -> dict:
    try:
        specific_fields = json.loads(app.specific_fields_json or "{}")
    except json.JSONDecodeError:
        specific_fields = {}
    try:
        checklist = json.loads(app.checklist_json or "{}")
    except json.JSONDecodeError:
        checklist = {}

    data = {
        "id": app.id,
        "user_id": app.user_id,
        "scholarship_id": app.scholarship_id,
        "scholarship_name": app.scholarship.name if app.scholarship else None,
        "provider": app.scholarship.provider if app.scholarship else None,
        "official_url": app.scholarship.official_url if app.scholarship else None,
        "official_tracking_url": app.scholarship.official_tracking_url if app.scholarship else None,
        "deadline": app.scholarship.application_end_date if app.scholarship else None,
        "status": app.status,
        "institute_deadline": deadlines_for_student(object_session(app), app.user).get(app.scholarship_id),
        "specific_fields": specific_fields,
        "checklist": checklist,
        "reference_number": app.reference_number,
        "student_notes": app.student_notes,
        "evidence_document_id": app.evidence_document_id,
        "last_status_source": app.last_status_source,
        "is_officially_verified": app.status == "Submitted — Officially Confirmed" or app.official_verified_at is not None,
        "portal_redirected_at": app.portal_redirected_at.isoformat() if app.portal_redirected_at else None,
        "submitted_at": app.submitted_at.isoformat() if app.submitted_at else None,
        "official_verified_at": app.official_verified_at.isoformat() if app.official_verified_at else None,
        "created_at": app.created_at.isoformat() if app.created_at else None,
        "updated_at": app.updated_at.isoformat() if app.updated_at else None,
    }
    data["institute_reviews"] = [serialize_review(app, r) for r in app.reviews]
    if include_history:
        data["history"] = [
            {
                "id": h.id,
                "from_status": h.from_status,
                "to_status": h.to_status,
                "source": h.source,
                "note": h.note,
                "created_at": h.created_at.isoformat() if h.created_at else None,
            }
            for h in app.history
        ]
    return data


@router.get("/statuses")
def get_statuses():
    return {
        "all_statuses": APPLICATION_STATUSES,
        "student_reportable_statuses": STUDENT_REPORTABLE_STATUSES,
    }


@router.get("")
def list_my_applications(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    apps = (
        db.query(Application)
        .filter(Application.user_id == user.id)
        .order_by(Application.updated_at.desc())
        .all()
    )
    return {"items": [_serialize_app(a, include_history=True) for a in apps], "total": len(apps)}


@router.get("/readiness/{scholarship_id}")
def get_readiness(
    scholarship_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sch = db.query(Scholarship).filter(Scholarship.id == scholarship_id).first()
    if not sch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scholarship not found.")
    existing = (
        db.query(Application)
        .filter(Application.user_id == user.id, Application.scholarship_id == scholarship_id)
        .first()
    )
    result = _build_readiness(db, user, sch, existing)
    result["application"] = _serialize_app(existing, include_history=True) if existing else None
    return result


@router.post("", status_code=status.HTTP_201_CREATED)
def create_or_get_application(
    payload: ApplicationCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sch = db.query(Scholarship).filter(Scholarship.id == payload.scholarship_id).first()
    if not sch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scholarship not found.")

    existing = (
        db.query(Application)
        .filter(Application.user_id == user.id, Application.scholarship_id == payload.scholarship_id)
        .first()
    )
    if existing:
        if payload.specific_fields is not None:
            existing.specific_fields_json = json.dumps(payload.specific_fields)
        if payload.checklist is not None:
            existing.checklist_json = json.dumps(payload.checklist)
        if payload.student_notes is not None:
            existing.student_notes = payload.student_notes
        db.commit()
        db.refresh(existing)
        return _serialize_app(existing, include_history=True)

    app = Application(
        user_id=user.id,
        scholarship_id=payload.scholarship_id,
        status="Preparing",
        specific_fields_json=json.dumps(payload.specific_fields or {}),
        checklist_json=json.dumps(payload.checklist or {}),
        student_notes=payload.student_notes,
        last_status_source="student_reported",
    )
    db.add(app)
    db.flush()
    db.add(
        ApplicationHistory(
            application_id=app.id,
            actor_id=user.id,
            from_status=None,
            to_status="Preparing",
            source="system",
            note="Application preparation workspace created.",
        )
    )
    log_audit(db, user.id, "application.create", "application", app.id, {"scholarship_id": sch.id})
    db.commit()
    db.refresh(app)
    return _serialize_app(app, include_history=True)


@router.get("/{application_id}")
def get_application(
    application_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    app = db.query(Application).filter(Application.id == application_id).first()
    if not app:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")
    if app.user_id != user.id and not (user.role == "admin" and app.user_id in institute_student_ids(db, user)):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied to this application.")
    data = _serialize_app(app, include_history=True)
    if app.scholarship and app.user_id == user.id:
        data["readiness"] = _build_readiness(db, user, app.scholarship, app)
    return data


@router.put("/{application_id}")
def update_application(
    application_id: int,
    payload: ApplicationUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    app = db.query(Application).filter(Application.id == application_id).first()
    if not app:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")
    if app.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    if payload.specific_fields is not None:
        app.specific_fields_json = json.dumps(payload.specific_fields)
    if payload.checklist is not None:
        app.checklist_json = json.dumps(payload.checklist)
    if payload.student_notes is not None:
        app.student_notes = payload.student_notes
    if payload.reference_number is not None:
        app.reference_number = payload.reference_number.strip() or None
    if payload.evidence_document_id is not None:
        doc = db.query(StudentDocument).filter(
            StudentDocument.id == payload.evidence_document_id,
            StudentDocument.user_id == user.id,
        ).first()
        if not doc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Evidence document not found in your vault.")
        app.evidence_document_id = doc.id

    old_status = app.status
    if payload.status:
        if payload.status == "Submitted — Officially Confirmed":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only an authorized official portal integration can mark an application as Officially Confirmed. Use 'Submitted — Student Reported' instead.",
            )
        if payload.status not in STUDENT_REPORTABLE_STATUSES:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid application status.")
        if payload.status != old_status:
            app.status = payload.status
            app.last_status_source = "student_reported"
            if payload.status == "Submitted — Student Reported" and not app.submitted_at:
                app.submitted_at = datetime.now(timezone.utc)
            db.add(
                ApplicationHistory(
                    application_id=app.id,
                    actor_id=user.id,
                    from_status=old_status,
                    to_status=payload.status,
                    source="student_reported",
                    note=payload.student_notes or "Status updated manually by student.",
                )
            )
    else:
        # Auto-promote Draft/Preparing -> Ready to Apply when readiness criteria are complete
        if app.scholarship and app.status in ("Draft", "Preparing"):
            readiness = _build_readiness(db, user, app.scholarship, app)
            if readiness["can_continue_to_portal"]:
                app.status = "Ready to Apply"
                db.add(
                    ApplicationHistory(
                        application_id=app.id,
                        actor_id=user.id,
                        from_status=old_status,
                        to_status="Ready to Apply",
                        source="system",
                        note="All required preparation steps completed.",
                    )
                )

    db.commit()
    db.refresh(app)
    return _serialize_app(app, include_history=True)


@router.post("/{application_id}/continue-to-portal")
def record_portal_redirect(
    application_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Records that the student was redirected to the official portal. NEVER marks application as submitted!"""
    app = db.query(Application).filter(Application.id == application_id).first()
    if not app:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")
    if app.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    readiness = _build_readiness(db, user, app.scholarship, app)
    if not readiness["can_continue_to_portal"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please complete all required preparation steps before continuing to the official portal.",
        )

    old_status = app.status
    app.portal_redirected_at = datetime.now(timezone.utc)
    if app.status in ("Draft", "Preparing", "Ready to Apply"):
        app.status = "Redirected to Official Portal"
        app.last_status_source = "system"
        db.add(
            ApplicationHistory(
                application_id=app.id,
                actor_id=user.id,
                from_status=old_status,
                to_status="Redirected to Official Portal",
                source="system",
                note="Student opened the official scholarship portal. Submission is NOT confirmed automatically.",
            )
        )
    log_audit(db, user.id, "application.portal_redirect", "application", app.id, {"url": app.scholarship.official_url})
    db.commit()
    db.refresh(app)

    return {
        "official_url": app.scholarship.official_url,
        "status": app.status,
        "notice": "ScholarOne opened the official portal link. This does NOT submit your application. After applying on the portal, update your status to 'Submitted — Student Reported' and record your reference number.",
        "application": _serialize_app(app, include_history=True),
    }


@router.delete("/{application_id}")
def delete_application(
    application_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    app = db.query(Application).filter(Application.id == application_id).first()
    if not app:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")
    if app.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    db.delete(app)
    db.commit()
    return {"deleted": True, "id": application_id}

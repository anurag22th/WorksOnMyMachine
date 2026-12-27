from __future__ import annotations

from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import (
    Application,
    EducationRecord,
    CalendarReminder,
    Notification,
    NotificationState,
    SavedScholarship,
    Scholarship,
    StudentDocument,
    StudentProfile,
    User,
    UserIntegrationLink,
)
from backend.schemas import StudentProfileUpdate, UserSettingsUpdate
from backend.security import get_current_user, log_audit
from backend.services.eligibility import evaluate_eligibility
from backend.services.institute import deadlines_for_student, institute_student_ids
from backend.services.profile import calculate_profile_completion, serialize_profile

router = APIRouter(prefix="/api/students", tags=["Student Profile & Dashboard"])


def _get_or_create_profile(db: Session, user: User) -> StudentProfile:
    profile = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    if not profile:
        profile = StudentProfile(
            user_id=user.id,
            full_name=user.full_name,
            contact_email=user.email,
            phone=user.phone,
        )
        pct, _ = calculate_profile_completion(profile)
        profile.completion_percent = pct
        db.add(profile)
        db.commit()
        db.refresh(profile)
    return profile


@router.get("/me/profile")
def get_my_profile(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    profile = _get_or_create_profile(db, user)
    return serialize_profile(profile, include_sensitive=True)


@router.get("/{student_id}/profile")
def get_student_profile_by_id(
    student_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user.id != student_id and not (user.role == "admin" and student_id in institute_student_ids(db, user)):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only access your own student profile.")
    target = db.query(User).filter(User.id == student_id).first()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found.")
    profile = db.query(StudentProfile).filter(StudentProfile.user_id == student_id).first()
    # Admins do not automatically receive sensitive bank/disability fields unless explicitly scoped
    return serialize_profile(profile, include_sensitive=(user.id == student_id))


@router.put("/me/profile")
def update_my_profile(
    payload: StudentProfileUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_profile(db, user)
    updates = payload.model_dump(exclude_unset=True)
    updates.pop("education_history", None)
    if payload.education_history is not None:
        profile.education_history = [EducationRecord(**e.model_dump()) for e in payload.education_history]
        profile.updated_at = datetime.now(timezone.utc)
    for field, value in updates.items():
        if isinstance(value, str):
            value = value.strip() or None
        setattr(profile, field, value)

    if updates.get("full_name"):
        user.full_name = updates["full_name"].strip()

    pct, missing = calculate_profile_completion(profile)
    profile.completion_percent = pct
    log_audit(db, user.id, "profile.update", "student_profile", profile.id, {"completion": pct, "submitted": profile.is_submitted})
    db.commit()
    db.refresh(profile)
    return serialize_profile(profile, include_sensitive=True)


@router.get("/me/dashboard")
def get_dashboard(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    profile = _get_or_create_profile(db, user)
    pct, missing_profile_fields = calculate_profile_completion(profile)
    profile.completion_percent = pct
    db.commit()

    published = db.query(Scholarship).filter(Scholarship.status == "published").all()
    saved_rows = db.query(SavedScholarship).filter(SavedScholarship.user_id == user.id).all()
    saved_ids = {r.scholarship_id for r in saved_rows}
    docs = db.query(StudentDocument).filter(StudentDocument.user_id == user.id).all()
    doc_types = {d.category.lower() for d in docs}
    apps = db.query(Application).filter(Application.user_id == user.id).order_by(Application.updated_at.desc()).all()

    # Eligibility-scored recommendations
    recs = []
    for s in published:
        ev = evaluate_eligibility(s, profile)
        recs.append({
            "id": s.id,
            "name": s.name,
            "provider": s.provider,
            "category": s.category,
            "award_amount_display": s.award_amount_display,
            "application_end_date": s.application_end_date,
            "verification_status": s.verification_status,
            "is_saved": s.id in saved_ids,
            "eligibility_status": ev["status"],
            "match_score": ev["match_score"],
        })
    recs.sort(key=lambda r: (
        0 if r["eligibility_status"] == "Eligible" else (1 if r["eligibility_status"] == "Possibly Eligible" else 2),
        -r["match_score"],
        r["application_end_date"] or "9999-12-31",
    ))

    # Missing documents across saved or started scholarships
    target_sch_ids = saved_ids | {a.scholarship_id for a in apps}
    missing_docs_set: dict[str, dict] = {}
    for s in published:
        if s.id in target_sch_ids:
            for rd in s.required_documents:
                if rd.is_mandatory and rd.document_type.lower() not in doc_types:
                    missing_docs_set[rd.document_type] = {
                        "document_type": rd.document_type,
                        "label": rd.label,
                        "needed_for": s.name,
                        "scholarship_id": s.id,
                    }

    # Upcoming deadlines (real database dates >= today or all future)
    today_iso = date.today().isoformat()
    upcoming = []
    mine = deadlines_for_student(db, user)
    for s in published:
        if s.id in mine and mine[s.id]["date"] >= today_iso:
            upcoming.append({
                "scholarship_id": s.id,
                "name": s.name,
                "date": mine[s.id]["date"],
                "days_left": (date.fromisoformat(mine[s.id]["date"]) - date.today()).days,
                "is_saved": s.id in saved_ids,
                "is_institute": True,
            })
        if s.application_end_date and s.application_end_date >= today_iso:
            d_obj = date.fromisoformat(s.application_end_date)
            upcoming.append({
                "scholarship_id": s.id,
                "name": s.name,
                "date": s.application_end_date,
                "days_left": (d_obj - date.today()).days,
                "is_saved": s.id in saved_ids,
            })
    upcoming.sort(key=lambda x: x["date"])

    # Application status summary
    status_counts: dict[str, int] = {}
    for a in apps:
        status_counts[a.status] = status_counts.get(a.status, 0) + 1

    # Unread notifications count & latest
    notifs = (
        db.query(Notification)
        .filter(
            Notification.is_published == True,  # noqa: E712
            or_(Notification.user_id == user.id, Notification.user_id.is_(None)),
        )
        .order_by(Notification.created_at.desc())
        .limit(20)
        .all()
    )
    states = {
        ns.notification_id: ns
        for ns in db.query(NotificationState).filter(NotificationState.user_id == user.id).all()
    }
    latest_notifs = []
    unread_count = 0
    for n in notifs:
        st = states.get(n.id)
        if st and st.is_deleted:
            continue
        is_read = bool(st and st.is_read)
        if not is_read:
            unread_count += 1
        if len(latest_notifs) < 4:
            latest_notifs.append({
                "id": n.id,
                "title": n.title,
                "message": n.message,
                "kind": n.kind,
                "action_url": n.action_url,
                "is_read": is_read,
                "created_at": n.created_at.isoformat() if n.created_at else None,
            })

    # Recent activity from applications + documents
    activity = []
    for a in apps[:4]:
        sch_name = a.scholarship.name if a.scholarship else f"Scholarship #{a.scholarship_id}"
        activity.append({
            "type": "application",
            "title": f"{sch_name} — {a.status}",
            "timestamp": a.updated_at.isoformat() if a.updated_at else None,
            "href": f"/student/applications/{a.id}",
        })
    for d in sorted(docs, key=lambda x: x.uploaded_at or datetime.min.replace(tzinfo=timezone.utc), reverse=True)[:3]:
        activity.append({
            "type": "document",
            "title": f"Uploaded {d.title}",
            "timestamp": d.uploaded_at.isoformat() if d.uploaded_at else None,
            "href": "/student/documents",
        })
    activity.sort(key=lambda x: x["timestamp"] or "", reverse=True)

    return {
        "user": {"id": user.id, "full_name": user.full_name, "email": user.email},
        "profile_completion": {
            "percent": pct,
            "missing_fields": missing_profile_fields,
            "is_submitted": profile.is_submitted,
        },
        "counts": {
            "saved_scholarships": len(saved_ids),
            "total_published_scholarships": len(published),
            "eligible_count": sum(1 for r in recs if r["eligibility_status"] == "Eligible"),
            "possibly_eligible_count": sum(1 for r in recs if r["eligibility_status"] == "Possibly Eligible"),
            "documents_uploaded": len(docs),
            "missing_documents": len(missing_docs_set),
            "applications_total": len(apps),
            "upcoming_deadlines": len(upcoming),
            "unread_notifications": unread_count,
            "reminders_count": db.query(CalendarReminder).filter(CalendarReminder.user_id == user.id, CalendarReminder.is_completed == False).count(),  # noqa: E712
        },
        "recommended": recs[:4],
        "upcoming_deadlines": upcoming[:4],
        "missing_documents": list(missing_docs_set.values())[:6],
        "application_status_summary": status_counts,
        "recent_activity": activity[:6],
        "notifications": latest_notifs,
    }


@router.get("/me/achievements")
def get_achievements(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    profile = _get_or_create_profile(db, user)
    pct, _ = calculate_profile_completion(profile)
    saved_count = db.query(SavedScholarship).filter(SavedScholarship.user_id == user.id).count()
    docs_count = db.query(StudentDocument).filter(StudentDocument.user_id == user.id).count()
    apps_count = db.query(Application).filter(Application.user_id == user.id).count()
    ready_count = db.query(Application).filter(
        Application.user_id == user.id,
        Application.status.in_(["Ready to Apply", "Redirected to Official Portal", "Submitted — Student Reported", "Submitted — Officially Confirmed", "Approved"]),
    ).count()
    reminders_count = db.query(CalendarReminder).filter(CalendarReminder.user_id == user.id).count()

    milestones = [
        {"title": "Profile Started", "description": "Create your ScholarOne account and start your profile.", "completed": True},
        {"title": "Reusable Profile Complete", "description": "Reach 100% profile completion for accurate rule checks.", "completed": pct >= 100},
        {"title": "First Scholarship Saved", "description": "Bookmark a scholarship you want to explore.", "completed": saved_count >= 1},
        {"title": "Document Vault Started", "description": "Upload your first supporting document.", "completed": docs_count >= 1},
        {"title": "Application Preparation Started", "description": "Create an application preparation draft.", "completed": apps_count >= 1},
        {"title": "Ready to Apply", "description": "Complete readiness checks for a scholarship.", "completed": ready_count >= 1},
        {"title": "Deadline Planned", "description": "Add a personal reminder or milestone to your calendar.", "completed": reminders_count >= 1},
    ]
    return {
        "stats": {
            "profile_percent": pct,
            "saved_scholarships": saved_count,
            "documents_uploaded": docs_count,
            "applications_started": apps_count,
            "milestones_completed": sum(1 for m in milestones if m["completed"]),
            "milestones_total": len(milestones),
        },
        "milestones": milestones,
    }


@router.put("/me/settings")
def update_settings(
    payload: UserSettingsUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(user, k, v)
    db.commit()
    return {
        "full_name": user.full_name,
        "phone": user.phone,
        "email_notifications_enabled": user.email_notifications_enabled,
        "deadline_reminders_enabled": user.deadline_reminders_enabled,
    }


@router.get("/me/integrations")
def get_my_integrations(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    links = db.query(UserIntegrationLink).filter(UserIntegrationLink.user_id == user.id).all()
    return {"items": [{"integration_key": l.integration_key, "status": l.status, "is_sandbox": l.is_sandbox, "external_label": l.external_label} for l in links]}

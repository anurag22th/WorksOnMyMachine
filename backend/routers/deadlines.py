"""Institute-specific scholarship deadlines, managed by that institute's admin."""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import InstituteDeadline, Notification, Scholarship, User
from backend.schemas import InstituteDeadlineIn
from backend.security import log_audit, require_roles
from backend.services.institute import institute_student_ids, institution_of, normalize_institution

router = APIRouter(prefix="/api/admin/deadlines", tags=["Institute Deadlines"])


def _require_institution(db: Session, admin: User) -> str:
    institution = institution_of(db, admin)
    if not institution:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No institute is assigned to your account.")
    return institution


def _find(db: Session, scholarship_id: int, institution: str):
    return (
        db.query(InstituteDeadline)
        .filter(
            InstituteDeadline.scholarship_id == scholarship_id,
            InstituteDeadline.institution_key == normalize_institution(institution),
        )
        .first()
    )


@router.get("")
def list_deadlines(admin: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    institution = institution_of(db, admin)
    if not institution:
        return {"institution": None, "items": []}
    mine = {
        row.scholarship_id: row
        for row in db.query(InstituteDeadline).filter(
            InstituteDeadline.institution_key == normalize_institution(institution)
        )
    }
    scholarships = (
        db.query(Scholarship)
        .filter(Scholarship.status == "published")
        .order_by(Scholarship.application_end_date.asc())
        .all()
    )
    return {
        "institution": institution,
        "items": [
            {
                "scholarship_id": s.id,
                "name": s.name,
                "official_deadline": s.application_end_date,
                "institute_deadline": mine[s.id].deadline if s.id in mine else None,
                "note": mine[s.id].note if s.id in mine else None,
            }
            for s in scholarships
        ],
    }


@router.put("/{scholarship_id}")
def set_deadline(
    scholarship_id: int,
    payload: InstituteDeadlineIn,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    institution = _require_institution(db, admin)
    scholarship = db.get(Scholarship, scholarship_id)
    if not scholarship or scholarship.status != "published":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scholarship not found.")
    if payload.deadline < date.today():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The deadline cannot be in the past.")
    official = scholarship.application_end_date
    if official and payload.deadline.isoformat() > official:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"The institute deadline cannot be after the official deadline ({official}).",
        )

    note = (payload.note or "").strip() or None
    row = _find(db, scholarship_id, institution)
    changed = not row or (row.deadline, row.note) != (payload.deadline.isoformat(), note)
    if not row:
        row = InstituteDeadline(
            scholarship_id=scholarship_id,
            institution_key=normalize_institution(institution),
            institution=institution,
        )
        db.add(row)
    row.deadline, row.note, row.created_by = payload.deadline.isoformat(), note, admin.id
    if changed:
        for student_id in institute_student_ids(db, admin):
            db.add(Notification(
                user_id=student_id,
                title="Institute deadline set",
                message=f"{institution} set a deadline of {row.deadline} for {scholarship.name}.",
                kind="deadline",
                action_url=f"/student/scholarships/{scholarship_id}",
            ))
        log_audit(db, admin.id, "deadline.set", "scholarship", scholarship_id, {"deadline": row.deadline})
    db.commit()
    return {"scholarship_id": scholarship_id, "institute_deadline": row.deadline, "note": row.note}


@router.delete("/{scholarship_id}")
def remove_deadline(
    scholarship_id: int,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    row = _find(db, scholarship_id, _require_institution(db, admin))
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No institute deadline to remove.")
    db.delete(row)
    log_audit(db, admin.id, "deadline.remove", "scholarship", scholarship_id)
    db.commit()
    return {"removed": True}

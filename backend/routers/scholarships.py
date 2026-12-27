from __future__ import annotations

import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import SavedScholarship, Scholarship, StudentProfile, User
from backend.security import get_current_user, get_optional_user
from backend.services.institute import deadlines_for_student
from backend.services.eligibility import evaluate_eligibility

router = APIRouter(prefix="/api/scholarships", tags=["Scholarships"])


def serialize_scholarship(
    s: Scholarship,
    saved_ids: Optional[set[int]] = None,
    profile: Optional[StudentProfile] = None,
    include_details: bool = False,
    institute_deadlines: Optional[dict] = None,
) -> dict:
    try:
        specific_fields = json.loads(s.specific_fields_schema) if s.specific_fields_schema else []
    except json.JSONDecodeError:
        specific_fields = []

    elig = evaluate_eligibility(s, profile) if profile else None

    data = {
        "id": s.id,
        "slug": s.slug,
        "name": s.name,
        "provider": s.provider,
        "category": s.category,
        "state": s.state,
        "education_level": s.education_level,
        "description": s.description,
        "benefits": s.benefits,
        "award_amount_display": s.award_amount_display,
        "award_amount_numeric": s.award_amount_numeric,
        "application_start_date": s.application_start_date,
        "application_end_date": s.application_end_date,
        "institute_deadline": (institute_deadlines or {}).get(s.id),
        "official_url": s.official_url,
        "official_tracking_url": s.official_tracking_url,
        "source_name": s.source_name,
        "status": s.status,
        "verification_status": s.verification_status,
        "last_verified_at": s.last_verified_at,
        "is_saved": (s.id in saved_ids) if saved_ids is not None else False,
        "eligibility_preview": (
            {
                "status": elig["status"],
                "match_score": elig["match_score"],
                "summary": elig["summary"],
            }
            if elig
            else None
        ),
        "updated_at": s.updated_at.isoformat() if s.updated_at else None,
    }
    if include_details:
        data.update(
            {
                "application_instructions": s.application_instructions,
                "specific_fields_schema": specific_fields,
                "eligibility_rules": [
                    {
                        "id": r.id,
                        "field_name": r.field_name,
                        "operator": r.operator,
                        "value": json.loads(r.value_json) if r.value_json else None,
                        "label": r.label,
                        "description": r.description,
                        "is_mandatory": r.is_mandatory,
                        "verification_required": r.verification_required,
                        "sort_order": r.sort_order,
                    }
                    for r in s.eligibility_rules
                ],
                "required_documents": [
                    {
                        "id": d.id,
                        "document_type": d.document_type,
                        "label": d.label,
                        "description": d.description,
                        "is_mandatory": d.is_mandatory,
                        "max_size_mb": d.max_size_mb,
                        "accepted_formats": d.accepted_formats,
                    }
                    for d in s.required_documents
                ],
            }
        )
    return data


@router.get("")
def list_scholarships(
    q: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    education_level: Optional[str] = Query(default=None),
    deadline_before: Optional[str] = Query(default=None),
    saved_only: bool = Query(default=False),
    sort: str = Query(default="deadline"),  # deadline | relevance | eligibility | amount
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user),
):
    query = db.query(Scholarship).filter(Scholarship.status == "published")

    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(
            or_(
                Scholarship.name.ilike(like),
                Scholarship.provider.ilike(like),
                Scholarship.description.ilike(like),
                Scholarship.category.ilike(like),
            )
        )
    if category and category.lower() != "all":
        query = query.filter(Scholarship.category.ilike(category.strip()))
    if state and state.lower() != "all":
        query = query.filter(or_(Scholarship.state.ilike(state.strip()), Scholarship.state == "All India"))
    if education_level and education_level.lower() != "all":
        query = query.filter(Scholarship.education_level.ilike(f"%{education_level.strip()}%"))
    if deadline_before:
        query = query.filter(Scholarship.application_end_date.isnot(None), Scholarship.application_end_date <= deadline_before)

    saved_ids: set[int] = set()
    profile: Optional[StudentProfile] = None
    if user:
        saved_ids = {
            row.scholarship_id
            for row in db.query(SavedScholarship).filter(SavedScholarship.user_id == user.id).all()
        }
        profile = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()

    if saved_only:
        if not user:
            return {"items": [], "total": 0, "page": page, "page_size": page_size, "facets": _get_facets(db)}
        if not saved_ids:
            return {"items": [], "total": 0, "page": page, "page_size": page_size, "facets": _get_facets(db)}
        query = query.filter(Scholarship.id.in_(saved_ids))

    rows = query.all()
    mine = deadlines_for_student(db, user)
    items = [serialize_scholarship(s, saved_ids=saved_ids, profile=profile, include_details=True, institute_deadlines=mine) for s in rows]

    if sort == "deadline":
        items.sort(key=lambda x: x["application_end_date"] or "9999-12-31")
    elif sort == "amount":
        items.sort(key=lambda x: x["award_amount_numeric"] or 0, reverse=True)
    elif sort == "eligibility":
        items.sort(
            key=lambda x: (x["eligibility_preview"]["match_score"] if x["eligibility_preview"] else 0),
            reverse=True,
        )
    else:
        # Relevance: prioritize eligibility score when logged in, then verified status, then deadline
        items.sort(
            key=lambda x: (
                -(x["eligibility_preview"]["match_score"] if x["eligibility_preview"] else 0),
                0 if x["verification_status"] == "verified" else 1,
                x["application_end_date"] or "9999-12-31",
            )
        )

    total = len(items)
    start = (page - 1) * page_size
    paged = items[start : start + page_size]

    return {
        "items": paged,
        "total": total,
        "page": page,
        "page_size": page_size,
        "facets": _get_facets(db),
    }


def _get_facets(db: Session) -> dict:
    rows = db.query(Scholarship).filter(Scholarship.status == "published").all()
    return {
        "categories": sorted({r.category for r in rows if r.category}),
        "states": sorted({r.state for r in rows if r.state}),
        "education_levels": sorted({r.education_level for r in rows if r.education_level}),
    }


@router.get("/saved/list")
def list_saved_scholarships(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    saved_rows = (
        db.query(SavedScholarship)
        .filter(SavedScholarship.user_id == user.id)
        .order_by(SavedScholarship.created_at.desc())
        .all()
    )
    saved_ids = {r.scholarship_id for r in saved_rows}
    profile = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    mine = deadlines_for_student(db, user)
    items = []
    for sr in saved_rows:
        if sr.scholarship and sr.scholarship.status == "published":
            items.append(serialize_scholarship(sr.scholarship, saved_ids=saved_ids, profile=profile, include_details=True, institute_deadlines=mine))
    return {"items": items, "total": len(items)}


@router.get("/{scholarship_id}")
def get_scholarship(
    scholarship_id: int,
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user),
):
    sch = db.query(Scholarship).filter(Scholarship.id == scholarship_id).first()
    if not sch or (sch.status != "published" and (not user or user.role != "admin")):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scholarship not found.")

    saved_ids: set[int] = set()
    profile: Optional[StudentProfile] = None
    if user:
        saved = (
            db.query(SavedScholarship)
            .filter(SavedScholarship.user_id == user.id, SavedScholarship.scholarship_id == sch.id)
            .first()
        )
        if saved:
            saved_ids.add(sch.id)
        profile = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()

    return serialize_scholarship(sch, saved_ids=saved_ids, profile=profile, include_details=True,
                                 institute_deadlines=deadlines_for_student(db, user))


@router.post("/{scholarship_id}/save")
def save_scholarship(
    scholarship_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sch = db.query(Scholarship).filter(Scholarship.id == scholarship_id, Scholarship.status == "published").first()
    if not sch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scholarship not found.")
    existing = (
        db.query(SavedScholarship)
        .filter(SavedScholarship.user_id == user.id, SavedScholarship.scholarship_id == scholarship_id)
        .first()
    )
    if not existing:
        db.add(SavedScholarship(user_id=user.id, scholarship_id=scholarship_id))
        db.commit()
    return {"saved": True, "scholarship_id": scholarship_id}


@router.delete("/{scholarship_id}/save")
def unsave_scholarship(
    scholarship_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(SavedScholarship).filter(
        SavedScholarship.user_id == user.id,
        SavedScholarship.scholarship_id == scholarship_id,
    ).delete()
    db.commit()
    return {"saved": False, "scholarship_id": scholarship_id}

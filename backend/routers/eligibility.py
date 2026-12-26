from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import Scholarship, StudentProfile, User
from backend.schemas import EligibilityCheckRequest
from backend.security import get_current_user
from backend.services.eligibility import evaluate_eligibility

router = APIRouter(prefix="/api/eligibility", tags=["Eligibility Engine"])


@router.post("/check")
def check_eligibility(
    payload: EligibilityCheckRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sch = db.query(Scholarship).filter(Scholarship.id == payload.scholarship_id).first()
    if not sch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scholarship not found.")
    profile = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    return evaluate_eligibility(sch, profile, profile_override=payload.profile_override)


@router.get("/assessments")
def list_all_assessments(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    profile = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    scholarships = db.query(Scholarship).filter(Scholarship.status == "published").all()
    results = []
    for sch in scholarships:
        ev = evaluate_eligibility(sch, profile)
        ev["provider"] = sch.provider
        ev["category"] = sch.category
        ev["application_end_date"] = sch.application_end_date
        ev["official_url"] = sch.official_url
        ev["verification_status"] = sch.verification_status
        results.append(ev)
    order = {"Eligible": 0, "Possibly Eligible": 1, "Insufficient Information": 2, "Not Eligible": 3}
    results.sort(key=lambda r: (order.get(r["status"], 4), -r["match_score"]))
    return {"items": results, "total": len(results)}


@router.get("/{scholarship_id}")
def get_assessment_for_scholarship(
    scholarship_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sch = db.query(Scholarship).filter(Scholarship.id == scholarship_id).first()
    if not sch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scholarship not found.")
    profile = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    return evaluate_eligibility(sch, profile)

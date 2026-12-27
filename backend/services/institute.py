"""Which students an admin may see: only those of the institute assigned to that admin."""
from __future__ import annotations

import re
from typing import Optional

from sqlalchemy.orm import Session

from backend.models import AdminInstitution, InstituteDeadline, StudentProfile, User


def normalize_institution(name: Optional[str]) -> str:
    """Compare institute names ignoring case, punctuation and spacing."""
    return " ".join(re.findall(r"\w+", (name or "").casefold()))


def institution_of(db: Session, admin: User) -> Optional[str]:
    row = db.get(AdminInstitution, admin.id)
    return row.institution if row else None


def institute_student_ids(db: Session, admin: User) -> set[int]:
    """Empty when the admin has no institute, so access is denied by default."""
    wanted = normalize_institution(institution_of(db, admin))
    if not wanted:
        return set()
    rows = (
        db.query(StudentProfile.user_id, StudentProfile.institution)
        .join(User, User.id == StudentProfile.user_id)
        .filter(User.role == "student")
        .all()
    )
    return {user_id for user_id, name in rows if normalize_institution(name) == wanted}


def assign_institution(db: Session, admin: User, institution: str) -> None:
    row = db.get(AdminInstitution, admin.id)
    if row:
        row.institution = institution.strip()
    else:
        db.add(AdminInstitution(user_id=admin.id, institution=institution.strip()))


def deadlines_for_student(db: Session, user: Optional[User]) -> dict[int, dict]:
    """Institute deadlines that apply to this user, keyed by scholarship id."""
    if not user:
        return {}
    profile = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    key = normalize_institution(profile.institution if profile else None)
    if not key:
        return {}
    return {
        row.scholarship_id: {"date": row.deadline, "note": row.note, "institution": row.institution}
        for row in db.query(InstituteDeadline).filter(InstituteDeadline.institution_key == key)
    }

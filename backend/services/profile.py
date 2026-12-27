from __future__ import annotations

from backend.models import StudentProfile

# Fields counted toward profile completion (optional sensitive fields like disability/bank are NOT forced)
COMPLETION_FIELDS: list[tuple[str, str]] = [
    ("full_name", "Full name"),
    ("date_of_birth", "Date of birth"),
    ("phone", "Phone number"),
    ("state", "State"),
    ("district", "District"),
    ("education_level", "Education level"),
    ("course", "Course / stream"),
    ("institution", "Institution name"),
    ("academic_year", "Academic year"),
    ("marks_percentage", "Previous marks (%)"),
    ("family_income_annual", "Annual family income"),
    ("category", "Category / eligibility group"),
]


EDUCATION_FIELDS = ("level", "institution", "board", "course", "passing_year", "marks_percentage", "cgpa")


def _is_filled(value) -> bool:
    if value is None:
        return False
    if isinstance(value, str):
        return bool(value.strip())
    return True


def calculate_profile_completion(profile: StudentProfile | None) -> tuple[int, list[str]]:
    if not profile:
        return 0, [label for _, label in COMPLETION_FIELDS]

    missing: list[str] = []
    filled = 0
    for field, label in COMPLETION_FIELDS:
        val = getattr(profile, field, None)
        # Accept cgpa as alternative to marks_percentage
        if field == "marks_percentage" and not _is_filled(val) and _is_filled(profile.cgpa):
            filled += 1
            continue
        if _is_filled(val):
            filled += 1
        else:
            missing.append(label)

    percent = round((filled / len(COMPLETION_FIELDS)) * 100)
    return percent, missing


def serialize_profile(profile: StudentProfile | None, include_sensitive: bool = True) -> dict:
    if not profile:
        return {
            "exists": False,
            "completion_percent": 0,
            "missing_fields": [label for _, label in COMPLETION_FIELDS],
            "draft_step": 1,
            "is_submitted": False,
        }
    pct, missing = calculate_profile_completion(profile)
    data = {
        "exists": True,
        "id": profile.id,
        "user_id": profile.user_id,
        "full_name": profile.full_name,
        "date_of_birth": profile.date_of_birth,
        "gender": profile.gender,
        "contact_email": profile.contact_email,
        "phone": profile.phone,
        "state": profile.state,
        "district": profile.district,
        "education_level": profile.education_level,
        "course": profile.course,
        "institution": profile.institution,
        "academic_year": profile.academic_year,
        "previous_exam": profile.previous_exam,
        "marks_percentage": profile.marks_percentage,
        "cgpa": profile.cgpa,
        "family_income_range": profile.family_income_range,
        "family_income_annual": profile.family_income_annual,
        "category": profile.category,
        "domicile_state": profile.domicile_state,
        "minority_status": profile.minority_status,
        "first_generation_learner": profile.first_generation_learner,
        "draft_step": profile.draft_step,
        "is_submitted": profile.is_submitted,
        "completion_percent": pct,
        "missing_fields": missing,
        "updated_at": profile.updated_at.isoformat() if profile.updated_at else None,
        "education_history": [
            {k: getattr(e, k) for k in EDUCATION_FIELDS} for e in profile.education_history
        ],
    }
    if include_sensitive:
        data.update(
            {
                "address": profile.address,
                "disability_status": profile.disability_status,
                "disability_percentage": profile.disability_percentage,
                "bank_account_holder": profile.bank_account_holder,
                "bank_name": profile.bank_name,
                "bank_account_last4": profile.bank_account_last4,
                "bank_ifsc": profile.bank_ifsc,
                "extra_notes": profile.extra_notes,
            }
        )
    return data


def profile_to_rule_dict(profile: StudentProfile | None) -> dict:
    if not profile:
        return {}
    marks_equiv = profile.marks_percentage
    if marks_equiv is None and profile.cgpa is not None:
        # Transparent rough conversion only for rule comparison when % absent
        marks_equiv = round(profile.cgpa * 9.5, 2)
    return {
        "full_name": profile.full_name,
        "date_of_birth": profile.date_of_birth,
        "gender": profile.gender,
        "state": profile.state,
        "domicile_state": profile.domicile_state or profile.state,
        "education_level": profile.education_level,
        "course": profile.course,
        "institution": profile.institution,
        "academic_year": profile.academic_year,
        "marks_percentage": marks_equiv,
        "cgpa": profile.cgpa,
        "family_income_annual": profile.family_income_annual,
        "category": profile.category,
        "minority_status": profile.minority_status,
        "disability_status": profile.disability_status,
        "disability_percentage": profile.disability_percentage,
        "first_generation_learner": profile.first_generation_learner,
    }

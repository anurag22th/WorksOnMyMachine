from __future__ import annotations

import json
from typing import Any

from backend.models import Scholarship, StudentProfile
from backend.services.profile import profile_to_rule_dict


FIELD_LABELS = {
    "marks_percentage": "Marks / Percentage",
    "cgpa": "CGPA",
    "family_income_annual": "Annual Family Income",
    "education_level": "Education Level",
    "state": "State",
    "domicile_state": "Domicile State",
    "category": "Category",
    "gender": "Gender",
    "course": "Course / Stream",
    "disability_status": "Disability Status",
    "disability_percentage": "Disability Percentage",
    "minority_status": "Minority Status",
    "first_generation_learner": "First-Generation Learner",
    "institution": "Institution",
}


def _normalize_str(val: Any) -> str:
    return str(val).strip().lower()


def _format_value(field_name: str, value: Any) -> str:
    if value is None or value == "":
        return "Not provided"
    if field_name == "family_income_annual" and isinstance(value, (int, float)):
        return f"₹{int(value):,}"
    if field_name in ("marks_percentage", "disability_percentage") and isinstance(value, (int, float)):
        return f"{value}%"
    if isinstance(value, bool):
        return "Yes" if value else "No"
    if isinstance(value, list):
        return ", ".join(str(x) for x in value)
    return str(value)


def _evaluate_rule(operator: str, actual: Any, expected: Any) -> bool:
    if operator == "exists":
        return actual is not None and str(actual).strip() != ""

    if operator == "lte":
        return float(actual) <= float(expected)

    if operator == "gte":
        return float(actual) >= float(expected)

    if operator == "eq":
        if isinstance(expected, bool):
            if isinstance(actual, bool):
                return actual == expected
            return _normalize_str(actual) in ("true", "yes", "1") if expected else _normalize_str(actual) in ("false", "no", "0")
        return _normalize_str(actual) == _normalize_str(expected)

    if operator == "not_eq":
        return _normalize_str(actual) != _normalize_str(expected)

    if operator == "in":
        items = expected if isinstance(expected, list) else [expected]
        norm_items = [_normalize_str(x) for x in items]
        if "all india" in norm_items or "any" in norm_items:
            return True
        return _normalize_str(actual) in norm_items

    if operator == "contains":
        hay = _normalize_str(actual)
        if isinstance(expected, list):
            return any(_normalize_str(k) in hay for k in expected)
        return _normalize_str(expected) in hay

    return False


def evaluate_eligibility(
    scholarship: Scholarship,
    profile: StudentProfile | None = None,
    profile_override: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """
    Deterministic rule-based eligibility engine.
    Outcomes:
      - 'Eligible'
      - 'Possibly Eligible'
      - 'Not Eligible'
      - 'Insufficient Information'
    Never treats unknown/missing values as Not Eligible.
    """
    student_data = profile_to_rule_dict(profile)
    if profile_override:
        for k, v in profile_override.items():
            if v is not None and v != "":
                student_data[k] = v

    rules = list(scholarship.eligibility_rules or [])
    if not rules:
        return {
            "scholarship_id": scholarship.id,
            "scholarship_name": scholarship.name,
            "status": "Possibly Eligible",
            "match_score": 50,
            "summary": "No structured eligibility rules have been configured yet for this scholarship. Review the official guidelines before applying.",
            "matched": [],
            "not_matched": [],
            "missing": [],
            "verification_required": [
                {
                    "label": "Official scheme guidelines",
                    "description": "Verify current eligibility rules directly on the official portal.",
                }
            ],
            "next_steps": [
                "Open the official portal link and confirm the latest eligibility rules.",
                "Complete your student profile so future rule checks work automatically.",
            ],
            "decision_engine": "rule_based_v1",
        }

    matched: list[dict[str, Any]] = []
    not_matched: list[dict[str, Any]] = []
    missing: list[dict[str, Any]] = []
    verification_required: list[dict[str, Any]] = []

    mandatory_total = 0
    mandatory_passed = 0
    mandatory_failed = 0
    mandatory_missing = 0

    for rule in rules:
        try:
            expected = json.loads(rule.value_json)
        except json.JSONDecodeError:
            expected = rule.value_json

        actual = student_data.get(rule.field_name)
        is_missing = actual is None or (isinstance(actual, str) and not actual.strip())
        # Special case: 'in' with 'all india'/'any' does not require state if universal
        expected_list = [_normalize_str(x) for x in expected] if isinstance(expected, list) else []
        universal_rule = rule.operator == "in" and ("all india" in expected_list or "any" in expected_list)

        entry = {
            "rule_id": rule.id,
            "field_name": rule.field_name,
            "field_label": FIELD_LABELS.get(rule.field_name, rule.field_name.replace("_", " ").title()),
            "operator": rule.operator,
            "expected": _format_value(rule.field_name, expected),
            "actual": _format_value(rule.field_name, actual),
            "label": rule.label,
            "description": rule.description,
            "is_mandatory": bool(rule.is_mandatory),
            "verification_required": bool(rule.verification_required),
        }

        if rule.is_mandatory:
            mandatory_total += 1

        if is_missing and not universal_rule:
            missing.append(entry)
            if rule.is_mandatory:
                mandatory_missing += 1
            continue

        try:
            passed = True if universal_rule else _evaluate_rule(rule.operator, actual, expected)
        except (TypeError, ValueError):
            missing.append({**entry, "description": "Value format could not be compared. Please update this field in your profile."})
            if rule.is_mandatory:
                mandatory_missing += 1
            continue

        if passed:
            matched.append(entry)
            if rule.is_mandatory:
                mandatory_passed += 1
            if rule.verification_required:
                verification_required.append(
                    {
                        "label": rule.label,
                        "description": f"Your profile indicates '{entry['actual']}'. Keep supporting documents ready for official verification.",
                    }
                )
        else:
            not_matched.append(entry)
            if rule.is_mandatory:
                mandatory_failed += 1

    total_rules = len(rules)
    match_score = round((len(matched) / total_rules) * 100) if total_rules else 0

    if mandatory_failed > 0:
        status = "Not Eligible"
        summary = (
            f"Based on your saved profile, {mandatory_failed} mandatory criterion "
            f"{'does' if mandatory_failed == 1 else 'do'} not match the configured rules."
        )
    elif mandatory_total > 0 and mandatory_missing == mandatory_total:
        status = "Insufficient Information"
        summary = "Your profile does not yet contain the information needed to check this scholarship's mandatory rules."
    elif mandatory_missing > 0 or len(missing) > 0:
        status = "Insufficient Information" if mandatory_passed == 0 else "Possibly Eligible"
        summary = (
            f"{len(matched)} rule(s) matched, and {len(missing)} rule(s) could not be evaluated because profile details are missing. "
            "Missing details are NOT treated as disqualification."
        )
    elif len(verification_required) > 0:
        status = "Possibly Eligible"
        summary = (
            f"All {mandatory_passed} mandatory rule(s) matched your saved profile. "
            f"Please keep documents ready to verify {len(verification_required)} criterion(a) on the official portal."
        )
    else:
        status = "Eligible"
        summary = (
            f"All {mandatory_passed} mandatory eligibility rule(s) matched your saved profile. "
            "Always confirm the latest scheme notification on the official portal before submitting."
        )

    next_steps: list[str] = []
    if missing:
        missing_labels = ", ".join(dict.fromkeys(m["field_label"] for m in missing))
        next_steps.append(f"Update missing profile fields: {missing_labels}.")
    if not_matched:
        next_steps.append("Review the unmatched criteria carefully — confirm your profile values are accurate or explore other matching scholarships.")
    if status in ("Eligible", "Possibly Eligible"):
        next_steps.append("Open the Application Readiness workspace to review required documents and scholarship-specific fields.")
        next_steps.append("Verify final eligibility and deadlines directly on the official portal URL.")
    if verification_required:
        next_steps.append("Ensure supporting certificates (e.g. income, domicile, category, marksheet) are uploaded and unexpired in your Document Vault.")

    return {
        "scholarship_id": scholarship.id,
        "scholarship_name": scholarship.name,
        "status": status,
        "match_score": match_score,
        "summary": summary,
        "matched": matched,
        "not_matched": not_matched,
        "missing": missing,
        "verification_required": verification_required,
        "next_steps": next_steps,
        "decision_engine": "rule_based_v1",
        "disclaimer": "Rule-based assessment compares your saved profile against structured criteria configured in ScholarOne. Final eligibility is always decided by the official scholarship provider.",
    }

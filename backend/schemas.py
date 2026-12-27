from __future__ import annotations

import base64
import re
from datetime import date
from typing import Any, Optional
from pydantic import BaseModel, Field, field_validator, model_validator


APPLICATION_STATUSES = [
    "Draft",
    "Preparing",
    "Ready to Apply",
    "Redirected to Official Portal",
    "Submitted — Student Reported",
    "Submitted — Officially Confirmed",
    "Under Review",
    "Approved",
    "Rejected",
    "Additional Information Required",
]

STUDENT_REPORTABLE_STATUSES = [
    "Draft",
    "Preparing",
    "Ready to Apply",
    "Redirected to Official Portal",
    "Submitted — Student Reported",
    "Under Review",
    "Approved",
    "Rejected",
    "Additional Information Required",
]


EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+'-]+@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$")


def _check_email(value: str) -> str:
    val = value.strip().lower()
    if not EMAIL_RE.fullmatch(val):
        raise ValueError("Please provide a valid email address.")
    return val


PHONE_RE = re.compile(r"^(?:\+91|0)?[6-9][0-9]{9}$")


def _check_phone(value: Optional[str]) -> Optional[str]:
    if not value or not value.strip():
        return None
    val = value.strip()
    if not PHONE_RE.fullmatch(re.sub(r"[\s-]", "", val)):
        raise ValueError("Please provide a valid 10-digit Indian mobile number.")
    return val


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=200)
    email: str = Field(..., min_length=5, max_length=255)
    phone: Optional[str] = Field(default=None, max_length=30)
    password: str = Field(..., min_length=8, max_length=128)
    role: Optional[str] = Field(default="student")  # Public registration always creates student accounts

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        return _check_email(v)

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: Optional[str]) -> Optional[str]:
        return _check_phone(v)


class LoginRequest(BaseModel):
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        return v.strip().lower()


class ForgotPasswordRequest(BaseModel):
    email: str

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        return v.strip().lower()


class ResetPasswordRequest(BaseModel):
    email: str
    otp: str = Field(..., min_length=6, max_length=6)
    new_password: str = Field(..., min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        return v.strip().lower()


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str = Field(..., min_length=8, max_length=128)


class UserSettingsUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    phone: Optional[str] = Field(default=None, max_length=30)
    email_notifications_enabled: Optional[bool] = None
    deadline_reminders_enabled: Optional[bool] = None

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: Optional[str]) -> Optional[str]:
        return _check_phone(v)


EDUCATION_LEVELS = "^(Class 10|Class 12|Diploma|Undergraduate|Postgraduate|PhD|Other)$"


class EducationEntryIn(BaseModel):
    level: str = Field(..., pattern=EDUCATION_LEVELS)
    institution: Optional[str] = Field(default=None, max_length=255)
    board: Optional[str] = Field(default=None, max_length=160)
    course: Optional[str] = Field(default=None, max_length=160)
    passing_year: Optional[int] = Field(default=None, ge=1950, le=2100)
    marks_percentage: Optional[float] = Field(default=None, ge=0, le=100)
    cgpa: Optional[float] = Field(default=None, ge=0, le=10)


class StudentProfileUpdate(BaseModel):
    education_history: Optional[list[EducationEntryIn]] = Field(default=None, max_length=10)
    full_name: Optional[str] = Field(default=None, max_length=200)
    date_of_birth: Optional[str] = Field(default=None, max_length=20)
    gender: Optional[str] = Field(default=None, max_length=40)
    contact_email: Optional[str] = Field(default=None, max_length=255)
    phone: Optional[str] = Field(default=None, max_length=30)
    state: Optional[str] = Field(default=None, max_length=100)
    district: Optional[str] = Field(default=None, max_length=100)
    address: Optional[str] = None

    education_level: Optional[str] = Field(default=None, max_length=80)
    course: Optional[str] = Field(default=None, max_length=160)
    institution: Optional[str] = Field(default=None, max_length=255)
    academic_year: Optional[str] = Field(default=None, max_length=40)
    previous_exam: Optional[str] = Field(default=None, max_length=160)
    marks_percentage: Optional[float] = Field(default=None, ge=0, le=100)
    cgpa: Optional[float] = Field(default=None, ge=0, le=10)

    family_income_annual: Optional[int] = Field(default=None, ge=0)
    family_income_range: Optional[str] = Field(default=None, max_length=80)
    category: Optional[str] = Field(default=None, max_length=60)
    domicile_state: Optional[str] = Field(default=None, max_length=100)
    minority_status: Optional[str] = Field(default=None, max_length=60)
    first_generation_learner: Optional[bool] = None

    disability_status: Optional[bool] = None
    disability_percentage: Optional[float] = Field(default=None, ge=0, le=100)
    bank_account_holder: Optional[str] = Field(default=None, max_length=200)
    bank_name: Optional[str] = Field(default=None, max_length=160)
    bank_account_last4: Optional[str] = Field(default=None, max_length=10)
    bank_ifsc: Optional[str] = Field(default=None, max_length=20)
    extra_notes: Optional[str] = None

    draft_step: Optional[int] = Field(default=None, ge=1, le=5)
    is_submitted: Optional[bool] = None

    @field_validator("contact_email")
    @classmethod
    def validate_contact_email(cls, v: Optional[str]) -> Optional[str]:
        return _check_email(v) if v and v.strip() else None

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: Optional[str]) -> Optional[str]:
        return _check_phone(v)


class EligibilityRuleIn(BaseModel):
    field_name: str = Field(..., min_length=1, max_length=80)
    operator: str = Field(..., pattern="^(lte|gte|eq|not_eq|in|exists|contains)$")
    value: Any
    label: str = Field(..., min_length=2, max_length=200)
    description: Optional[str] = None
    is_mandatory: bool = True
    verification_required: bool = False
    sort_order: int = 0


class RequiredDocumentIn(BaseModel):
    document_type: str = Field(..., min_length=1, max_length=80)
    label: str = Field(..., min_length=2, max_length=200)
    description: Optional[str] = None
    is_mandatory: bool = True
    max_size_mb: int = Field(default=5, ge=1, le=20)
    accepted_formats: str = Field(default="PDF, JPG, PNG", max_length=120)


class ScholarshipIn(BaseModel):
    name: str = Field(..., min_length=3, max_length=255)
    provider: str = Field(..., min_length=2, max_length=255)
    category: str = Field(..., min_length=2, max_length=100)
    state: str = Field(default="All India", max_length=100)
    education_level: str = Field(..., min_length=2, max_length=100)
    description: str = Field(..., min_length=10)
    benefits: Optional[str] = None
    award_amount_display: str = Field(..., min_length=2, max_length=160)
    award_amount_numeric: Optional[int] = Field(default=None, ge=0)
    application_start_date: Optional[str] = None
    application_end_date: Optional[str] = None
    official_url: str = Field(..., min_length=8, max_length=500)
    official_tracking_url: Optional[str] = None
    source_name: str = Field(default="Official Portal", max_length=200)
    application_instructions: Optional[str] = None
    specific_fields_schema: Optional[list[dict[str, Any]]] = None
    status: str = Field(default="published", pattern="^(draft|published|archived)$")
    verification_status: str = Field(default="needs_review", pattern="^(verified|needs_review|unverified)$")
    last_verified_at: Optional[str] = None
    eligibility_rules: list[EligibilityRuleIn] = []
    required_documents: list[RequiredDocumentIn] = []

    @field_validator("official_url")
    @classmethod
    def check_url(cls, v: str) -> str:
        val = v.strip()
        if not (val.startswith("https://") or val.startswith("http://")):
            raise ValueError("Official URL must start with https:// or http://")
        return val


class EligibilityCheckRequest(BaseModel):
    scholarship_id: int
    profile_override: Optional[dict[str, Any]] = None


class ApplicationCreateRequest(BaseModel):
    scholarship_id: int
    specific_fields: Optional[dict[str, Any]] = None
    checklist: Optional[dict[str, bool]] = None
    student_notes: Optional[str] = None


class ApplicationUpdateRequest(BaseModel):
    specific_fields: Optional[dict[str, Any]] = None
    checklist: Optional[dict[str, bool]] = None
    student_notes: Optional[str] = None
    reference_number: Optional[str] = Field(default=None, max_length=120)
    evidence_document_id: Optional[int] = None
    status: Optional[str] = None


class ReminderIn(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    description: Optional[str] = None
    event_date: str = Field(..., min_length=10, max_length=20)
    event_type: str = Field(default="reminder", pattern="^(reminder|milestone)$")
    scholarship_id: Optional[int] = None
    preference: str = Field(default="in_app", pattern="^(in_app|email_and_in_app)$")
    is_completed: Optional[bool] = None


class NotificationCreateIn(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    message: str = Field(..., min_length=5)
    kind: str = Field(default="platform", pattern="^(deadline|document|profile|application|recommendation|platform)$")
    user_id: Optional[int] = None
    action_url: Optional[str] = Field(default=None, max_length=255)
    is_published: bool = True


class InstituteDeadlineIn(BaseModel):
    deadline: date
    note: Optional[str] = Field(default=None, max_length=500)


class ApplicationReviewIn(BaseModel):
    decision: str = Field(..., pattern="^(approved|changes_requested|rejected)$")
    comment: Optional[str] = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def require_reason(self):
        if self.decision != "approved" and not (self.comment or "").strip():
            raise ValueError("Please add a comment explaining your decision.")
        return self


ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024
ATTACHMENT_SIGNATURES = {
    "application/pdf": b"%PDF",
    "image/png": b"\x89PNG",
    "image/jpeg": b"\xff\xd8\xff",
    "image/webp": b"RIFF",
    "text/plain": b"",
}


class AssistantAttachmentIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    mime_type: str
    data: str = Field(..., max_length=7_000_000)  # base64

    @model_validator(mode="after")
    def check_content(self):
        signature = ATTACHMENT_SIGNATURES.get(self.mime_type)
        if signature is None:
            raise ValueError("Attach a PDF, JPG, PNG, WEBP or text file.")
        try:
            raw = base64.b64decode(self.data, validate=True)
        except ValueError:
            raise ValueError("The attached file could not be read.")
        if not raw or len(raw) > ATTACHMENT_MAX_BYTES:
            raise ValueError("Each attached file must be between 1 byte and 5 MB.")
        if not raw.startswith(signature):
            raise ValueError("The attached file does not match its type.")
        return self


class AssistantQueryIn(BaseModel):
    question: str = Field(..., min_length=2, max_length=1200)
    scholarship_id: Optional[int] = None
    attachments: list[AssistantAttachmentIn] = Field(default_factory=list, max_length=3)


class ApiKeyCreateIn(BaseModel):
    name: str = Field(..., min_length=2, max_length=140)
    scopes: list[str] = ["scholarships:read", "eligibility:check"]


class AdminUserUpdateIn(BaseModel):
    is_active: Optional[bool] = None
    role: Optional[str] = Field(default=None, pattern="^(student|admin|developer)$")

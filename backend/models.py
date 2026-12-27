from __future__ import annotations

from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from backend.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class SchemaMigration(Base):
    __tablename__ = "schema_migrations"

    version = Column(String(120), primary_key=True)
    description = Column(Text, nullable=False)
    applied_at = Column(String(64), nullable=False)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    full_name = Column(String(200), nullable=False)
    phone = Column(String(30), nullable=True)
    role = Column(String(32), nullable=False, default="student", index=True)  # student | admin | developer
    is_active = Column(Boolean, nullable=False, default=True)
    email_notifications_enabled = Column(Boolean, nullable=False, default=True)
    deadline_reminders_enabled = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    profile = relationship("StudentProfile", back_populates="user", uselist=False, cascade="all, delete-orphan")
    sessions = relationship("UserSession", back_populates="user", cascade="all, delete-orphan")
    documents = relationship("StudentDocument", back_populates="user", cascade="all, delete-orphan")
    saved_scholarships = relationship("SavedScholarship", back_populates="user", cascade="all, delete-orphan")
    applications = relationship("Application", back_populates="user", cascade="all, delete-orphan")
    reminders = relationship("CalendarReminder", back_populates="user", cascade="all, delete-orphan")
    api_keys = relationship("ApiKey", back_populates="user", cascade="all, delete-orphan")


class UserSession(Base):
    __tablename__ = "sessions"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(128), unique=True, nullable=False, index=True)
    user_agent = Column(String(255), nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", back_populates="sessions")


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    otp_hash = Column(String(128), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    used_at = Column(DateTime(timezone=True), nullable=True)
    attempts = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class StudentProfile(Base):
    __tablename__ = "student_profiles"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)

    # Personal Information
    full_name = Column(String(200), nullable=True)
    date_of_birth = Column(String(20), nullable=True)
    gender = Column(String(40), nullable=True)
    contact_email = Column(String(255), nullable=True)
    phone = Column(String(30), nullable=True)
    state = Column(String(100), nullable=True, index=True)
    district = Column(String(100), nullable=True)
    address = Column(Text, nullable=True)

    # Academic Information
    education_level = Column(String(80), nullable=True, index=True)
    course = Column(String(160), nullable=True)
    institution = Column(String(255), nullable=True)
    academic_year = Column(String(40), nullable=True)
    previous_exam = Column(String(160), nullable=True)
    marks_percentage = Column(Float, nullable=True)
    cgpa = Column(Float, nullable=True)

    # Financial & Eligibility Information
    family_income_annual = Column(Integer, nullable=True)
    family_income_range = Column(String(80), nullable=True)
    category = Column(String(60), nullable=True, index=True)
    domicile_state = Column(String(100), nullable=True)
    minority_status = Column(String(60), nullable=True)
    first_generation_learner = Column(Boolean, nullable=True)

    # Additional / Optional Information (stored securely, exposed only to owner & authorized checks)
    disability_status = Column(Boolean, nullable=True)
    disability_percentage = Column(Float, nullable=True)
    bank_account_holder = Column(String(200), nullable=True)
    bank_name = Column(String(160), nullable=True)
    bank_account_last4 = Column(String(10), nullable=True)
    bank_ifsc = Column(String(20), nullable=True)
    extra_notes = Column(Text, nullable=True)

    # Progress metadata
    draft_step = Column(Integer, nullable=False, default=1)
    is_submitted = Column(Boolean, nullable=False, default=False)
    completion_percent = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="profile")

    education_history = relationship(
        "EducationRecord",
        cascade="all, delete-orphan",
        order_by="EducationRecord.id",
    )


class Scholarship(Base):
    __tablename__ = "scholarships"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String(180), unique=True, nullable=False, index=True)
    name = Column(String(255), nullable=False, index=True)
    provider = Column(String(255), nullable=False)
    category = Column(String(100), nullable=False, index=True)
    state = Column(String(100), nullable=False, default="All India", index=True)
    education_level = Column(String(100), nullable=False, index=True)
    description = Column(Text, nullable=False)
    benefits = Column(Text, nullable=True)
    award_amount_display = Column(String(160), nullable=False)
    award_amount_numeric = Column(Integer, nullable=True)
    application_start_date = Column(String(20), nullable=True)
    application_end_date = Column(String(20), nullable=True, index=True)
    official_url = Column(String(500), nullable=False)
    official_tracking_url = Column(String(500), nullable=True)
    source_name = Column(String(200), nullable=False, default="Official Portal")
    application_instructions = Column(Text, nullable=True)
    specific_fields_schema = Column(Text, nullable=True)  # JSON list of scholarship-specific form fields
    status = Column(String(32), nullable=False, default="published", index=True)  # draft | published | archived
    verification_status = Column(String(32), nullable=False, default="needs_review")  # verified | needs_review | unverified
    last_verified_at = Column(String(32), nullable=True)
    created_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    eligibility_rules = relationship(
        "EligibilityRule",
        back_populates="scholarship",
        cascade="all, delete-orphan",
        order_by="EligibilityRule.sort_order",
    )
    required_documents = relationship(
        "ScholarshipRequiredDocument",
        back_populates="scholarship",
        cascade="all, delete-orphan",
    )


class EligibilityRule(Base):
    __tablename__ = "eligibility_rules"

    id = Column(Integer, primary_key=True)
    scholarship_id = Column(Integer, ForeignKey("scholarships.id", ondelete="CASCADE"), nullable=False, index=True)
    field_name = Column(String(80), nullable=False)
    operator = Column(String(32), nullable=False)  # lte | gte | eq | not_eq | in | exists | contains
    value_json = Column(Text, nullable=False)
    label = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    is_mandatory = Column(Boolean, nullable=False, default=True)
    verification_required = Column(Boolean, nullable=False, default=False)
    sort_order = Column(Integer, nullable=False, default=0)

    scholarship = relationship("Scholarship", back_populates="eligibility_rules")


class ScholarshipRequiredDocument(Base):
    __tablename__ = "scholarship_required_documents"

    id = Column(Integer, primary_key=True)
    scholarship_id = Column(Integer, ForeignKey("scholarships.id", ondelete="CASCADE"), nullable=False, index=True)
    document_type = Column(String(80), nullable=False)
    label = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    is_mandatory = Column(Boolean, nullable=False, default=True)
    max_size_mb = Column(Integer, nullable=False, default=5)
    accepted_formats = Column(String(120), nullable=False, default="PDF, JPG, PNG")

    scholarship = relationship("Scholarship", back_populates="required_documents")


class SavedScholarship(Base):
    __tablename__ = "saved_scholarships"
    __table_args__ = (UniqueConstraint("user_id", "scholarship_id", name="uq_user_saved_scholarship"),)

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    scholarship_id = Column(Integer, ForeignKey("scholarships.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", back_populates="saved_scholarships")
    scholarship = relationship("Scholarship")


class StudentDocument(Base):
    __tablename__ = "student_documents"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    category = Column(String(80), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    original_filename = Column(String(255), nullable=False)
    stored_filename = Column(String(255), unique=True, nullable=False)
    mime_type = Column(String(120), nullable=False)
    size_bytes = Column(Integer, nullable=False)
    expiry_date = Column(String(20), nullable=True)
    status = Column(String(32), nullable=False, default="available")  # available | expiring_soon | expired | needs_review
    notes = Column(Text, nullable=True)
    version = Column(Integer, nullable=False, default=1)
    uploaded_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="documents")


class Application(Base):
    __tablename__ = "applications"
    __table_args__ = (UniqueConstraint("user_id", "scholarship_id", name="uq_user_scholarship_application"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    scholarship_id = Column(Integer, ForeignKey("scholarships.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(String(64), nullable=False, default="Draft", index=True)
    specific_fields_json = Column(Text, nullable=False, default="{}")
    checklist_json = Column(Text, nullable=False, default="{}")
    reference_number = Column(String(120), nullable=True)
    student_notes = Column(Text, nullable=True)
    evidence_document_id = Column(Integer, ForeignKey("student_documents.id", ondelete="SET NULL"), nullable=True)
    last_status_source = Column(String(40), nullable=False, default="student_reported")
    portal_redirected_at = Column(DateTime(timezone=True), nullable=True)
    submitted_at = Column(DateTime(timezone=True), nullable=True)
    official_verified_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="applications")
    scholarship = relationship("Scholarship")
    evidence_document = relationship("StudentDocument")
    history = relationship(
        "ApplicationHistory",
        back_populates="application",
        cascade="all, delete-orphan",
        order_by="ApplicationHistory.created_at.desc()",
    )
    reviews = relationship(
        "ApplicationReview",
        cascade="all, delete-orphan",
        order_by="ApplicationReview.id.desc()",
    )


class EducationRecord(Base):
    """An earlier qualification, such as Class 10 or 12. Current study stays on the profile."""

    __tablename__ = "education_records"

    id = Column(Integer, primary_key=True)
    profile_id = Column(Integer, ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    level = Column(String(80), nullable=False)
    institution = Column(String(255), nullable=True)
    board = Column(String(160), nullable=True)
    course = Column(String(160), nullable=True)
    passing_year = Column(Integer, nullable=True)
    marks_percentage = Column(Float, nullable=True)
    cgpa = Column(Float, nullable=True)


class InstituteDeadline(Base):
    """An institute's own, earlier cut-off for a scholarship."""

    __tablename__ = "institute_deadlines"
    __table_args__ = (UniqueConstraint("scholarship_id", "institution_key", name="uq_institute_deadline"),)

    id = Column(Integer, primary_key=True)
    scholarship_id = Column(Integer, ForeignKey("scholarships.id", ondelete="CASCADE"), nullable=False, index=True)
    institution_key = Column(String(255), nullable=False, index=True)  # normalised for matching
    institution = Column(String(255), nullable=False)
    deadline = Column(String(10), nullable=False)  # YYYY-MM-DD
    note = Column(Text, nullable=True)
    created_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)


class AdminInstitution(Base):
    """The institute an admin reviews applications for."""

    __tablename__ = "admin_institutions"

    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    institution = Column(String(255), nullable=False)


class ApplicationReview(Base):
    """An institute's decision on a student's application. Separate from the portal status."""

    __tablename__ = "application_reviews"

    id = Column(Integer, primary_key=True)
    application_id = Column(Integer, ForeignKey("applications.id", ondelete="CASCADE"), nullable=False, index=True)
    reviewer_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    institution = Column(String(255), nullable=False)
    decision = Column(String(32), nullable=False)  # approved | changes_requested | rejected
    comment = Column(Text, nullable=True)
    application_version = Column(DateTime(timezone=True), nullable=True)  # application.updated_at when reviewed
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    reviewer = relationship("User")


class ApplicationHistory(Base):
    __tablename__ = "application_history"

    id = Column(Integer, primary_key=True)
    application_id = Column(Integer, ForeignKey("applications.id", ondelete="CASCADE"), nullable=False, index=True)
    actor_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    from_status = Column(String(64), nullable=True)
    to_status = Column(String(64), nullable=False)
    source = Column(String(40), nullable=False, default="student_reported")
    note = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    application = relationship("Application", back_populates="history")


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    title = Column(String(200), nullable=False)
    message = Column(Text, nullable=False)
    kind = Column(String(40), nullable=False, default="platform")  # deadline | document | profile | application | recommendation | platform
    related_type = Column(String(40), nullable=True)
    related_id = Column(Integer, nullable=True)
    action_url = Column(String(255), nullable=True)
    is_published = Column(Boolean, nullable=False, default=True)
    created_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)


class NotificationState(Base):
    __tablename__ = "notification_states"
    __table_args__ = (UniqueConstraint("notification_id", "user_id", name="uq_notification_user_state"),)

    id = Column(Integer, primary_key=True)
    notification_id = Column(Integer, ForeignKey("notifications.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    is_read = Column(Boolean, nullable=False, default=False)
    is_deleted = Column(Boolean, nullable=False, default=False)
    read_at = Column(DateTime(timezone=True), nullable=True)


class CalendarReminder(Base):
    __tablename__ = "calendar_reminders"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    event_date = Column(String(20), nullable=False, index=True)
    event_type = Column(String(32), nullable=False, default="reminder")  # reminder | milestone
    scholarship_id = Column(Integer, ForeignKey("scholarships.id", ondelete="SET NULL"), nullable=True)
    preference = Column(String(40), nullable=False, default="in_app")
    is_completed = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="reminders")


class AssistantMessage(Base):
    __tablename__ = "assistant_messages"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(20), nullable=False)  # user | assistant
    content = Column(Text, nullable=False)
    sources_json = Column(Text, nullable=False, default="[]")
    mode = Column(String(40), nullable=False, default="local_grounded")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class ApiKey(Base):
    __tablename__ = "api_keys"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(140), nullable=False)
    key_prefix = Column(String(24), nullable=False)
    key_hash = Column(String(128), unique=True, nullable=False, index=True)
    scopes_json = Column(Text, nullable=False, default='["scholarships:read","eligibility:check"]')
    is_active = Column(Boolean, nullable=False, default=True)
    last_used_at = Column(DateTime(timezone=True), nullable=True)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", back_populates="api_keys")


class IntegrationConfig(Base):
    __tablename__ = "integration_configs"

    id = Column(Integer, primary_key=True)
    key = Column(String(64), unique=True, nullable=False, index=True)
    name = Column(String(160), nullable=False)
    description = Column(Text, nullable=False)
    category = Column(String(64), nullable=False, default="government_portal")
    mode = Column(String(32), nullable=False, default="sandbox")  # live | sandbox | not_configured
    status = Column(String(40), nullable=False, default="requires_authorization")
    endpoint_base = Column(String(255), nullable=True)
    docs_note = Column(Text, nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class UserIntegrationLink(Base):
    __tablename__ = "user_integration_links"
    __table_args__ = (UniqueConstraint("user_id", "integration_key", name="uq_user_integration"),)

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    integration_key = Column(String(64), nullable=False)
    status = Column(String(40), nullable=False, default="disconnected")
    is_sandbox = Column(Boolean, nullable=False, default=True)
    external_label = Column(String(160), nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True)
    actor_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    action = Column(String(100), nullable=False, index=True)
    entity_type = Column(String(64), nullable=False)
    entity_id = Column(String(64), nullable=True)
    details_json = Column(Text, nullable=False, default="{}")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)


Index("ix_scholarships_status_end", Scholarship.status, Scholarship.application_end_date)
Index("ix_applications_user_status", Application.user_id, Application.status)

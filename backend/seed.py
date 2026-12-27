from __future__ import annotations

import json
from datetime import datetime, timezone
from sqlalchemy.orm import Session

from backend.models import (
    AdminInstitution,
    CalendarReminder,
    EligibilityRule,
    IntegrationConfig,
    Notification,
    Scholarship,
    ScholarshipRequiredDocument,
    StudentProfile,
    User,
)
from backend.security import hash_password
from backend.services.institute import assign_institution
from backend.services.profile import calculate_profile_completion


SEED_SCHOLARSHIPS = [
    {
        "slug": "central-sector-scheme-college-university",
        "name": "Central Sector Scheme of Scholarships (CSSS)",
        "provider": "Ministry of Education, Government of India",
        "category": "Merit-Based",
        "state": "All India",
        "education_level": "Undergraduate",
        "description": "National merit scholarship administered via the National Scholarship Portal (NSP) for students from families with annual income up to ₹4.5 lakh who scored above the 80th percentile in Class 12 board examinations and pursue regular degree courses.",
        "benefits": "₹12,000 per annum at graduation level (first 3 years) and ₹20,000 per annum at postgraduate level (reference scheme rates — verify on NSP).",
        "award_amount_display": "₹12,000 – ₹20,000 / year",
        "award_amount_numeric": 20000,
        "application_start_date": "2026-10-01",
        "application_end_date": "2027-01-15",
        "official_url": "https://scholarships.gov.in/",
        "official_tracking_url": "https://scholarships.gov.in/",
        "source_name": "National Scholarship Portal (NSP)",
        "application_instructions": "1. Complete One-Time Registration (OTR) on the official National Scholarship Portal. 2. Select Central Sector Scheme under Ministry of Education. 3. Enter Class 12 board roll details and institution details. 4. Upload required certificates and submit before institute verification deadline.",
        "specific_fields_schema": [
            {"key": "board_roll_number", "label": "Class 12 Board Roll Number", "type": "text", "required": True},
            {"key": "board_name", "label": "Examination Board Name", "type": "text", "required": True},
            {"key": "otr_ready", "label": "Have you completed NSP OTR registration?", "type": "select", "options": ["Yes", "No", "Not sure"], "required": True},
        ],
        "verification_status": "verified",
        "last_verified_at": "2026-12-01",
        "rules": [
            ("education_level", "in", ["Undergraduate", "Postgraduate"], "Enrolled in regular UG or PG degree program", True, True),
            ("marks_percentage", "gte", 80, "Class 12 / qualifying marks ≥ 80%", True, True),
            ("family_income_annual", "lte", 450000, "Annual family income ≤ ₹4,50,000", True, True),
            ("state", "in", ["All India"], "Open to eligible students across India", False, False),
        ],
        "docs": [
            ("marksheet", "Class 12 / Qualifying Marksheet", "Clear copy showing percentage and roll number.", True, 5),
            ("income_certificate", "Family Income Certificate", "Valid certificate issued by competent revenue authority.", True, 5),
            ("bonafide", "Bonafide Student Certificate", "Current institution verification certificate.", True, 5),
            ("identity", "Identity Proof (e.g. Aadhaar where required)", "Required for NSP OTR verification.", True, 5),
            ("bank_passbook", "Bank Account Passbook Front Page", "Account seeded for DBT transfer.", False, 5),
        ],
    },
    {
        "slug": "pm-yasasvi-post-matric-scholarship",
        "name": "PM-YASASVI Post-Matric Scholarship",
        "provider": "Ministry of Social Justice & Empowerment",
        "category": "Need & Category Support",
        "state": "All India",
        "education_level": "Undergraduate",
        "description": "Financial support scheme for eligible OBC, EBC, and DNT students pursuing post-matriculation or post-secondary education from recognized institutions across India.",
        "benefits": "Tuition fee reimbursement and academic allowance as per applicable scheme guidelines and course group.",
        "award_amount_display": "As per scheme guidelines",
        "award_amount_numeric": 15000,
        "application_start_date": "2026-10-15",
        "application_end_date": "2027-01-28",
        "official_url": "https://scholarships.gov.in/",
        "official_tracking_url": "https://scholarships.gov.in/",
        "source_name": "National Scholarship Portal (NSP)",
        "application_instructions": "1. Verify your state/NSP portal window. 2. Prepare valid category and family income certificates. 3. Submit via the official portal and track institute verification.",
        "specific_fields_schema": [
            {"key": "category_cert_number", "label": "Category Certificate Number", "type": "text", "required": True},
            {"key": "hosteller_status", "label": "Hosteller or Day Scholar", "type": "select", "options": ["Day Scholar", "Hosteller"], "required": True},
        ],
        "verification_status": "verified",
        "last_verified_at": "2026-12-01",
        "rules": [
            ("category", "in", ["OBC", "EBC", "DNT"], "Belongs to OBC, EBC, or DNT category", True, True),
            ("family_income_annual", "lte", 250000, "Annual family income ≤ ₹2,50,000", True, True),
            ("education_level", "in", ["Class 11-12", "Diploma", "Undergraduate", "Postgraduate"], "Pursuing post-matric education", True, False),
        ],
        "docs": [
            ("category_certificate", "OBC / EBC / DNT Category Certificate", "Issued by competent authority.", True, 5),
            ("income_certificate", "Income Certificate", "Latest valid annual family income certificate.", True, 5),
            ("marksheet", "Previous Examination Marksheet", "Most recent passed examination.", True, 5),
            ("domicile", "Domicile Certificate", "State residency certificate where required.", False, 5),
        ],
    },
    {
        "slug": "inspire-she-scholarship",
        "name": "INSPIRE Scholarship for Higher Education (SHE)",
        "provider": "Department of Science & Technology (DST)",
        "category": "Science & Research",
        "state": "All India",
        "education_level": "Undergraduate",
        "description": "Scholarship encouraging meritorious students to pursue Bachelor and Master level education in Natural and Basic Sciences at recognized institutions in India.",
        "benefits": "Up to ₹80,000 per annum (₹60,000 scholarship + ₹20,000 mentorship grant, subject to annual performance and DST guidelines).",
        "award_amount_display": "Up to ₹80,000 / year",
        "award_amount_numeric": 80000,
        "application_start_date": "2026-11-01",
        "application_end_date": "2027-02-10",
        "official_url": "https://www.online-inspire.gov.in/",
        "official_tracking_url": "https://www.online-inspire.gov.in/",
        "source_name": "DST INSPIRE Official Portal",
        "application_instructions": "1. Register on the official INSPIRE portal. 2. Confirm your basic science course eligibility (e.g. B.Sc, BS, Int. M.Sc). 3. Upload Class 12 marksheet, endorsement certificate from Principal/HOD, and advisory note if applicable.",
        "specific_fields_schema": [
            {"key": "science_subject_group", "label": "Primary Natural/Basic Science Subject", "type": "text", "required": True},
            {"key": "endorsement_ready", "label": "Institution Endorsement Certificate obtained?", "type": "select", "options": ["Yes", "In progress", "No"], "required": True},
        ],
        "verification_status": "verified",
        "last_verified_at": "2026-12-02",
        "rules": [
            ("education_level", "in", ["Undergraduate", "Integrated Masters"], "Enrolled in B.Sc / BS / Integrated M.Sc in Basic Sciences", True, True),
            ("marks_percentage", "gte", 85, "Top 1% / high Class 12 board score (reference threshold ≥ 85%)", True, True),
            ("course", "contains", ["science", "bsc", "b.sc", "physics", "chemistry", "math", "biology", "data", "stat", "stem"], "Natural or Basic Sciences stream", False, True),
        ],
        "docs": [
            ("marksheet", "Class 12 Board Marksheet", "Official marksheet showing subject-wise marks.", True, 5),
            ("bonafide", "Endorsement Certificate from Institution", "Signed by Principal / Dean / Registrar.", True, 5),
            ("photograph", "Passport-size Photograph", "Recent clear photograph.", True, 2),
            ("signature", "Scanned Signature", "Clear signature image.", False, 1),
        ],
    },
    {
        "slug": "aicte-pragati-girls-scholarship",
        "name": "AICTE Pragati Scholarship for Girl Students",
        "provider": "AICTE / Ministry of Education",
        "category": "Women in Technical Education",
        "state": "All India",
        "education_level": "Undergraduate",
        "description": "AICTE initiative aimed at empowering young women pursuing technical degree or diploma programs in AICTE-approved institutions.",
        "benefits": "Up to ₹50,000 per annum towards tuition, books, equipment, and learning expenses (per AICTE scheme norms).",
        "award_amount_display": "Up to ₹50,000 / year",
        "award_amount_numeric": 50000,
        "application_start_date": "2026-10-01",
        "application_end_date": "2027-02-18",
        "official_url": "https://scholarships.gov.in/",
        "official_tracking_url": "https://scholarships.gov.in/",
        "source_name": "National Scholarship Portal (NSP)",
        "application_instructions": "1. Apply through the official NSP portal under AICTE schemes. 2. Keep admission letter, fee receipt, and family income certificate ready. 3. Ensure institute AICTE approval code is available.",
        "specific_fields_schema": [
            {"key": "aicte_institution_code", "label": "AICTE Institution Code / ID", "type": "text", "required": True},
            {"key": "admission_year", "label": "Admission Year", "type": "text", "required": True},
        ],
        "verification_status": "verified",
        "last_verified_at": "2026-12-01",
        "rules": [
            ("gender", "eq", "Female", "Applicant identifies as Female", True, True),
            ("education_level", "in", ["Diploma", "Undergraduate"], "Enrolled in technical Diploma or Degree program", True, True),
            ("family_income_annual", "lte", 800000, "Annual family income ≤ ₹8,00,000", True, True),
        ],
        "docs": [
            ("marksheet", "Class 10 / 12 Marksheet", "Qualifying examination certificate.", True, 5),
            ("income_certificate", "Family Income Certificate", "Issued by competent authority.", True, 5),
            ("bonafide", "Admission / Bonafide Certificate", "From AICTE-approved institution.", True, 5),
            ("bank_passbook", "Bank Account Passbook", "For direct benefit transfer.", True, 5),
        ],
    },
    {
        "slug": "aicte-saksham-scholarship",
        "name": "AICTE Saksham Scholarship Scheme",
        "provider": "AICTE / Ministry of Education",
        "category": "Accessibility & Inclusion",
        "state": "All India",
        "education_level": "Undergraduate",
        "description": "Support scheme encouraging specially-abled students (with benchmark disability of 40% or more) pursuing technical degree or diploma courses.",
        "benefits": "Up to ₹50,000 per annum towards academic expenses as per scheme guidelines.",
        "award_amount_display": "Up to ₹50,000 / year",
        "award_amount_numeric": 50000,
        "application_start_date": "2026-10-01",
        "application_end_date": "2027-02-22",
        "official_url": "https://scholarships.gov.in/",
        "official_tracking_url": "https://scholarships.gov.in/",
        "source_name": "National Scholarship Portal (NSP)",
        "application_instructions": "1. Apply on the official NSP portal. 2. Upload valid disability certificate (≥40%) issued by medical authority. 3. Confirm AICTE institute verification.",
        "specific_fields_schema": [
            {"key": "udid_available", "label": "Do you have a valid UDID / Disability Certificate?", "type": "select", "options": ["Yes", "No", "Applied"], "required": True},
        ],
        "verification_status": "verified",
        "last_verified_at": "2026-12-01",
        "rules": [
            ("disability_status", "eq", True, "Applicant voluntarily declares benchmark disability", True, True),
            ("disability_percentage", "gte", 40, "Disability percentage ≥ 40%", True, True),
            ("family_income_annual", "lte", 800000, "Annual family income ≤ ₹8,00,000", True, True),
            ("education_level", "in", ["Diploma", "Undergraduate"], "Enrolled in technical Diploma or Degree program", True, False),
        ],
        "docs": [
            ("disability_certificate", "Disability Certificate (≥40%)", "Issued by authorized medical board.", True, 5),
            ("income_certificate", "Family Income Certificate", "Annual family income proof.", True, 5),
            ("marksheet", "Qualifying Marksheet", "Latest exam marksheet.", True, 5),
        ],
    },
    {
        "slug": "mahadbt-post-matric-scholarship",
        "name": "MahaDBT Post-Matric Scholarship (Maharashtra)",
        "provider": "Government of Maharashtra",
        "category": "State Scholarship",
        "state": "Maharashtra",
        "education_level": "Undergraduate",
        "description": "State-level post-matric financial assistance managed through the official MahaDBT portal for eligible domiciled students of Maharashtra.",
        "benefits": "Tuition fee, exam fee, and maintenance allowance depending on scheme sub-category and institution type.",
        "award_amount_display": "Tuition + allowance (scheme-wise)",
        "award_amount_numeric": 35000,
        "application_start_date": "2026-11-05",
        "application_end_date": "2027-03-10",
        "official_url": "https://mahadbt.maharashtra.gov.in/",
        "official_tracking_url": "https://mahadbt.maharashtra.gov.in/",
        "source_name": "MahaDBT Official Portal",
        "application_instructions": "1. Log in to the official MahaDBT portal directly (ScholarOne does not submit on your behalf). 2. Complete domicile, income, and academic sections. 3. Track scrutiny by your college and department on MahaDBT.",
        "specific_fields_schema": [
            {"key": "cap_id", "label": "CAP Allotment / Admission ID (if applicable)", "type": "text", "required": False},
            {"key": "domicile_district", "label": "Maharashtra Domicile District", "type": "text", "required": True},
        ],
        "verification_status": "needs_review",
        "last_verified_at": "2026-11-20",
        "rules": [
            ("domicile_state", "eq", "Maharashtra", "Maharashtra state domicile", True, True),
            ("education_level", "in", ["Class 11-12", "Diploma", "Undergraduate", "Postgraduate"], "Pursuing post-matric studies", True, False),
            ("family_income_annual", "lte", 800000, "Annual family income ≤ ₹8,00,000 (varies by sub-scheme)", True, True),
        ],
        "docs": [
            ("domicile", "Maharashtra Domicile Certificate", "Proof of state residency.", True, 5),
            ("income_certificate", "Income Certificate", "Valid Tahsildar / revenue income certificate.", True, 5),
            ("marksheet", "Previous Year Marksheet", "Latest passed exam marksheet.", True, 5),
            ("bonafide", "Admission / Fee Receipt", "Current year college admission proof.", True, 5),
        ],
    },
    {
        "slug": "post-matric-minority-scholarship",
        "name": "Post-Matric Scholarship for Minorities",
        "provider": "Ministry of Minority Affairs",
        "category": "Need & Category Support",
        "state": "All India",
        "education_level": "Class 11-12",
        "description": "Scholarship supporting meritorious students from notified minority communities pursuing Class 11, 12, technical, undergraduate, or postgraduate studies.",
        "benefits": "Admission/tuition fee support and maintenance allowance as per notified scheme rules.",
        "award_amount_display": "Up to ₹10,000 / year + allowance",
        "award_amount_numeric": 10000,
        "application_start_date": "2026-10-20",
        "application_end_date": "2027-02-05",
        "official_url": "https://scholarships.gov.in/",
        "official_tracking_url": "https://scholarships.gov.in/",
        "source_name": "National Scholarship Portal (NSP)",
        "application_instructions": "1. Verify current scheme status on NSP. 2. Prepare minority self-declaration, income proof, and previous exam marksheet. 3. Submit before deadline on scholarships.gov.in.",
        "specific_fields_schema": [
            {"key": "community_declaration", "label": "Self-declaration ready?", "type": "select", "options": ["Yes", "No"], "required": True},
        ],
        "verification_status": "needs_review",
        "last_verified_at": "2026-11-15",
        "rules": [
            ("minority_status", "not_eq", "None", "Notified minority community (if applicable)", True, True),
            ("marks_percentage", "gte", 50, "Minimum 50% marks in previous final examination", True, True),
            ("family_income_annual", "lte", 200000, "Annual family income ≤ ₹2,00,000", True, True),
        ],
        "docs": [
            ("marksheet", "Previous Final Exam Marksheet", "At least 50% marks required.", True, 5),
            ("income_certificate", "Family Income Certificate", "Valid income certificate.", True, 5),
            ("domicile", "Domicile Certificate", "Proof of state residency.", True, 5),
        ],
    },
]


def seed_database(db: Session) -> None:
    """Idempotent seed for demo users, scholarships, integrations, and starter notifications."""
    # 1. Seed Users (passwords securely hashed with bcrypt)
    demo_users = [
        ("student@scholarone.demo", "Student@123", "Aarav Sharma", "+91-9800000001", "student"),
        ("admin@scholarone.demo", "Admin@1234", "Priya Nair (Admin)", "+91-9800000002", "admin"),
    ]
    # The developer role was removed: close any account that still has it
    db.query(User).filter(User.role == "developer").update({User.is_active: False})

    created_users: dict[str, User] = {}
    for email, pw, name, phone, role in demo_users:
        existing = db.query(User).filter(User.email == email).first()
        if not existing:
            u = User(email=email, password_hash=hash_password(pw), full_name=name, phone=phone, role=role)
            db.add(u)
            db.flush()
            created_users[role] = u
        else:
            created_users[role] = existing

    # Give the demo student a partial profile so eligibility engine shows real matched + missing results immediately
    student_user = created_users["student"]
    if not db.query(StudentProfile).filter(StudentProfile.user_id == student_user.id).first():
        profile = StudentProfile(
            user_id=student_user.id,
            full_name="Aarav Sharma",
            contact_email=student_user.email,
            phone="+91-9800000001",
            state="Maharashtra",
            domicile_state="Maharashtra",
            district="Pune",
            education_level="Undergraduate",
            course="B.Sc Computer Science",
            institution="Savitribai Phule Pune University (Sample)",
            academic_year="First Year",
            marks_percentage=86.5,
            family_income_range="₹2,50,000 – ₹4,50,000",
            family_income_annual=380000,
            category="General",
            gender="Male",
            minority_status="None",
            draft_step=3,
            is_submitted=False,
        )
        pct, _ = calculate_profile_completion(profile)
        profile.completion_percent = pct
        db.add(profile)

    # The demo admin needs an institute to see any students; never overwrite an existing assignment
    if not db.get(AdminInstitution, created_users["admin"].id):
        assign_institution(db, created_users["admin"], "Savitribai Phule Pune University (Sample)")

    # 2. Seed Scholarships + Rules + Required Documents
    admin_user = created_users["admin"]
    first_sch_id = None
    for data in SEED_SCHOLARSHIPS:
        existing = db.query(Scholarship).filter(Scholarship.slug == data["slug"]).first()
        if existing:
            if first_sch_id is None:
                first_sch_id = existing.id
            continue
        sch = Scholarship(
            slug=data["slug"],
            name=data["name"],
            provider=data["provider"],
            category=data["category"],
            state=data["state"],
            education_level=data["education_level"],
            description=data["description"],
            benefits=data["benefits"],
            award_amount_display=data["award_amount_display"],
            award_amount_numeric=data["award_amount_numeric"],
            application_start_date=data["application_start_date"],
            application_end_date=data["application_end_date"],
            official_url=data["official_url"],
            official_tracking_url=data["official_tracking_url"],
            source_name=data["source_name"],
            application_instructions=data["application_instructions"],
            specific_fields_schema=json.dumps(data.get("specific_fields_schema", [])),
            status="published",
            verification_status=data["verification_status"],
            last_verified_at=data["last_verified_at"],
            created_by=admin_user.id,
        )
        db.add(sch)
        db.flush()
        if first_sch_id is None:
            first_sch_id = sch.id

        for idx, (field, op, val, label, mandatory, verif) in enumerate(data["rules"]):
            db.add(
                EligibilityRule(
                    scholarship_id=sch.id,
                    field_name=field,
                    operator=op,
                    value_json=json.dumps(val),
                    label=label,
                    is_mandatory=mandatory,
                    verification_required=verif,
                    sort_order=idx,
                )
            )

        for doc_type, label, desc, mandatory, max_mb in data["docs"]:
            db.add(
                ScholarshipRequiredDocument(
                    scholarship_id=sch.id,
                    document_type=doc_type,
                    label=label,
                    description=desc,
                    is_mandatory=mandatory,
                    max_size_mb=max_mb,
                    accepted_formats="PDF, JPG, PNG",
                )
            )

    # 3. Seed Integration Configs (honest sandbox/not-configured states)
    integrations = [
        (
            "nsp",
            "National Scholarship Portal (NSP)",
            "Modular adapter contract for NSP scheme sync and status verification. Live integration requires official government partner authorization.",
            "government_portal",
            "sandbox",
            "requires_authorization",
            "https://scholarships.gov.in/",
            "Simulated sandbox payloads only. ScholarOne never scrapes NSP or claims unverified submissions.",
        ),
        (
            "mahadbt",
            "MahaDBT (Maharashtra)",
            "Modular adapter contract for Maharashtra state scholarship workflows. Live access requires authorized agency onboarding.",
            "government_portal",
            "sandbox",
            "requires_authorization",
            "https://mahadbt.maharashtra.gov.in/",
            "Simulated sandbox responses only. Students are redirected to the official MahaDBT portal to apply.",
        ),
        (
            "google_calendar",
            "Google Calendar OAuth Sync",
            "Optional OAuth integration to sync deadlines and milestones to a student's Google Calendar.",
            "calendar",
            "not_configured",
            "credentials_required",
            "https://www.googleapis.com/calendar/v3",
            "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend .env to enable live OAuth sync. Local calendar and .ics export work without credentials.",
        ),
    ]
    for key, name, desc, cat, mode, status, ep, note in integrations:
        if not db.query(IntegrationConfig).filter(IntegrationConfig.key == key).first():
            db.add(
                IntegrationConfig(
                    key=key,
                    name=name,
                    description=desc,
                    category=cat,
                    mode=mode,
                    status=status,
                    endpoint_base=ep,
                    docs_note=note,
                )
            )

    # 4. Seed Starter Platform Notifications & Demo Reminder
    if db.query(Notification).count() == 0:
        db.add_all(
            [
                Notification(
                    user_id=None,
                    title="Welcome to ScholarOne",
                    message="Complete your reusable student profile once to run transparent, rule-based eligibility checks across scholarships.",
                    kind="profile",
                    action_url="/student/profile-setup",
                    created_by=admin_user.id,
                ),
                Notification(
                    user_id=None,
                    title="Verify scheme deadlines on official portals",
                    message="Reference cycle dates in ScholarOne help you plan ahead. Always confirm exact deadlines and criteria on the official scholarship portal before submitting.",
                    kind="deadline",
                    action_url="/student/discover",
                    created_by=admin_user.id,
                ),
            ]
        )

    if db.query(CalendarReminder).filter(CalendarReminder.user_id == student_user.id).count() == 0 and first_sch_id:
        db.add(
            CalendarReminder(
                user_id=student_user.id,
                title="Verify income certificate validity",
                description="Check expiry date before preparing Central Sector Scheme documents.",
                event_date="2027-01-08",
                event_type="milestone",
                scholarship_id=first_sch_id,
                preference="in_app",
            )
        )

    db.commit()

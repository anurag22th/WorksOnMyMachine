"""Assign the institute an admin works for. Admins cannot change this themselves.

Usage: python -m backend.assign_institute admin@example.com "College name"
"""
from __future__ import annotations

import sys

from backend.database import SessionLocal, init_db
from backend.models import User
from backend.security import log_audit
from backend.services.institute import assign_institution, normalize_institution


def main(argv: list[str]) -> int:
    if len(argv) != 2 or not normalize_institution(argv[1]):
        print(__doc__)
        return 2
    email, institution = argv[0].strip().lower(), argv[1].strip()
    init_db()
    with SessionLocal() as db:
        admin = db.query(User).filter(User.email == email, User.role == "admin").first()
        if not admin:
            print(f"No admin account found for {email}.")
            return 1
        assign_institution(db, admin, institution)
        log_audit(db, None, "admin.institution_assigned", "user", admin.id, {"institution": institution})
        db.commit()
    print(f"{email} is now assigned to '{institution}'.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

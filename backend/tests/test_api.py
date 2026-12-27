from __future__ import annotations

import base64
import json
import os
import tempfile
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from fastapi.testclient import TestClient

# Use an isolated temporary database & upload dir for tests
_tmp_dir = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = f"sqlite:///{Path(_tmp_dir.name, 'test.db').as_posix()}"
os.environ["UPLOAD_DIR"] = str(Path(_tmp_dir.name, "uploads"))
os.environ["APP_ENV"] = "development"
os.environ["SECRET_KEY"] = "test-secret-key-for-scholarone-suite"
# Never call real external services, even when .env holds credentials
for _key in ("GEMINI_API_KEY", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"):
    os.environ[_key] = ""

from backend.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def _login(client: TestClient, email: str, password: str) -> dict:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    token = r.json()["token"]
    return {"Authorization": f"Bearer {token}"}


def test_health(client: TestClient):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"
    assert r.json()["database"] == "connected"


def test_auth_register_login_logout_reset(client: TestClient):
    # Register
    r = client.post("/api/auth/register", json={
        "full_name": "Test Student",
        "email": "newstudent@example.com",
        "phone": "+91-9000000000",
        "password": "Password@123",
        "role": "admin",  # Should be ignored and forced to student!
    })
    assert r.status_code == 201, r.text
    data = r.json()
    assert data["user"]["role"] == "student"
    token = data["token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Duplicate register fails
    dup = client.post("/api/auth/register", json={
        "full_name": "Dup",
        "email": "newstudent@example.com",
        "password": "Password@123",
    })
    assert dup.status_code == 409

    # Invalid login fails
    bad = client.post("/api/auth/login", json={"email": "newstudent@example.com", "password": "wrong"})
    assert bad.status_code == 401

    # Me works
    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["user"]["email"] == "newstudent@example.com"

    # Forgot + Reset password
    fp = client.post("/api/auth/forgot-password", json={"email": "newstudent@example.com"})
    assert fp.status_code == 200
    dev_otp = fp.json().get("dev_otp")
    assert dev_otp and len(dev_otp) == 6

    rp = client.post("/api/auth/reset-password", json={
        "email": "newstudent@example.com",
        "otp": dev_otp,
        "new_password": "NewPassword@456",
    })
    assert rp.status_code == 200, rp.text

    # Old session revoked after reset
    assert client.get("/api/auth/me", headers=headers).status_code == 401

    # Login with new password
    new_headers = _login(client, "newstudent@example.com", "NewPassword@456")
    # Logout revokes session
    assert client.post("/api/auth/logout", headers=new_headers).status_code == 200
    assert client.get("/api/auth/me", headers=new_headers).status_code == 401


def test_scholarships_profile_eligibility_vault_application(client: TestClient):
    headers = _login(client, "student@scholarone.demo", "Student@123")

    # Public scholarships list & filter
    sch_resp = client.get("/api/scholarships")
    assert sch_resp.status_code == 200
    items = sch_resp.json()["items"]
    assert len(items) >= 5
    csss = next(x for x in items if "Central Sector" in x["name"])

    # Search filter
    filtered = client.get("/api/scholarships", params={"q": "INSPIRE"})
    assert filtered.status_code == 200
    assert any("INSPIRE" in x["name"] for x in filtered.json()["items"])

    # Bookmark save/unsave
    assert client.post(f"/api/scholarships/{csss['id']}/save", headers=headers).status_code == 200
    saved = client.get("/api/scholarships/saved/list", headers=headers)
    assert any(x["id"] == csss["id"] for x in saved.json()["items"])

    # Rule-based eligibility check
    elig = client.post("/api/eligibility/check", json={"scholarship_id": csss["id"]}, headers=headers)
    assert elig.status_code == 200
    assert elig.json()["status"] in ("Eligible", "Possibly Eligible", "Not Eligible", "Insufficient Information")
    assert elig.json()["decision_engine"] == "rule_based_v1"

    # Upload document (valid PDF magic header)
    pdf_bytes = b"%PDF-1.4\n%test\n%%EOF"
    up = client.post(
        "/api/documents/upload",
        headers=headers,
        data={"category": "marksheet", "title": "Class 12 Marksheet", "expiry_date": "2028-12-31"},
        files={"file": ("marksheet.pdf", pdf_bytes, "application/pdf")},
    )
    assert up.status_code == 201, up.text
    doc_id = up.json()["id"]

    # Reject fake PDF
    bad_up = client.post(
        "/api/documents/upload",
        headers=headers,
        data={"category": "marksheet", "title": "Bad File"},
        files={"file": ("bad.pdf", b"not-a-pdf", "application/pdf")},
    )
    assert bad_up.status_code == 400

    # Download private doc as owner
    dl = client.get(f"/api/documents/{doc_id}/file", headers=headers)
    assert dl.status_code == 200
    assert dl.content.startswith(b"%PDF")

    # Another user cannot access private doc
    admin_headers = _login(client, "admin@scholarone.demo", "Admin@1234")
    assert client.get(f"/api/documents/{doc_id}/file", headers=admin_headers).status_code == 403

    # Application creation & honest status control
    app_r = client.post("/api/applications", json={"scholarship_id": csss["id"]}, headers=headers)
    assert app_r.status_code == 201, app_r.text
    app_id = app_r.json()["id"]

    # Student cannot spoof "Submitted — Officially Confirmed"
    spoof = client.put(
        f"/api/applications/{app_id}",
        json={"status": "Submitted — Officially Confirmed"},
        headers=headers,
    )
    assert spoof.status_code == 403

    # Student can mark Student Reported
    ok_upd = client.put(
        f"/api/applications/{app_id}",
        json={"status": "Submitted — Student Reported", "reference_number": "NSP-REF-123"},
        headers=headers,
    )
    assert ok_upd.status_code == 200
    assert ok_upd.json()["is_officially_verified"] is False
    assert ok_upd.json()["reference_number"] == "NSP-REF-123"

    # Dashboard returns real counts
    dash = client.get("/api/students/me/dashboard", headers=headers)
    assert dash.status_code == 200
    assert dash.json()["counts"]["documents_uploaded"] >= 1
    assert dash.json()["counts"]["applications_total"] >= 1

    # Calendar reminder CRUD & ICS export
    rem = client.post(
        "/api/calendar/reminders",
        json={"title": "Check NSP OTP", "event_date": "2027-01-10", "event_type": "reminder"},
        headers=headers,
    )
    assert rem.status_code == 201
    ics = client.get("/api/calendar/export.ics", headers=headers)
    assert ics.status_code == 200
    assert "BEGIN:VCALENDAR" in ics.text

    # AI Assistant local grounded fallback
    ai = client.post(
        "/api/assistant/ask",
        json={"question": "What documents do I need for Central Sector Scholarship?"},
        headers=headers,
    )
    assert ai.status_code == 200
    assert ai.json()["mode"] == "local_grounded"
    assert len(ai.json()["sources"]) >= 1

    # Cleanup doc
    assert client.delete(f"/api/documents/{doc_id}", headers=headers).status_code == 200


def test_rbac_admin_and_scholarship_crud(client: TestClient):
    student_headers = _login(client, "student@scholarone.demo", "Student@123")
    admin_headers = _login(client, "admin@scholarone.demo", "Admin@1234")

    # Student blocked from admin endpoints
    assert client.get("/api/admin/dashboard", headers=student_headers).status_code == 403

    # Admin dashboard works
    ad = client.get("/api/admin/dashboard", headers=admin_headers)
    assert ad.status_code == 200
    assert ad.json()["stats"]["active_scholarships"] >= 5

    # Admin can create, update, archive scholarship
    new_sch = client.post("/api/admin/scholarships", headers=admin_headers, json={
        "name": "QA Test Scholarship Scheme",
        "provider": "Test Foundation",
        "category": "Merit-Based",
        "state": "All India",
        "education_level": "Undergraduate",
        "description": "Scholarship created by automated test suite to verify CRUD.",
        "award_amount_display": "₹10,000 / year",
        "application_end_date": "2027-06-30",
        "official_url": "https://scholarships.gov.in/",
        "status": "draft",
        "verification_status": "needs_review",
        "eligibility_rules": [
            {"field_name": "marks_percentage", "operator": "gte", "value": 75, "label": "Minimum 75% marks", "is_mandatory": True}
        ],
        "required_documents": [
            {"document_type": "marksheet", "label": "Latest Marksheet", "is_mandatory": True}
        ],
    })
    assert new_sch.status_code == 201, new_sch.text
    sid = new_sch.json()["id"]
    assert client.patch(f"/api/admin/scholarships/{sid}/status", params={"new_status": "published"}, headers=admin_headers).status_code == 200
    assert client.patch(f"/api/admin/scholarships/{sid}/status", params={"new_status": "archived"}, headers=admin_headers).status_code == 200

def test_developer_role_removed(client: TestClient):
    from backend.database import SessionLocal
    from backend.models import User
    from backend.security import hash_password
    from backend.seed import seed_database

    admin = _login(client, "admin@scholarone.demo", "Admin@1234")
    assert client.get("/api/developer/overview").status_code == 404
    client.cookies.clear()  # otherwise the admin session cookie would authenticate the request
    assert client.post("/api/eligibility/check", json={"scholarship_id": 1}, headers={"X-API-Key": "x"}).status_code == 401
    assert client.patch("/api/admin/users/1", headers=admin, json={"role": "developer"}).status_code == 422

    # A leftover developer account from an older database can no longer sign in
    with SessionLocal() as db:
        db.add(User(email="old.dev@example.com", password_hash=hash_password("Dev@12345"), full_name="Old Dev", role="developer"))
        db.commit()
        seed_database(db)
    old = client.post("/api/auth/login", json={"email": "old.dev@example.com", "password": "Dev@12345"})
    assert old.status_code == 403, old.text


def test_google_calendar_sync(client: TestClient, monkeypatch, tmp_path):
    from backend.config import settings
    from backend.services import google_calendar as google

    headers = _login(client, "student@scholarone.demo", "Student@123")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "")
    assert client.get("/api/calendar/google/connect", headers=headers).status_code == 503

    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-id")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-secret")
    monkeypatch.setattr(settings, "GOOGLE_TOKEN_DIR", tmp_path)
    calls = []

    def fake_google(request: httpx.Request) -> httpx.Response:
        calls.append(request.method)
        if request.url.host == "oauth2.googleapis.com":
            return httpx.Response(200, json={"access_token": "a", "refresh_token": "r"})
        return httpx.Response(204 if request.method == "DELETE" else 200, json={})

    fake = httpx.Client(transport=httpx.MockTransport(fake_google))
    real_client = httpx.Client
    monkeypatch.setattr(google.httpx, "post", fake.post)
    monkeypatch.setattr(google.httpx, "Client", lambda **kw: real_client(transport=httpx.MockTransport(fake_google), **kw))

    # A callback without the matching browser cookie is refused
    state = google.make_state(1)
    client.cookies.clear()
    r = client.get("/api/calendar/google/callback", params={"code": "c", "state": state}, follow_redirects=False)
    assert r.headers["location"].endswith("google=failed")

    auth_url = client.get("/api/calendar/google/connect", headers=headers).json()["auth_url"]
    state = parse_qs(urlparse(auth_url).query)["state"][0]
    r = client.get("/api/calendar/google/callback", params={"code": "c", "state": state}, follow_redirects=False)
    assert r.headers["location"].endswith("google=connected")

    reminder = client.post("/api/calendar/reminders", headers=headers, json={"title": "Gather papers", "event_date": "2027-01-10"})
    first = client.post("/api/calendar/google/sync", headers=headers).json()
    assert first["synced"] >= 1

    client.delete(f"/api/calendar/reminders/{reminder.json()['id']}", headers=headers)
    second = client.post("/api/calendar/google/sync", headers=headers).json()
    assert second == {"synced": first["synced"] - 1, "removed": 1}

    assert client.delete("/api/calendar/google", headers=headers).status_code == 200
    assert client.post("/api/calendar/google/sync", headers=headers).status_code == 409


def test_assistant_model_fallback_and_follow_up(client: TestClient, monkeypatch):
    from backend.config import settings
    from backend.services import assistant

    headers = _login(client, "student@scholarone.demo", "Student@123")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(settings, "GEMINI_MODEL", "retired-model")
    seen = []

    def fake_gemini(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if "retired-model" in request.url.path:
            return httpx.Response(404, json={})
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": "Answer"}]}}]})

    real_client = httpx.AsyncClient
    monkeypatch.setattr(
        assistant.httpx, "AsyncClient",
        lambda **kw: real_client(transport=httpx.MockTransport(fake_gemini), **kw),
    )

    r = client.post("/api/assistant/ask", headers=headers, json={"question": "Tell me about INSPIRE"}).json()
    assert (r["mode"], r["content"]) == ("gemini_grounded", "Answer")
    assert "test-key" not in str(seen[0].url)

    r = client.post("/api/assistant/ask", headers=headers, json={"question": "How to apply?"}).json()
    assert "INSPIRE" in r["sources"][0]["name"]

    note = {"name": "note.txt", "mime_type": "text/plain", "data": base64.b64encode(b"hello").decode()}
    r = client.post("/api/assistant/ask", headers=headers, json={"question": "Read this", "attachments": [note]})
    assert r.status_code == 200
    assert json.loads(seen[-1].content)["contents"][-1]["parts"][1]["inlineData"]["mimeType"] == "text/plain"

    pragati = "AICTE Pragati Scholarship for Girl Students"
    r = client.post("/api/assistant/ask", headers=headers, json={"question": f"@{pragati} how to apply?"}).json()
    assert [s["name"] for s in r["sources"]] == [pragati]

    fake_pdf = {**note, "mime_type": "application/pdf"}
    r = client.post("/api/assistant/ask", headers=headers, json={"question": "Read this", "attachments": [fake_pdf]})
    assert r.status_code == 422


def test_institute_review(client: TestClient):
    from backend.assign_institute import main as assign

    student = _login(client, "student@scholarone.demo", "Student@123")
    admin = _login(client, "admin@scholarone.demo", "Admin@1234")
    client.put("/api/students/me/profile", headers=student, json={"institution": "Sample College, Pune", "bank_name": "Secret Bank"})
    app_id = client.post("/api/applications", headers=student, json={"scholarship_id": 2}).json()["id"]
    student_id = client.get(f"/api/applications/{app_id}", headers=student).json()["user_id"]

    def upload(category: str) -> int:
        r = client.post("/api/documents/upload", headers=student, data={"category": category, "title": category},
                        files={"file": ("a.pdf", b"%PDF-1.4 test", "application/pdf")})
        assert r.status_code == 201, r.text
        return r.json()["id"]

    required = client.get("/api/scholarships/2", headers=student).json()["required_documents"]
    shared, private = upload(required[0]["document_type"]), upload("other")

    # The admin cannot pick an institute
    assert client.put("/api/admin/institution", headers=admin, json={"institution": "Sample College Pune"}).status_code == 405

    # Another institute: nothing about this student is visible anywhere
    assert assign(["admin@scholarone.demo", "Another College"]) == 0
    assert client.get("/api/admin/reviews", headers=admin).json()["items"] == []
    assert client.get("/api/admin/students", headers=admin).json()["items"] == []
    assert client.get("/api/admin/dashboard", headers=admin).json()["stats"]["total_applications"] == 0
    for url in (f"/api/admin/reviews/{app_id}", f"/api/admin/reviews/{app_id}/documents/{shared}",
                f"/api/applications/{app_id}", f"/api/students/{student_id}/profile"):
        assert client.get(url, headers=admin).status_code in (403, 404), url
    assert client.patch(f"/api/admin/users/{student_id}", headers=admin, json={"is_active": False}).status_code == 404

    assert assign(["admin@scholarone.demo", "  sample college pune "]) == 0
    assert app_id in [a["id"] for a in client.get("/api/admin/reviews", headers=admin).json()["items"]]
    assert [s["id"] for s in client.get("/api/admin/students", headers=admin).json()["items"]] == [student_id]
    assert client.get(f"/api/admin/reviews/{app_id}/documents/{shared}", headers=admin).content.startswith(b"%PDF")
    assert client.get(f"/api/admin/reviews/{app_id}/documents/{private}", headers=admin).status_code == 404
    assert client.get(f"/api/admin/reviews/{app_id}/documents/{shared}", headers=student).status_code == 403
    form = client.get(f"/api/admin/reviews/{app_id}", headers=admin).json()
    assert "bank_name" not in form["profile"]
    assert client.get("/api/admin/reviews", headers=student).status_code == 403

    url = f"/api/admin/reviews/{app_id}"
    assert client.post(url, headers=admin, json={"decision": "rejected"}).status_code == 422
    assert client.post(url, headers=admin, json={"decision": "approved", "comment": "Verified"}).status_code == 201

    mine = client.get(f"/api/applications/{app_id}", headers=student).json()
    review = mine["institute_reviews"][0]
    assert (review["decision"], review["comment"], review["changed_since_review"]) == ("approved", "Verified", False)
    assert mine["status"] == "Preparing"  # the portal status is untouched

    client.put(f"/api/applications/{app_id}", headers=student, json={"student_notes": "Edited"})
    mine = client.get(f"/api/applications/{app_id}", headers=student).json()
    assert mine["institute_reviews"][0]["changed_since_review"] is True


def test_education_history(client: TestClient):
    student = _login(client, "student@scholarone.demo", "Student@123")
    url = "/api/students/me/profile"
    entries = [{"level": "Class 10", "marks_percentage": 91.2, "passing_year": 2023}, {"level": "Class 12"}]
    assert client.put(url, headers=student, json={"education_history": entries}).status_code == 200
    saved = client.get(url, headers=student).json()["education_history"]
    assert [e["level"] for e in saved] == ["Class 10", "Class 12"]

    # Saving other fields leaves the list alone; sending a list replaces it
    assert len(client.put(url, headers=student, json={"course": "B.Sc"}).json()["education_history"]) == 2
    assert client.put(url, headers=student, json={"education_history": entries[:1]}).json()["education_history"][0]["passing_year"] == 2023
    assert client.put(url, headers=student, json={"education_history": [{"level": "Nursery"}]}).status_code == 422


def test_institute_deadline(client: TestClient):
    from datetime import date, timedelta

    from backend.assign_institute import main as assign

    student = _login(client, "student@scholarone.demo", "Student@123")
    admin = _login(client, "admin@scholarone.demo", "Admin@1234")
    client.put("/api/students/me/profile", headers=student, json={"institution": "Deadline College"})
    assert assign(["admin@scholarone.demo", "Deadline College"]) == 0
    official = client.get("/api/scholarships/1", headers=student).json()["application_end_date"]
    soon = (date.today() + timedelta(days=1)).isoformat()
    late = (date.fromisoformat(official) + timedelta(days=1)).isoformat()

    assert client.put("/api/admin/deadlines/1", headers=student, json={"deadline": soon}).status_code == 403
    assert client.put("/api/admin/deadlines/1", headers=admin, json={"deadline": late}).status_code == 400
    assert client.put("/api/admin/deadlines/1", headers=admin, json={"deadline": "2000-01-01"}).status_code == 400
    assert client.put("/api/admin/deadlines/1", headers=admin, json={"deadline": soon, "note": "Office"}).status_code == 200

    detail = client.get("/api/scholarships/1", headers=student).json()
    assert detail["institute_deadline"]["date"] == soon
    assert detail["application_end_date"] == official
    assert client.get("/api/scholarships/1").json()["institute_deadline"] is None
    events = client.get("/api/calendar/events", headers=student).json()["items"]
    assert any(e["event_type"] == "institute_deadline" and e["event_date"] == soon for e in events)
    assert "Institute deadline" in client.get("/api/calendar/export.ics", headers=student).text
    assert any(d.get("is_institute") for d in client.get("/api/students/me/dashboard", headers=student).json()["upcoming_deadlines"])

    listed = client.get("/api/scholarships?page_size=50", headers=student).json()["items"]
    assert any(i["institute_deadline"] for i in listed)
    client.post("/api/scholarships/1/save", headers=student)
    assert client.get("/api/scholarships/saved/list", headers=student).status_code == 200
    started = client.post("/api/applications", headers=student, json={"scholarship_id": 1})
    assert started.status_code in (200, 201, 409), started.text
    apps = client.get("/api/applications", headers=student).json()["items"]
    assert any(a["institute_deadline"] for a in apps if a["scholarship_id"] == 1)

    # Students of another institute do not see it
    client.put("/api/students/me/profile", headers=student, json={"institution": "Elsewhere"})
    assert client.get("/api/scholarships/1", headers=student).json()["institute_deadline"] is None
    assert client.delete("/api/admin/deadlines/1", headers=admin).status_code == 200

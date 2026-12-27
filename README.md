# ScholarOne — AI-Powered Scholarship Discovery & Application Readiness Platform

> **One Student Profile. Multiple Opportunities. Clear Next Steps.**

ScholarOne is an end-to-end EdTech / GovTech web application with a **React + Vite** frontend and a **FastAPI + SQLAlchemy + SQLite** backend.

## Features Implemented

### Public Website
- **Landing page**: Hero, trust strip, how it works, live database-backed catalog preview, trust & transparency comparison, FAQ, footer.
- **About page**: Problem statement, how ScholarOne helps, what it does vs does not do.
- **How It Works page**: Five-step student journey.
- **Public Scholarship Explorer**: Search, category/state/education-level/deadline filters, sorting, bookmark prompt, and detailed scholarship pages with official source URLs and verification dates.

### Authentication & Security
- Student registration (public registration always enforces `student` role), login, logout (server-side session revocation), forgot password (6-digit OTP reset flow), password reset, change password.
- Passwords hashed with `bcrypt`. Session tokens hashed with SHA-256.
- Rate limiting on auth endpoints, security response headers, role-based access control (RBAC) enforced on backend and frontend.

### Student Workspace
- **Reusable 5-Step Profile Setup**: Personal, academic, financial/eligibility, optional sensitive fields, and review/save draft. Completion percent is calculated dynamically.
- **Dashboard**: Real database-backed completion, eligible/possible counts, recommendations, saved scholarships, upcoming deadlines, missing documents, application status summary, recent activity, notifications.
- **Scholarship Discovery & Detail**: Filters, sorting by relevance/eligibility/deadline/amount, bookmarking, full rule breakdown, required documents, official instructions.
- **Rule-Based Eligibility Engine**: Deterministic evaluation into `Eligible`, `Possibly Eligible`, `Not Eligible`, or `Insufficient Information`. Missing fields are never treated as ineligible.
- **Private Document Vault**: Upload (PDF/JPG/PNG/WEBP with size & magic-byte validation), preview, download, replace (versioned), and delete. Files are stored outside public static routes and access-controlled by owner.
- **Application Readiness & Tracking**: Checklist + required docs + missing docs + scholarship-specific fields. **Continue to Official Portal** unlocks only when preparation steps are complete and opens the real official portal URL without faking submission. 10-status tracking clearly distinguishes `Submitted — Student Reported` from `Submitted — Officially Confirmed`.
- **Notifications & Calendar**: Mark read, mark all read, delete, deep links, real deadline calendar, custom reminder CRUD, and RFC 5545 `.ics` export.
- **AI Scholarship Assistant**: Grounded retrieval over stored scholarship records with source citations. Uses optional `GEMINI_API_KEY` (with sensitive fields withheld) and gracefully falls back to local grounded retrieval when no key is set.
- **Voice**: Speak a question to the assistant or have its replies read aloud, using the browser's Web Speech API. Voice input needs a browser that supports it (such as Chrome or Edge), which may send the audio to its own speech service.
- **Achievements**: Milestones calculated directly from database activity.

### Admin Panel (RBAC Protected)
- Live dashboard stats, category/status breakdowns, and audit log.
- Full scholarship CRUD including **eligibility rules** and **required documents**, publish/unpublish/archive, verification status and date.
- Student management (search, profile completion, account activation — private vault files and sensitive bank/disability fields withheld).
- Platform notification publishing and portal integration status view.
- Institute deadlines: an admin can add an earlier cut-off for students of their institute, shown alongside the official deadline.

## Quick Start

### 1. Backend (FastAPI + SQLite)
```bash
pip install -r backend/requirements.txt
python -m uvicorn backend.main:app --reload --port 8000
```
- API health check: `http://localhost:8000/api/health`
- Swagger UI: `http://localhost:8000/docs`
- SQLite database is auto-initialized and seeded on startup at `backend/scholarone.db`.

### 2. Frontend (React + Vite)
```bash
npm install
npm run dev
```
Open `http://localhost:5173`. Vite proxies `/api`, `/docs`, `/redoc`, and `/openapi.json` to `http://localhost:8000`.

### 3. Production Build
```bash
npm run build
```

### 4. Run Backend Tests
```bash
python -m pytest backend/tests/test_api.py -v
```

## Deployment (Vercel + Render)
The frontend is hosted on Vercel and the backend on Render. [vercel.json](vercel.json) forwards `/api` requests to Render, so the browser stays on one domain.

1. **Backend:** in Render, choose **New > Blueprint** and select this repository. [render.yaml](render.yaml) creates the service from `main`. The optional keys it asks for can be left empty.
2. Check the service URL Render shows. If it is not `https://scholarone-api-womm.onrender.com`, update the four URLs in `vercel.json`.
3. **Frontend:** in Vercel, choose **Add New > Project** and import this repository. Keep the detected Vite settings and do not set `VITE_API_BASE_URL`.
4. **Google Calendar (optional):** set `GOOGLE_REDIRECT_URI` on Render to `https://<your-vercel-domain>/api/calendar/google/callback`, and add the same URI to the OAuth client.

On Render's free plan the service sleeps when idle, so the first request after a break is slow. Its disk is also temporary: accounts, applications and uploaded documents are reset on every restart or redeploy, and the demo data is seeded again.

The demo accounts below are also created on the deployed site, including the admin, so anyone who has read this file can sign in there.

## Seeded Local Demo Accounts
| Role | Email | Password |
| --- | --- | --- |
| Student | `student@scholarone.demo` | `Student@123` |
| Admin | `admin@scholarone.demo` | `Admin@1234` |

## Environment Variables
Create a `.env` file in the project root if you want to customize settings (it is ignored by Git):
- `APP_ENV` (`development` / `production`)
- `DATABASE_URL` (default: `sqlite:///backend/scholarone.db`)
- `SECRET_KEY` (required stable random secret in production)
- `CORS_ORIGINS`
- `MAX_UPLOAD_MB` (default: `5`)
- `GEMINI_API_KEY`, `GEMINI_MODEL` *(optional — local grounded assistant runs without them)*
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` *(optional — local calendar & `.ics` export work without them)*
- `SMTP_HOST` *(optional — in development, password reset shows a local dev OTP preview)*

## Google Calendar Sync
1. In [Google Cloud Console](https://console.cloud.google.com/), create a project and enable the **Google Calendar API**.
2. Configure the OAuth consent screen (External, Testing) and add your Google account as a test user.
3. Create an **OAuth client ID** of type **Web application** with the authorised redirect URI `http://localhost:5173/api/calendar/google/callback`.
4. Put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`, then restart the backend.
5. In the app, open **Deadlines & Calendar** and choose **Connect Google Calendar**, then **Sync now**.

Sync is one-way (ScholarOne to Google) and covers deadlines of saved or started scholarships plus your reminders. While the consent screen is in Testing mode, Google expires the connection after 7 days.

## Institute Admins
Each admin sees only the students whose profile institution matches the institute assigned to that admin (ignoring capitals and punctuation). Admins cannot change the assignment; set it on the server:

```bash
python -m backend.assign_institute admin@scholarone.demo "College name"
```

An admin with no assigned institute sees no students. The demo admin starts with `Savitribai Phule Pune University (Sample)`.

## Transparency & External Integrations
- **NSP / MahaDBT**: Official submission and verification APIs require government authorization. ScholarOne provides modular sandbox adapters returning mock payloads clearly tagged `is_sandbox: true` and never scrapes portals or claims unverified submissions.
- **Scholarship Dates & Amounts**: Reference cycle values are seeded for demonstration and linked to real official portal domains (`scholarships.gov.in`, `online-inspire.gov.in`, `mahadbt.maharashtra.gov.in`). Always verify current criteria and deadlines on the official portal.

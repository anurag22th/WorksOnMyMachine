from __future__ import annotations

from datetime import date
from typing import Optional

import httpx
from fastapi import APIRouter, Cookie, Depends, HTTPException, status
from fastapi.responses import RedirectResponse, Response
from sqlalchemy.orm import Session

from backend.config import settings
from backend.database import get_db
from backend.models import Application, CalendarReminder, SavedScholarship, Scholarship, User
from backend.schemas import ReminderIn
from backend.security import get_current_user, log_audit
from backend.services import google_calendar as google
from backend.services.institute import deadlines_for_student

router = APIRouter(prefix="/api/calendar", tags=["Calendar & Reminders"])

STATE_COOKIE = "google_oauth_state"


@router.get("/events")
def list_events(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    saved_ids = {
        r.scholarship_id
        for r in db.query(SavedScholarship).filter(SavedScholarship.user_id == user.id).all()
    }
    scholarships = db.query(Scholarship).filter(Scholarship.status == "published").all()
    reminders = (
        db.query(CalendarReminder)
        .filter(CalendarReminder.user_id == user.id)
        .order_by(CalendarReminder.event_date.asc())
        .all()
    )

    events = []
    mine = deadlines_for_student(db, user)
    for s in scholarships:
        if s.id in mine:
            events.append({
                "id": f"institute-{s.id}",
                "title": f"{s.name} — Institute deadline",
                "event_date": mine[s.id]["date"],
                "event_type": "institute_deadline",
                "source": "scholarship",
                "scholarship_id": s.id,
                "is_saved": s.id in saved_ids,
                "provider": s.provider,
                "official_url": s.official_url,
            })
        if s.application_end_date:
            events.append({
                "id": f"deadline-{s.id}",
                "title": f"{s.name} — Deadline",
                "event_date": s.application_end_date,
                "event_type": "deadline",
                "source": "scholarship",
                "scholarship_id": s.id,
                "is_saved": s.id in saved_ids,
                "provider": s.provider,
                "official_url": s.official_url,
            })

    for r in reminders:
        events.append({
            "id": f"reminder-{r.id}",
            "reminder_id": r.id,
            "title": r.title,
            "description": r.description,
            "event_date": r.event_date,
            "event_type": r.event_type,
            "source": "custom",
            "scholarship_id": r.scholarship_id,
            "preference": r.preference,
            "is_completed": r.is_completed,
        })

    events.sort(key=lambda e: e["event_date"])
    configured = google.is_configured()
    connected = configured and google.load_link(user.id, user.email) is not None
    if not configured:
        message = "Google Calendar is not set up on this server. You can download an .ics file and import it into Google Calendar."
    elif connected:
        message = "Google Calendar is connected. Sync to send your saved deadlines and reminders."
    else:
        message = "Connect your Google account to add your saved deadlines and reminders to Google Calendar."
    return {
        "items": events,
        "reminders_count": len(reminders),
        "google_calendar": {"configured": configured, "connected": connected, "message": message},
    }


def _require_google() -> None:
    if not google.is_configured():
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Google Calendar is not set up on this server.")


@router.get("/google/connect")
def google_connect(response: Response, user: User = Depends(get_current_user)):
    _require_google()
    state = google.make_state(user.id)
    # The cookie ties the callback to the browser that started the flow.
    response.set_cookie(STATE_COOKIE, state, max_age=google.STATE_TTL_SECONDS, httponly=True, samesite="lax")
    return {"auth_url": google.authorization_url(state)}


@router.get("/google/callback")
def google_callback(
    code: Optional[str] = None,
    state: Optional[str] = None,
    error: Optional[str] = None,
    google_oauth_state: Optional[str] = Cookie(default=None),
    db: Session = Depends(get_db),
):
    def back(result: str) -> RedirectResponse:
        redirect = RedirectResponse(url=f"/student/calendar?google={result}")
        redirect.delete_cookie(STATE_COOKIE)
        return redirect

    if error or not code or not state or state != google_oauth_state or not google.is_configured():
        return back("failed")
    user_id = google.read_state(state)
    user = db.query(User).filter(User.id == user_id).first() if user_id else None
    if not user:
        return back("failed")
    try:
        google.connect(user.id, user.email, code)
    except (google.GoogleCalendarError, httpx.HTTPError):
        return back("failed")
    log_audit(db, user.id, "google_calendar.connect", "user", user.id)
    db.commit()
    return back("connected")


@router.post("/google/sync")
def google_sync(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_google()
    wanted = {r.scholarship_id for r in db.query(SavedScholarship).filter(SavedScholarship.user_id == user.id)}
    wanted |= {a.scholarship_id for a in db.query(Application).filter(Application.user_id == user.id)}
    events = [
        {
            "key": f"deadline-{s.id}",
            "title": f"Deadline: {s.name}",
            "date": s.application_end_date,
            "description": f"Provider: {s.provider}. Verify on the official portal: {s.official_url}",
        }
        for s in db.query(Scholarship).filter(Scholarship.status == "published", Scholarship.id.in_(wanted))
        if s.application_end_date
    ]
    events += [
        {
            "key": f"institute-{s.id}",
            "title": f"Institute deadline: {s.name}",
            "date": mine["date"],
            "description": mine["note"] or f"Deadline set by {mine['institution']}",
        }
        for sid, mine in deadlines_for_student(db, user).items()
        if sid in wanted and (s := db.get(Scholarship, sid)) and s.status == "published"
    ]
    events += [
        {
            "key": f"reminder-{r.id}",
            "title": r.title,
            "date": r.event_date,
            "description": r.description or "ScholarOne personal reminder",
        }
        for r in db.query(CalendarReminder).filter(CalendarReminder.user_id == user.id)
    ]
    try:
        return google.sync(user.id, user.email, events)
    except google.ReconnectRequired:
        google.delete_link(user.id)
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Please connect Google Calendar again.")
    except (google.GoogleCalendarError, httpx.HTTPError):
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Google Calendar could not be reached. Please try again.")


@router.delete("/google")
def google_disconnect(user: User = Depends(get_current_user)):
    google.disconnect(user.id, user.email)
    return {"connected": False}


@router.post("/reminders", status_code=status.HTTP_201_CREATED)
def create_reminder(
    payload: ReminderIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        date.fromisoformat(payload.event_date)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Event date must be YYYY-MM-DD.")

    r = CalendarReminder(
        user_id=user.id,
        title=payload.title.strip(),
        description=payload.description.strip() if payload.description else None,
        event_date=payload.event_date,
        event_type=payload.event_type,
        scholarship_id=payload.scholarship_id,
        preference=payload.preference,
        is_completed=bool(payload.is_completed),
    )
    db.add(r)
    db.commit()
    db.refresh(r)
    return {
        "id": r.id,
        "title": r.title,
        "description": r.description,
        "event_date": r.event_date,
        "event_type": r.event_type,
        "scholarship_id": r.scholarship_id,
        "preference": r.preference,
        "is_completed": r.is_completed,
    }


@router.put("/reminders/{reminder_id}")
def update_reminder(
    reminder_id: int,
    payload: ReminderIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    r = db.query(CalendarReminder).filter(CalendarReminder.id == reminder_id, CalendarReminder.user_id == user.id).first()
    if not r:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reminder not found.")
    r.title = payload.title.strip()
    r.description = payload.description.strip() if payload.description else None
    r.event_date = payload.event_date
    r.event_type = payload.event_type
    r.scholarship_id = payload.scholarship_id
    r.preference = payload.preference
    if payload.is_completed is not None:
        r.is_completed = payload.is_completed
    db.commit()
    db.refresh(r)
    return {"id": r.id, "title": r.title, "event_date": r.event_date, "is_completed": r.is_completed}


@router.delete("/reminders/{reminder_id}")
def delete_reminder(
    reminder_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    r = db.query(CalendarReminder).filter(CalendarReminder.id == reminder_id, CalendarReminder.user_id == user.id).first()
    if not r:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reminder not found.")
    db.delete(r)
    db.commit()
    return {"deleted": True, "id": reminder_id}


@router.get("/export.ics")
def export_ics(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Real RFC 5545 .ics export so students can import deadlines into Google/Apple/Outlook Calendar without OAuth."""
    scholarships = db.query(Scholarship).filter(Scholarship.status == "published").all()
    reminders = db.query(CalendarReminder).filter(CalendarReminder.user_id == user.id).all()

    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//ScholarOne//Scholarship Calendar//EN",
        "CALSCALE:GREGORIAN",
        "X-WR-CALNAME:ScholarOne Deadlines",
    ]
    for s in scholarships:
        if s.application_end_date:
            d_clean = s.application_end_date.replace("-", "")
            lines.extend([
                "BEGIN:VEVENT",
                f"UID:scholarship-{s.id}@scholarone.local",
                f"DTSTART;VALUE=DATE:{d_clean}",
                f"SUMMARY:Deadline: {s.name}",
                f"DESCRIPTION:Provider: {s.provider}. Verify on official portal: {s.official_url}",
                "END:VEVENT",
            ])
    for sid, mine in deadlines_for_student(db, user).items():
        s = db.get(Scholarship, sid)
        if s and s.status == "published":
            lines.extend([
                "BEGIN:VEVENT",
                f"UID:institute-{sid}@scholarone.local",
                f"DTSTART;VALUE=DATE:{mine['date'].replace('-', '')}",
                f"SUMMARY:Institute deadline: {s.name}",
                f"DESCRIPTION:Deadline set by {mine['institution']}",
                "END:VEVENT",
            ])
    for r in reminders:
        d_clean = r.event_date.replace("-", "")
        lines.extend([
            "BEGIN:VEVENT",
            f"UID:reminder-{r.id}@scholarone.local",
            f"DTSTART;VALUE=DATE:{d_clean}",
            f"SUMMARY:{r.title}",
            f"DESCRIPTION:{r.description or 'ScholarOne personal reminder'}",
            "END:VEVENT",
        ])
    lines.append("END:VCALENDAR")
    ics_text = "\r\n".join(lines) + "\r\n"
    return Response(
        content=ics_text,
        media_type="text/calendar",
        headers={"Content-Disposition": 'attachment; filename="scholarone-deadlines.ics"'},
    )

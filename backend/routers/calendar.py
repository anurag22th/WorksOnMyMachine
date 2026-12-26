from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from sqlalchemy.orm import Session

from backend.config import settings
from backend.database import get_db
from backend.models import CalendarReminder, SavedScholarship, Scholarship, User
from backend.schemas import ReminderIn
from backend.security import get_current_user

router = APIRouter(prefix="/api/calendar", tags=["Calendar & Reminders"])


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
    for s in scholarships:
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
    google_configured = bool(settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET)
    return {
        "items": events,
        "reminders_count": len(reminders),
        "google_calendar": {
            "configured": google_configured,
            "status": "oauth_ready" if google_configured else "credentials_required",
            "message": (
                "Google OAuth credentials are configured."
                if google_configured
                else "Google Calendar OAuth is not configured on this server. You can use the built-in calendar and download an .ics file to import into Google Calendar."
            ),
        },
    }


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

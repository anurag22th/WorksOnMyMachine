"""Google Calendar OAuth and one-way sync (ScholarOne -> Google)."""
from __future__ import annotations

import hashlib
import hmac
import json
import time
from datetime import date, timedelta
from pathlib import Path
from typing import Optional
from urllib.parse import urlencode

import httpx

from backend.config import settings

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
REVOKE_URL = "https://oauth2.googleapis.com/revoke"
EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events"
SCOPE = "https://www.googleapis.com/auth/calendar.events"
STATE_TTL_SECONDS = 600


class GoogleCalendarError(Exception):
    """A request to Google failed."""


class ReconnectRequired(GoogleCalendarError):
    """The stored authorization no longer works."""


def is_configured() -> bool:
    return bool(settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET)


def make_state(user_id: int) -> str:
    payload = f"{user_id}.{int(time.time()) + STATE_TTL_SECONDS}"
    sig = hmac.new(settings.SECRET_KEY.encode(), payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}.{sig}"


def read_state(state: str) -> Optional[int]:
    try:
        user_id, expires, sig = state.split(".")
        expected = hmac.new(settings.SECRET_KEY.encode(), f"{user_id}.{expires}".encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected) or int(expires) < time.time():
            return None
        return int(user_id)
    except ValueError:
        return None


def authorization_url(state: str) -> str:
    return f"{AUTH_URL}?" + urlencode({
        "client_id": settings.GOOGLE_CLIENT_ID,
        "redirect_uri": settings.GOOGLE_REDIRECT_URI,
        "response_type": "code",
        "scope": SCOPE,
        "access_type": "offline",
        "prompt": "consent",
        "state": state,
    })


# Tokens live in git-ignored files rather than in the SQLite database.
def _link_path(user_id: int) -> Path:
    return settings.GOOGLE_TOKEN_DIR / f"user_{user_id}.json"


def load_link(user_id: int, email: str) -> Optional[dict]:
    try:
        link = json.loads(_link_path(user_id).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    # A rebuilt database can reuse ids, so the file must belong to this account.
    return link if link.get("email") == email else None


def save_link(user_id: int, link: dict) -> None:
    settings.GOOGLE_TOKEN_DIR.mkdir(parents=True, exist_ok=True)
    _link_path(user_id).write_text(json.dumps(link), encoding="utf-8")


def delete_link(user_id: int) -> None:
    _link_path(user_id).unlink(missing_ok=True)


def _token_request(data: dict) -> dict:
    res = httpx.post(TOKEN_URL, data={
        "client_id": settings.GOOGLE_CLIENT_ID,
        "client_secret": settings.GOOGLE_CLIENT_SECRET,
        **data,
    }, timeout=20)
    if res.status_code != 200:
        if "invalid_grant" in res.text:
            raise ReconnectRequired("Google authorization expired.")
        raise GoogleCalendarError(f"Google token request failed ({res.status_code}).")
    return res.json()


def connect(user_id: int, email: str, code: str) -> None:
    tokens = _token_request({
        "code": code,
        "grant_type": "authorization_code",
        "redirect_uri": settings.GOOGLE_REDIRECT_URI,
    })
    if not tokens.get("refresh_token"):
        raise GoogleCalendarError("Google did not return a refresh token.")
    previous = load_link(user_id, email) or {}
    save_link(user_id, {
        "email": email,
        "refresh_token": tokens["refresh_token"],
        "event_ids": previous.get("event_ids", []),
    })


def disconnect(user_id: int, email: str) -> None:
    link = load_link(user_id, email)
    if link:
        try:
            httpx.post(REVOKE_URL, data={"token": link["refresh_token"]}, timeout=20)
        except httpx.HTTPError:
            pass  # The local token is removed regardless.
    delete_link(user_id)


def _event_id(email: str, key: str) -> str:
    # Stable ids make repeated syncs update events instead of duplicating them.
    return "so" + hashlib.sha1(f"{email}:{key}".encode()).hexdigest()


def sync(user_id: int, email: str, events: list[dict]) -> dict:
    """Create or update `events` in Google Calendar and remove ones that no longer apply.

    Each event needs `key`, `title`, `date` (YYYY-MM-DD) and `description`.
    """
    link = load_link(user_id, email)
    if not link:
        raise ReconnectRequired("Google Calendar is not connected.")
    access = _token_request({"refresh_token": link["refresh_token"], "grant_type": "refresh_token"})["access_token"]
    synced: list[str] = []
    with httpx.Client(headers={"Authorization": f"Bearer {access}"}, timeout=20) as client:
        for ev in events:
            event_id = _event_id(email, ev["key"])
            body = {
                "id": event_id,
                "status": "confirmed",
                "summary": ev["title"],
                "description": ev["description"],
                "start": {"date": ev["date"]},
                "end": {"date": (date.fromisoformat(ev["date"]) + timedelta(days=1)).isoformat()},
            }
            res = client.post(EVENTS_URL, json=body)
            if res.status_code == 409:  # already exists
                res = client.put(f"{EVENTS_URL}/{event_id}", json=body)
            if res.status_code not in (200, 201):
                raise GoogleCalendarError(f"Google Calendar rejected an event ({res.status_code}).")
            synced.append(event_id)

        stale = set(link.get("event_ids", [])) - set(synced)
        removed = 0
        for event_id in stale:
            res = client.delete(f"{EVENTS_URL}/{event_id}")
            if res.status_code in (200, 204):
                removed += 1
            elif res.status_code not in (404, 410):
                synced.append(event_id)  # try again next time

    save_link(user_id, {**link, "event_ids": synced})
    return {"synced": len(events), "removed": removed}

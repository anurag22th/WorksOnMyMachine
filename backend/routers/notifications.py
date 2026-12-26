from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import Notification, NotificationState, User
from backend.security import get_current_user

router = APIRouter(prefix="/api/notifications", tags=["Notifications"])


def _get_user_notifications(db: Session, user: User) -> list[dict]:
    notifs = (
        db.query(Notification)
        .filter(
            Notification.is_published == True,  # noqa: E712
            or_(Notification.user_id == user.id, Notification.user_id.is_(None)),
        )
        .order_by(Notification.created_at.desc())
        .all()
    )
    states = {
        s.notification_id: s
        for s in db.query(NotificationState).filter(NotificationState.user_id == user.id).all()
    }
    items = []
    for n in notifs:
        st = states.get(n.id)
        if st and st.is_deleted:
            continue
        items.append({
            "id": n.id,
            "title": n.title,
            "message": n.message,
            "kind": n.kind,
            "action_url": n.action_url,
            "is_broadcast": n.user_id is None,
            "is_read": bool(st and st.is_read),
            "created_at": n.created_at.isoformat() if n.created_at else None,
        })
    return items


@router.get("")
def list_notifications(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = _get_user_notifications(db, user)
    return {
        "items": items,
        "total": len(items),
        "unread_count": sum(1 for x in items if not x["is_read"]),
    }


@router.post("/{notification_id}/read")
def mark_read(
    notification_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = db.query(Notification).filter(
        Notification.id == notification_id,
        or_(Notification.user_id == user.id, Notification.user_id.is_(None)),
    ).first()
    if not notif:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")

    state = db.query(NotificationState).filter(
        NotificationState.notification_id == notification_id,
        NotificationState.user_id == user.id,
    ).first()
    if not state:
        state = NotificationState(notification_id=notification_id, user_id=user.id)
        db.add(state)
    state.is_read = True
    state.read_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": notification_id, "is_read": True}


@router.post("/read-all")
def mark_all_read(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    notifs = db.query(Notification).filter(
        Notification.is_published == True,  # noqa: E712
        or_(Notification.user_id == user.id, Notification.user_id.is_(None)),
    ).all()
    for n in notifs:
        state = db.query(NotificationState).filter(
            NotificationState.notification_id == n.id,
            NotificationState.user_id == user.id,
        ).first()
        if not state:
            state = NotificationState(notification_id=n.id, user_id=user.id)
            db.add(state)
        state.is_read = True
        state.read_at = datetime.now(timezone.utc)
    db.commit()
    return {"message": "All notifications marked as read."}


@router.delete("/{notification_id}")
def delete_notification(
    notification_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = db.query(Notification).filter(
        Notification.id == notification_id,
        or_(Notification.user_id == user.id, Notification.user_id.is_(None)),
    ).first()
    if not notif:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")

    state = db.query(NotificationState).filter(
        NotificationState.notification_id == notification_id,
        NotificationState.user_id == user.id,
    ).first()
    if not state:
        state = NotificationState(notification_id=notification_id, user_id=user.id)
        db.add(state)
    state.is_deleted = True
    db.commit()
    return {"deleted": True, "id": notification_id}

from __future__ import annotations

import json

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.config import settings
from backend.database import get_db
from backend.models import AssistantMessage, StudentDocument, StudentProfile, User
from backend.schemas import AssistantQueryIn
from backend.security import get_current_user
from backend.services.assistant import answer_scholarship_question
from backend.services.institute import deadlines_for_student

router = APIRouter(prefix="/api/assistant", tags=["AI Scholarship Assistant"])


@router.get("/status")
def assistant_status():
    return {
        "external_llm_configured": bool(settings.GEMINI_API_KEY),
        "mode": "gemini_grounded" if settings.GEMINI_API_KEY else "local_grounded",
        "model": settings.GEMINI_MODEL if settings.GEMINI_API_KEY else "local-retrieval-engine",
        "note": (
            "Connected to Gemini with grounded scholarship records (sensitive fields withheld)."
            if settings.GEMINI_API_KEY
            else "No GEMINI_API_KEY configured. Running local grounded retrieval assistant using ScholarOne's database and rule-based engine."
        ),
    }


@router.get("/history")
def get_history(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(AssistantMessage)
        .filter(AssistantMessage.user_id == user.id)
        .order_by(AssistantMessage.id.desc())
        .limit(60)
        .all()
    )[::-1]
    return {
        "items": [
            {
                "id": r.id,
                "role": r.role,
                "content": r.content,
                "sources": json.loads(r.sources_json or "[]"),
                "mode": r.mode,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }


@router.post("/ask")
async def ask_assistant(
    payload: AssistantQueryIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    docs = db.query(StudentDocument).filter(StudentDocument.user_id == user.id).all()

    recent = (
        db.query(AssistantMessage)
        .filter(AssistantMessage.user_id == user.id)
        .order_by(AssistantMessage.id.desc())
        .limit(6)
        .all()
    )[::-1]

    user_msg = AssistantMessage(user_id=user.id, role="user", content="\n".join([payload.question.strip(), *(f"📎 {a.name}" for a in payload.attachments)]), sources_json="[]", mode="user")
    db.add(user_msg)

    result = await answer_scholarship_question(
        db=db,
        question=payload.question.strip(),
        profile=profile,
        docs=docs,
        scholarship_id=payload.scholarship_id,
        history=[(m.role, m.content) for m in recent],
        attachments=payload.attachments,
        institute_deadlines=deadlines_for_student(db, user),
    )

    ai_msg = AssistantMessage(
        user_id=user.id,
        role="assistant",
        content=result["answer"],
        sources_json=json.dumps(result["sources"]),
        mode=result["mode"],
    )
    db.add(ai_msg)
    db.commit()
    db.refresh(ai_msg)

    return {
        "id": ai_msg.id,
        "role": "assistant",
        "content": ai_msg.content,
        "sources": result["sources"],
        "mode": result["mode"],
        "created_at": ai_msg.created_at.isoformat() if ai_msg.created_at else None,
    }


@router.delete("/history")
def clear_history(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.query(AssistantMessage).filter(AssistantMessage.user_id == user.id).delete()
    db.commit()
    return {"cleared": True}

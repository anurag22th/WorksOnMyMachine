from __future__ import annotations

import json
import re
from typing import Any, Optional

import httpx
from sqlalchemy.orm import Session

from backend.config import settings
from backend.models import Scholarship, StudentDocument, StudentProfile
from backend.services.eligibility import evaluate_eligibility


STOP_WORDS = {
    "the", "and", "for", "with", "that", "this", "what", "which", "how", "can", "are", "you",
    "your", "about", "from", "have", "need", "does", "will", "should", "into", "tell", "give",
    "explain", "help", "please", "scholarship", "scholarships", "me", "my", "is", "in", "on", "to", "a", "an", "of",
}


def _tokenize(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if len(w) > 2 and w not in STOP_WORDS}


def retrieve_relevant_scholarships(
    db: Session,
    question: str,
    scholarship_id: Optional[int] = None,
    limit: int = 3,
) -> list[Scholarship]:
    if scholarship_id:
        sch = db.query(Scholarship).filter(Scholarship.id == scholarship_id, Scholarship.status == "published").first()
        if sch:
            return [sch]

    all_sch = db.query(Scholarship).filter(Scholarship.status == "published").all()
    q_tokens = _tokenize(question)
    if not q_tokens:
        return all_sch[:limit]

    scored: list[tuple[int, Scholarship]] = []
    for s in all_sch:
        corpus = " ".join([
            s.name,
            s.provider,
            s.category,
            s.state,
            s.education_level,
            s.description,
            s.benefits or "",
            s.application_instructions or "",
        ])
        tokens = _tokenize(corpus)
        overlap = len(q_tokens & tokens)
        if s.name.lower() in question.lower():
            overlap += 10
        if overlap > 0:
            scored.append((overlap, s))

    scored.sort(key=lambda x: x[0], reverse=True)
    if not scored:
        return all_sch[:limit]
    return [s for _, s in scored[:limit]]


def _build_local_grounded_answer(
    question: str,
    scholarships: list[Scholarship],
    profile: Optional[StudentProfile],
    docs: list[StudentDocument],
) -> tuple[str, list[dict[str, Any]]]:
    q_low = question.lower()
    sources: list[dict[str, Any]] = []

    if not scholarships:
        return (
            "I could not find published scholarship records in the database matching your question. "
            "Please check the Discover Scholarships page or verify requirements directly on the official government portal.",
            [],
        )

    doc_categories = {d.category.lower() for d in docs}
    parts: list[str] = []

    # Check intent
    asking_docs = any(w in q_low for w in ["document", "certificate", "upload", "proof", "marksheet", "income", "domicile"])
    asking_elig = any(w in q_low for w in ["eligib", "qualify", "criteria", "income", "marks", "match", "fit"])
    asking_steps = any(w in q_low for w in ["step", "apply", "submit", "portal", "how to", "process", "deadline", "date"])

    primary = scholarships[0]
    for s in scholarships:
        sources.append({
            "scholarship_id": s.id,
            "name": s.name,
            "source_name": s.source_name,
            "official_url": s.official_url,
            "last_verified_at": s.last_verified_at,
            "verification_status": s.verification_status,
        })

    if asking_docs:
        parts.append(f"**Required documents for {primary.name}** (and general preparation):")
        if primary.required_documents:
            missing_list = []
            have_list = []
            for rd in primary.required_documents:
                req_label = "Mandatory" if rd.is_mandatory else "If applicable"
                line = f"- **{rd.label}** ({req_label}, {rd.accepted_formats}, max {rd.max_size_mb} MB)"
                if rd.document_type.lower() in doc_categories:
                    have_list.append(line + " — *found in your Document Vault*")
                else:
                    missing_list.append(line + " — *not yet uploaded*")
            parts.extend(have_list + missing_list)
        else:
            parts.append("No structured document list is stored for this scholarship yet. Check the official portal guidelines.")
        parts.append("\nOnly upload certificates that apply to your scholarship criteria. Use **My Documents** to keep them organized.")

    elif asking_elig:
        eval_res = evaluate_eligibility(primary, profile)
        parts.append(
            f"**Rule-based eligibility summary for {primary.name}** (never decided by AI alone):\n"
            f"- Preliminary engine status: **{eval_res['status']}** ({eval_res['match_score']}% of rules matched)\n"
            f"- Explanation: {eval_res['summary']}"
        )
        if eval_res["matched"]:
            parts.append("\n**Matched criteria:**")
            for m in eval_res["matched"]:
                parts.append(f"- {m['label']} (your profile: {m['actual']})")
        if eval_res["missing"]:
            parts.append("\n**Missing information (not treated as ineligible):**")
            for m in eval_res["missing"]:
                parts.append(f"- {m['label']} (needed to evaluate {m['field_label']})")
        if eval_res["not_matched"]:
            parts.append("\n**Not matched:**")
            for m in eval_res["not_matched"]:
                parts.append(f"- {m['label']} (expected {m['expected']}, profile shows {m['actual']})")
        parts.append(f"\nVerify official rules at: {primary.official_url}")

    elif asking_steps:
        parts.append(f"**How to prepare for {primary.name}:**")
        parts.append(f"- Provider: {primary.provider}")
        parts.append(f"- Reference deadline: {primary.application_end_date or 'Check official portal'}")
        parts.append(f"- Official portal: {primary.official_url}")
        if primary.application_instructions:
            parts.append(f"\n**Instructions:** {primary.application_instructions}")
        parts.append(
            "\n**Recommended steps in ScholarOne:**\n"
            "1. Complete your reusable Student Profile.\n"
            "2. Run the rule-based Eligibility Check.\n"
            "3. Upload required documents in your Document Vault.\n"
            "4. Complete the Application Readiness checklist and click **Continue to Official Portal**.\n"
            "5. Submit on the official portal and record your reference number in **My Applications**."
        )
    else:
        parts.append(f"Based on ScholarOne's stored records, here are the most relevant opportunities:")
        for s in scholarships:
            parts.append(
                f"\n**{s.name}** ({s.provider})\n"
                f"- Category: {s.category} · Level: {s.education_level} · Region: {s.state}\n"
                f"- Award: {s.award_amount_display} · Deadline: {s.application_end_date or 'Check official portal'}\n"
                f"- Summary: {s.description[:240]}{'...' if len(s.description) > 240 else ''}\n"
                f"- Official source: {s.official_url} (last verified: {s.last_verified_at or 'pending'})"
            )

    parts.append(
        "\n_Note: No external LLM API key is configured, so this response was generated locally using ScholarOne's grounded database and rule-based engine. "
        "Always confirm final rules and deadlines on the official portal._"
    )
    return "\n".join(parts), sources


async def answer_scholarship_question(
    db: Session,
    question: str,
    profile: Optional[StudentProfile],
    docs: list[StudentDocument],
    scholarship_id: Optional[int] = None,
) -> dict[str, Any]:
    scholarships = retrieve_relevant_scholarships(db, question, scholarship_id=scholarship_id, limit=3)

    if not settings.GEMINI_API_KEY:
        answer, sources = _build_local_grounded_answer(question, scholarships, profile, docs)
        return {"answer": answer, "sources": sources, "mode": "local_grounded"}

    # Build sanitized context (NO sensitive fields: no Aadhaar, no bank details, no address, no phone, no email)
    sanitized_profile = {
        "education_level": profile.education_level if profile else None,
        "state": profile.state if profile else None,
        "category": profile.category if profile else None,
        "marks_percentage": profile.marks_percentage if profile else None,
        "family_income_range": profile.family_income_range if profile else None,
    }
    context_items = []
    sources = []
    for s in scholarships:
        sources.append({
            "scholarship_id": s.id,
            "name": s.name,
            "source_name": s.source_name,
            "official_url": s.official_url,
            "last_verified_at": s.last_verified_at,
            "verification_status": s.verification_status,
        })
        context_items.append({
            "name": s.name,
            "provider": s.provider,
            "category": s.category,
            "state": s.state,
            "education_level": s.education_level,
            "award": s.award_amount_display,
            "deadline": s.application_end_date,
            "official_url": s.official_url,
            "description": s.description,
            "benefits": s.benefits,
            "instructions": s.application_instructions,
            "required_documents": [rd.label for rd in s.required_documents],
            "eligibility_rules": [r.label for r in s.eligibility_rules],
        })

    system_prompt = (
        "You are ScholarOne's scholarship assistant. Answer strictly using the provided grounded scholarship JSON. "
        "Do NOT invent eligibility rules, award amounts, deadlines, or URLs. "
        "Never make a final eligibility determination—always direct students to ScholarOne's rule-based checker and the official portal. "
        "If information is unavailable, say so clearly."
    )
    user_payload = (
        f"Student non-sensitive summary: {json.dumps(sanitized_profile)}\n"
        f"Grounded scholarship records: {json.dumps(context_items)}\n"
        f"Question: {question}"
    )

    try:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.GEMINI_MODEL}:generateContent"
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                url,
                params={"key": settings.GEMINI_API_KEY},
                json={
                    "systemInstruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"role": "user", "parts": [{"text": user_payload}]}],
                    "generationConfig": {"temperature": 0.2, "maxOutputTokens": 600},
                },
            )
            resp.raise_for_status()
            data = resp.json()
            text = (
                data.get("candidates", [{}])[0]
                .get("content", {})
                .get("parts", [{}])[0]
                .get("text", "")
                .strip()
            )
            if text:
                return {"answer": text, "sources": sources, "mode": "gemini_grounded"}
    except Exception:
        # Graceful fallback when external AI fails or times out
        pass

    answer, sources = _build_local_grounded_answer(question, scholarships, profile, docs)
    return {
        "answer": answer + "\n\n_(External AI endpoint was unreachable; answered from local grounded records.)_",
        "sources": sources,
        "mode": "local_grounded",
    }

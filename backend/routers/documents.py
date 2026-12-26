from __future__ import annotations

import uuid
from datetime import date
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from backend.config import settings
from backend.database import get_db
from backend.models import StudentDocument, User
from backend.security import get_current_user, log_audit, sanitize_filename

router = APIRouter(prefix="/api/documents", tags=["Document Vault"])

ALLOWED_EXTENSIONS = {".pdf", ".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_MIME_TYPES = {
    "application/pdf",
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
}

DOCUMENT_CATEGORIES = [
    {"key": "marksheet", "label": "Marksheet / Academic Transcript"},
    {"key": "income_certificate", "label": "Income Certificate"},
    {"key": "category_certificate", "label": "Caste / Category Certificate"},
    {"key": "domicile", "label": "Domicile Certificate"},
    {"key": "identity", "label": "Identity Proof (where required)"},
    {"key": "bonafide", "label": "Bonafide / Admission Certificate"},
    {"key": "bank_passbook", "label": "Bank Document / Passbook"},
    {"key": "disability_certificate", "label": "Disability Certificate (voluntary)"},
    {"key": "photograph", "label": "Passport-size Photograph"},
    {"key": "signature", "label": "Scanned Signature"},
    {"key": "submission_proof", "label": "Application Submission Proof"},
    {"key": "other", "label": "Other Supporting Document"},
]


def _compute_doc_status(expiry_date: Optional[str]) -> str:
    if not expiry_date:
        return "available"
    try:
        exp = date.fromisoformat(expiry_date)
    except ValueError:
        return "available"
    days = (exp - date.today()).days
    if days < 0:
        return "expired"
    if days <= 30:
        return "expiring_soon"
    return "available"


def _serialize_doc(d: StudentDocument) -> dict:
    computed_status = _compute_doc_status(d.expiry_date)
    return {
        "id": d.id,
        "category": d.category,
        "title": d.title,
        "original_filename": d.original_filename,
        "mime_type": d.mime_type,
        "size_bytes": d.size_bytes,
        "expiry_date": d.expiry_date,
        "status": computed_status,
        "notes": d.notes,
        "version": d.version,
        "uploaded_at": d.uploaded_at.isoformat() if d.uploaded_at else None,
        "updated_at": d.updated_at.isoformat() if d.updated_at else None,
        "preview_supported": d.mime_type in ("application/pdf", "image/jpeg", "image/png", "image/webp"),
    }


def _safe_doc_path(stored_filename: str) -> Path:
    resolved = (settings.UPLOAD_DIR / stored_filename).resolve()
    if settings.UPLOAD_DIR.resolve() not in resolved.parents:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid file path.")
    return resolved


@router.get("/categories")
def list_categories():
    return {"categories": DOCUMENT_CATEGORIES}


@router.get("")
def list_documents(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    docs = (
        db.query(StudentDocument)
        .filter(StudentDocument.user_id == user.id)
        .order_by(StudentDocument.uploaded_at.desc())
        .all()
    )
    return {"items": [_serialize_doc(d) for d in docs], "total": len(docs)}


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    category: str = Form(...),
    title: str = Form(...),
    expiry_date: Optional[str] = Form(default=None),
    notes: Optional[str] = Form(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    orig_name = sanitize_filename(file.filename or "document")
    ext = Path(orig_name).suffix.lower()
    content_type = (file.content_type or "").lower()

    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{ext}'. Allowed: PDF, JPG, PNG, WEBP.",
        )
    if content_type and content_type not in ALLOWED_MIME_TYPES and content_type != "application/octet-stream":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid MIME type. Only PDF and image files are accepted.",
        )

    raw_bytes = await file.read()
    max_bytes = settings.MAX_UPLOAD_MB * 1024 * 1024
    if not raw_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if len(raw_bytes) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File exceeds the {settings.MAX_UPLOAD_MB} MB size limit.",
        )

    # Lightweight magic-bytes verification for PDF / JPEG / PNG / WEBP
    if ext == ".pdf" and not raw_bytes.startswith(b"%PDF"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File content does not match a valid PDF.")
    if ext in (".jpg", ".jpeg") and not raw_bytes.startswith(b"\xff\xd8\xff"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File content does not match a valid JPEG image.")
    if ext == ".png" and not raw_bytes.startswith(b"\x89PNG"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File content does not match a valid PNG image.")

    stored_name = f"u{user.id}_{uuid.uuid4().hex}{ext}"
    target_path = _safe_doc_path(stored_name)
    target_path.write_bytes(raw_bytes)

    doc_status = _compute_doc_status(expiry_date)
    mime_map = {
        ".pdf": "application/pdf",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
    }
    doc = StudentDocument(
        user_id=user.id,
        category=category.strip().lower(),
        title=title.strip()[:200],
        original_filename=orig_name,
        stored_filename=stored_name,
        mime_type=mime_map.get(ext, "application/octet-stream"),
        size_bytes=len(raw_bytes),
        expiry_date=expiry_date.strip() if expiry_date else None,
        status=doc_status,
        notes=notes.strip() if notes else None,
        version=1,
    )
    db.add(doc)
    db.flush()
    log_audit(db, user.id, "document.upload", "student_document", doc.id, {"category": doc.category, "size": doc.size_bytes})
    db.commit()
    db.refresh(doc)
    return _serialize_doc(doc)


@router.get("/{document_id}")
def get_document_metadata(
    document_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = db.query(StudentDocument).filter(StudentDocument.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    if doc.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied to private document.")
    return _serialize_doc(doc)


@router.get("/{document_id}/file")
def download_or_preview_document(
    document_id: int,
    download: bool = False,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = db.query(StudentDocument).filter(StudentDocument.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    if doc.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied to private document.")
    file_path = _safe_doc_path(doc.stored_filename)
    if not file_path.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Stored file is missing on server.")

    disposition = "attachment" if download else "inline"
    return FileResponse(
        path=str(file_path),
        media_type=doc.mime_type,
        filename=doc.original_filename,
        headers={"Content-Disposition": f'{disposition}; filename="{doc.original_filename}"'},
    )


@router.put("/{document_id}/replace")
async def replace_document(
    document_id: int,
    file: UploadFile = File(...),
    expiry_date: Optional[str] = Form(default=None),
    notes: Optional[str] = Form(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = db.query(StudentDocument).filter(StudentDocument.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    if doc.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied to private document.")

    orig_name = sanitize_filename(file.filename or "document")
    ext = Path(orig_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unsupported file type. Allowed: PDF, JPG, PNG, WEBP.")

    raw_bytes = await file.read()
    if not raw_bytes or len(raw_bytes) > settings.MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"File must be non-empty and under {settings.MAX_UPLOAD_MB} MB.")

    old_path = _safe_doc_path(doc.stored_filename)
    new_stored = f"u{user.id}_{uuid.uuid4().hex}{ext}"
    new_path = _safe_doc_path(new_stored)
    new_path.write_bytes(raw_bytes)

    doc.stored_filename = new_stored
    doc.original_filename = orig_name
    doc.size_bytes = len(raw_bytes)
    doc.version += 1
    if expiry_date is not None:
        doc.expiry_date = expiry_date.strip() or None
    if notes is not None:
        doc.notes = notes.strip() or None
    doc.status = _compute_doc_status(doc.expiry_date)
    log_audit(db, user.id, "document.replace", "student_document", doc.id, {"version": doc.version})
    db.commit()
    db.refresh(doc)

    if old_path.exists():
        try:
            old_path.unlink()
        except OSError:
            pass

    return _serialize_doc(doc)


@router.delete("/{document_id}")
def delete_document(
    document_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = db.query(StudentDocument).filter(StudentDocument.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    if doc.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied to private document.")

    path = _safe_doc_path(doc.stored_filename)
    log_audit(db, user.id, "document.delete", "student_document", doc.id, {"category": doc.category})
    db.delete(doc)
    db.commit()

    if path.exists():
        try:
            path.unlink()
        except OSError:
            pass
    return {"deleted": True, "id": document_id}

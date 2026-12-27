from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy import text

from backend.config import settings
from backend.database import SessionLocal, init_db
from backend.routers import (
    admin,
    applications,
    assistant,
    auth,
    calendar,
    deadlines,
    developer,
    documents,
    eligibility,
    notifications,
    reviews,
    scholarships,
    student,
)
from backend.seed import seed_database


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description=(
        "ScholarOne — AI-Powered Scholarship Discovery & Application Readiness Platform.\n\n"
        "Core promise: *One Student Profile. Multiple Opportunities. Clear Next Steps.*\n\n"
        "**Transparency Notice:** Internal APIs are live and database-backed. External government portal adapters "
        "(NSP, MahaDBT) operate in clearly labelled sandbox mode until official authorization is configured."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, _exc: Exception):
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected server error occurred. Please try again."},
    )


@app.get("/", include_in_schema=False)
def root():
    return RedirectResponse(url="/docs")


@app.get("/api/health", tags=["Health"])
def health_check():
    db_ok = True
    try:
        db = SessionLocal()
        db.execute(text("SELECT 1"))
        db.close()
    except Exception:
        db_ok = False
    return {
        "status": "ok" if db_ok else "degraded",
        "service": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "database": "connected" if db_ok else "error",
        "environment": settings.APP_ENV,
        "ai_mode": "gemini_grounded" if settings.GEMINI_API_KEY else "local_grounded",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


app.include_router(auth.router)
app.include_router(scholarships.router)
app.include_router(student.router)
app.include_router(eligibility.router)
app.include_router(documents.router)
app.include_router(applications.router)
app.include_router(notifications.router)
app.include_router(calendar.router)
app.include_router(assistant.router)
app.include_router(admin.router)
app.include_router(deadlines.router)
app.include_router(reviews.router)
app.include_router(developer.router)

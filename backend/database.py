from __future__ import annotations

from datetime import datetime, timezone
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from backend.config import settings

is_sqlite = settings.DATABASE_URL.startswith("sqlite")

engine = create_engine(
    settings.DATABASE_URL,
    connect_args={"check_same_thread": False} if is_sqlite else {},
    future=True,
)


if is_sqlite:
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()


SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Create tables and record schema migration version."""
    from backend import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    with engine.begin() as conn:
        exists = conn.execute(
            text(
                "SELECT version FROM schema_migrations WHERE version = :v"
            ),
            {"v": "2026_12_26_001_initial_schema"},
        ).first()
        if not exists:
            conn.execute(
                text(
                    "INSERT INTO schema_migrations (version, description, applied_at) "
                    "VALUES (:v, :d, :t)"
                ),
                {
                    "v": "2026_12_26_001_initial_schema",
                    "d": "Initial normalized ScholarOne schema with RBAC, eligibility rules, vault, applications, notifications, calendar, integrations, and audit logs",
                    "t": datetime.now(timezone.utc).isoformat(),
                },
            )

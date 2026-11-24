"""Database engine, session factory and the FastAPI get_db dependency."""

from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from backend.config import get_settings


def make_engine(url: str) -> Engine:
    return create_engine(
        url,
        pool_pre_ping=True,  # drop dead connections (e.g. after the database restarts)
        pool_size=10,
        max_overflow=20,
        # Fail fast with a clear error when the database is not running.
        connect_args={"connect_timeout": 5},
    )


engine = make_engine(str(get_settings().database_url))

SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    """One session per request. Services commit explicitly; anything left open is rolled back."""
    db = SessionLocal()
    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()

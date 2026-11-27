"""Database engine, session factory and the FastAPI get_db dependency."""

from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from backend.config import get_settings


def make_engine(url: str, pool_size: int = 20, max_overflow: int = 0) -> Engine:
    return create_engine(
        url,
        pool_pre_ping=True,  # drop dead connections (e.g. after the database restarts)
        # Error messages (and so server logs) never include the bound values of a statement,
        # which can be emails, names or password hashes.
        hide_parameters=True,
        pool_size=pool_size,
        max_overflow=max_overflow,
        # Fail fast with a clear error when the database is not running.
        connect_args={"connect_timeout": 5},
    )


_settings = get_settings()
engine = make_engine(str(_settings.database_url), _settings.db_pool_size, _settings.db_max_overflow)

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

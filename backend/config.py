"""Application settings, read from backend/.env (never committed) and the environment."""

import os
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, PostgresDsn, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    env: Literal["development", "test", "production"] = "development"

    database_url: PostgresDsn
    test_database_url: PostgresDsn | None = None

    @field_validator("database_url", "test_database_url", mode="before")
    @classmethod
    def _psycopg_driver(cls, value: object) -> object:
        """Accept the plain URLs hosting providers give (postgres://, postgresql://) and use
        the psycopg 3 driver for them."""
        if isinstance(value, str):
            for prefix in ("postgres://", "postgresql://"):
                if value.startswith(prefix):
                    return "postgresql+psycopg://" + value[len(prefix) :]
        return value

    # JWT signing key (HS256). Must be long and random.
    secret_key: str = Field(min_length=32)
    jwt_algorithm: Literal["HS256"] = "HS256"
    # Session lifetime; refreshed on activity (NFR-13: logout after 15 minutes idle).
    access_token_minutes: int = Field(default=15, ge=1, le=60)
    # A token older than this is re-issued on the next request (sliding session).
    token_refresh_after_seconds: int = Field(default=60, ge=0)
    # Database connections per server process. Requests beyond this wait in line
    # (ConcurrencyLimitMiddleware) instead of blocking worker threads (NFR-04). The pool keeps
    # its connections open; overflow connections are closed after every use, which under
    # sustained load means constant reconnecting (measured: connection timeouts), so the
    # default has none. Keep (workers x total) below PostgreSQL's max_connections (100).
    db_pool_size: int = Field(default=20, ge=1, le=100)
    db_max_overflow: int = Field(default=0, ge=0, le=100)

    @property
    def db_max_connections(self) -> int:
        return self.db_pool_size + self.db_max_overflow

    # Login attempts per IP address (project security rule: 5 per minute).
    login_rate_limit: str = "5/minute"

    # Timetable generation (NFR-02: within 60 seconds). CP-SAT stops after this many seconds
    # and returns the best timetable found so far.
    scheduler_time_limit_seconds: float = Field(default=30.0, gt=0, le=55)
    scheduler_workers: int | None = Field(default=None, ge=1, le=32)

    # Cookie names. The frontend reads csrf_token (not httpOnly) and sends it as X-CSRF-Token.
    session_cookie_name: str = "chronos_session"
    csrf_cookie_name: str = "csrf_token"

    # Only this origin may call the API from a browser (CORS). On Render the public address of
    # the service is used automatically (the app and the API then share one origin).
    frontend_origin: str = Field(
        default_factory=lambda: os.environ.get("RENDER_EXTERNAL_URL", "http://localhost:5173")
    )
    # Cookies are sent only over HTTPS when true. Must be true in production.
    cookie_secure: bool = True

    @field_validator("frontend_origin")
    @classmethod
    def _no_wildcard_origin(cls, value: str) -> str:
        value = value.rstrip("/")
        if value == "*" or not value.startswith(("http://", "https://")):
            raise ValueError("FRONTEND_ORIGIN must be a full http(s) origin, never '*'")
        return value

    # Folder with the built React app (frontend/dist). When set, the API also serves the web
    # app, so the whole site runs from one address (used by the Docker image).
    frontend_dist: Path | None = None

    # Public showcase: demo accounts share DEMO_PASSWORD and are listed on the sign-in page,
    # and the demo data can be reset. Never enable this for real data.
    demo_mode: bool = False
    demo_password: str | None = Field(default=None, repr=False)

    @model_validator(mode="after")
    def _demo_needs_password(self) -> "Settings":
        if self.demo_mode:
            from backend.core.passwords import is_strong_password

            if not self.demo_password or not is_strong_password(self.demo_password):
                raise ValueError(
                    "DEMO_MODE needs DEMO_PASSWORD: at least 8 characters with an uppercase "
                    "letter, a lowercase letter and a number"
                )
        return self

    @property
    def is_development(self) -> bool:
        return self.env == "development"

    @property
    def is_production(self) -> bool:
        return self.env == "production"


@lru_cache
def get_settings() -> Settings:
    settings = Settings()  # type: ignore[call-arg]  # values come from the environment
    if settings.is_production and not settings.cookie_secure:
        raise RuntimeError("COOKIE_SECURE must be true in production")
    return settings

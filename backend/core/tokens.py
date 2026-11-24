"""Session tokens: short-lived JWTs (HS256) that live only in an httpOnly cookie."""

import hashlib
import hmac
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import jwt

from backend.config import Settings

TOKEN_TYPE = "session"  # noqa: S105 - the JWT "typ" claim, not a password
# Small tolerance for clock differences between servers.
LEEWAY_SECONDS = 5


@dataclass(frozen=True)
class SessionClaims:
    user_id: int
    session_version: int
    csrf_hash: str
    # "Keep me signed in": the cookie survives a browser restart (still 15 minutes idle).
    persistent: bool
    issued_at: datetime
    expires_at: datetime


class InvalidTokenError(Exception):
    """The token is missing, expired, tampered with or otherwise unusable."""


def new_csrf_token() -> str:
    return secrets.token_urlsafe(32)


def csrf_hash(csrf_token: str) -> str:
    """The session token stores only a hash of the CSRF token (binds the two cookies)."""
    return hashlib.sha256(csrf_token.encode()).hexdigest()


def csrf_matches(csrf_token: str, expected_hash: str) -> bool:
    return hmac.compare_digest(csrf_hash(csrf_token), expected_hash)


def create_session_token(
    settings: Settings,
    *,
    user_id: int,
    session_version: int,
    csrf_token: str,
    persistent: bool = False,
    now: datetime | None = None,
) -> str:
    issued = now or datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "ver": session_version,
        "csrf": csrf_hash(csrf_token),
        "rem": persistent,
        "typ": TOKEN_TYPE,
        "iat": int(issued.timestamp()),
        "exp": int((issued + timedelta(minutes=settings.access_token_minutes)).timestamp()),
    }
    return jwt.encode(payload, settings.secret_key, algorithm=settings.jwt_algorithm)


def decode_session_token(settings: Settings, token: str) -> SessionClaims:
    try:
        payload = jwt.decode(
            token,
            settings.secret_key,
            algorithms=[settings.jwt_algorithm],  # never accept "none" or another algorithm
            options={"require": ["sub", "ver", "csrf", "typ", "iat", "exp"]},
            leeway=LEEWAY_SECONDS,
        )
        if payload["typ"] != TOKEN_TYPE:
            raise InvalidTokenError
        return SessionClaims(
            user_id=int(payload["sub"]),
            session_version=int(payload["ver"]),
            csrf_hash=str(payload["csrf"]),
            persistent=bool(payload.get("rem", False)),
            issued_at=datetime.fromtimestamp(int(payload["iat"]), UTC),
            expires_at=datetime.fromtimestamp(int(payload["exp"]), UTC),
        )
    except (jwt.PyJWTError, KeyError, TypeError, ValueError) as error:
        raise InvalidTokenError from error

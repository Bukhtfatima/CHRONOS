"""Shared dependencies: database session, settings, current user, CSRF, roles, departments.

Every protected route depends on get_current_user (directly or via require_role). The frontend
hiding pages is not security; these checks are.
"""

from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from backend.app.models import Role, User
from backend.config import Settings
from backend.core.session_refresh import STATE_KEY, SessionRefresh
from backend.core.tokens import (
    InvalidTokenError,
    SessionClaims,
    create_session_token,
    csrf_matches,
    decode_session_token,
    new_csrf_token,
)
from backend.db.session import get_db

NOT_AUTHENTICATED = "Your session has ended. Please sign in again."
CSRF_FAILED = "The request could not be verified. Please reload the page and try again."
FORBIDDEN = "You do not have permission to do that."

UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def get_settings_dep(request: Request) -> Settings:
    """The settings the running app was created with (tests pass their own)."""
    return request.app.state.settings


DbSession = Annotated[Session, Depends(get_db)]
AppSettings = Annotated[Settings, Depends(get_settings_dep)]


def _unauthorized() -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=NOT_AUTHENTICATED)


def read_session(request: Request, settings: Settings) -> SessionClaims:
    token = request.cookies.get(settings.session_cookie_name)
    if not token:
        raise _unauthorized()
    try:
        return decode_session_token(settings, token)
    except InvalidTokenError:
        raise _unauthorized() from None


def verify_csrf(request: Request, settings: Settings, claims: SessionClaims) -> None:
    """Double-submit check: header == cookie, and the cookie belongs to this session token."""
    header = request.headers.get("X-CSRF-Token", "")
    cookie = request.cookies.get(settings.csrf_cookie_name, "")
    if not header or header != cookie or not csrf_matches(header, claims.csrf_hash):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=CSRF_FAILED)


def _schedule_refresh(
    request: Request, settings: Settings, claims: SessionClaims, user: User
) -> None:
    """Sliding session: re-issue the token after some activity, keeping the same CSRF token."""
    age = datetime.now(UTC) - claims.issued_at
    if age < timedelta(seconds=settings.token_refresh_after_seconds):
        return
    csrf_token = request.cookies.get(settings.csrf_cookie_name, "")
    if not csrf_token or not csrf_matches(csrf_token, claims.csrf_hash):
        csrf_token = new_csrf_token()
    session_token = create_session_token(
        settings,
        user_id=user.user_id,
        session_version=user.session_version,
        csrf_token=csrf_token,
        persistent=claims.persistent,
    )
    setattr(
        request.state,
        STATE_KEY,
        SessionRefresh(
            session_token=session_token, csrf_token=csrf_token, persistent=claims.persistent
        ),
    )


def get_current_user(request: Request, db: DbSession, settings: AppSettings) -> User:
    claims = read_session(request, settings)
    user = db.get(User, claims.user_id)
    # Deactivated accounts and tokens from before a logout or password change are refused.
    if user is None or not user.is_active or user.session_version != claims.session_version:
        raise _unauthorized()
    if request.method in UNSAFE_METHODS:
        verify_csrf(request, settings, claims)
    _schedule_refresh(request, settings, claims, user)
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_role(*roles: Role) -> Callable[[User], User]:
    """Dependency factory: `user: User = Depends(require_role(Role.DEPARTMENT_HEAD))`."""
    allowed = frozenset(roles)

    def checker(user: CurrentUser) -> User:
        if user.role not in allowed:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=FORBIDDEN)
        return user

    return checker


def ensure_department_access(user: User, department_id: int) -> None:
    """Administrators manage every department; everyone else only their own (project RBAC rule)."""
    if user.role is Role.ADMINISTRATOR:
        return
    if user.department_id is None or user.department_id != department_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=FORBIDDEN)


def require_same_department(param: str = "department_id") -> Callable[[Request, User], User]:
    """Dependency factory for routes with a department id in the path or query string."""

    def checker(request: Request, user: CurrentUser) -> User:
        raw = request.path_params.get(param, request.query_params.get(param))
        try:
            department_id = int(raw)  # type: ignore[arg-type]
        except (TypeError, ValueError):
            raise HTTPException(status_code=422, detail="A valid department is required.") from None
        ensure_department_access(user, department_id)
        return user

    return checker

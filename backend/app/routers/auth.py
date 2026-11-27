"""/api/auth – login, logout, current user and first-run setup (FR-01 – FR-05)."""

from fastapi import APIRouter, HTTPException, Request, Response, status

from backend.api.deps import AppSettings, CurrentUser, DbSession, verify_csrf
from backend.app.models import User
from backend.app.schemas.auth import (
    DemoAccount,
    DemoInfo,
    LoginRequest,
    SetupRequest,
    SetupStatus,
    UserOut,
)
from backend.config import get_settings
from backend.core.cookies import clear_session_cookies
from backend.core.rate_limit import limiter
from backend.core.tokens import InvalidTokenError, decode_session_token
from backend.services import auth as auth_service

router = APIRouter(prefix="/auth", tags=["auth"])

# One message for unknown email, wrong password and deactivated account (no account probing).
INVALID_LOGIN = "Incorrect email or password."


def _login_limit() -> str:
    return get_settings().login_rate_limit


@router.post("/login", response_model=UserOut)
@limiter.limit(_login_limit)
def login(
    request: Request, response: Response, body: LoginRequest, db: DbSession, settings: AppSettings
) -> UserOut:
    user = auth_service.authenticate(db, body.email, body.password)
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=INVALID_LOGIN)
    auth_service.start_session(response, settings, user, persistent=body.remember_me)
    return auth_service.user_out(user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(request: Request, db: DbSession, settings: AppSettings) -> Response:
    """Always clears the cookies. With a valid session (and CSRF header) every token of the
    user is also invalidated on the server."""
    token = request.cookies.get(settings.session_cookie_name)
    if token:
        try:
            claims = decode_session_token(settings, token)
            user = db.get(User, claims.user_id)
            if user is not None and user.session_version == claims.session_version:
                verify_csrf(request, settings, claims)
                auth_service.end_all_sessions(db, user)
        except (InvalidTokenError, HTTPException):
            pass  # an expired or unverifiable session simply gets its cookies removed
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_session_cookies(response, settings)
    return response


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> UserOut:
    return auth_service.user_out(user)


@router.get("/setup", response_model=SetupStatus)
def setup_status(db: DbSession, settings: AppSettings) -> SetupStatus:
    """Public: tells the login page whether the first administrator still has to be created,
    and in demo mode (public showcase only) which demo logins to offer."""
    demo = None
    if settings.demo_mode and settings.demo_password:
        from backend.scripts.demo import DEMO_ACCOUNTS

        demo = DemoInfo(
            password=settings.demo_password,
            accounts=[DemoAccount(role=r, name=n, email=e) for r, n, e in DEMO_ACCOUNTS],
        )
    return SetupStatus(needs_setup=auth_service.setup_needed(db), demo=demo)


@router.post("/setup", response_model=UserOut, status_code=status.HTTP_201_CREATED)
@limiter.limit(_login_limit)
def setup(
    request: Request, response: Response, body: SetupRequest, db: DbSession, settings: AppSettings
) -> UserOut:
    """First-run setup: creates the first Administrator and signs them in. Closed for good as
    soon as any account exists."""
    try:
        user = auth_service.create_first_admin(
            db, name=body.name, email=body.email, password=body.password
        )
    except auth_service.SetupClosedError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="CHRONOS is already set up."
        ) from None
    auth_service.start_session(response, settings, user, persistent=False)
    return auth_service.user_out(user)

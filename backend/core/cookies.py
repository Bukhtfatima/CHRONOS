"""Setting and clearing the session and CSRF cookies."""

from starlette.responses import Response

from backend.config import Settings

# The session cookie is only ever needed by the API.
SESSION_COOKIE_PATH = "/api"
# The CSRF cookie must be readable by the frontend's JavaScript on every page.
CSRF_COOKIE_PATH = "/"


def set_session_cookies(
    response: Response,
    settings: Settings,
    *,
    session_token: str,
    csrf_token: str,
    persistent: bool,
) -> None:
    """httpOnly session cookie + readable CSRF cookie, both Secure and SameSite=Strict.

    `persistent` ("Keep me signed in") only lets the cookie survive a browser restart; the
    session still ends after 15 minutes without activity (NFR-13).
    """
    max_age = settings.access_token_minutes * 60 if persistent else None
    response.set_cookie(
        settings.session_cookie_name,
        session_token,
        max_age=max_age,
        path=SESSION_COOKIE_PATH,
        secure=settings.cookie_secure,
        httponly=True,
        samesite="strict",
    )
    response.set_cookie(
        settings.csrf_cookie_name,
        csrf_token,
        max_age=max_age,
        path=CSRF_COOKIE_PATH,
        secure=settings.cookie_secure,
        httponly=False,  # the frontend reads it and echoes it in X-CSRF-Token
        samesite="strict",
    )


def clear_session_cookies(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        settings.session_cookie_name,
        path=SESSION_COOKIE_PATH,
        secure=settings.cookie_secure,
        httponly=True,
        samesite="strict",
    )
    response.delete_cookie(
        settings.csrf_cookie_name,
        path=CSRF_COOKIE_PATH,
        secure=settings.cookie_secure,
        httponly=False,
        samesite="strict",
    )


def sets_session_cookie(response: Response, settings: Settings) -> bool:
    """True when the response already sets (or clears) the session cookie."""
    prefix = f"{settings.session_cookie_name}=".encode()
    return any(
        name == b"set-cookie" and value.startswith(prefix) for name, value in response.raw_headers
    )

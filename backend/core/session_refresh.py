"""Sliding session: re-issues the session cookie after authenticated activity (NFR-13).

The auth dependency stores the new token on request.state; this middleware adds the cookie to
whatever response the route returns (JSON, file download, error), unless the route already set
or cleared the session cookie itself (login, logout).
"""

from dataclasses import dataclass

from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import Response

from backend.config import Settings
from backend.core.cookies import set_session_cookies, sets_session_cookie

STATE_KEY = "session_refresh"


@dataclass(frozen=True)
class SessionRefresh:
    session_token: str
    csrf_token: str
    persistent: bool


class SessionRefreshMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, *, settings: Settings) -> None:  # type: ignore[no-untyped-def]
        super().__init__(app)
        self.settings = settings

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        response = await call_next(request)
        refresh: SessionRefresh | None = getattr(request.state, STATE_KEY, None)
        # A 401 means the session is over; never extend it.
        if (
            refresh is not None
            and response.status_code != 401
            and not sets_session_cookie(response, self.settings)
        ):
            set_session_cookies(
                response,
                self.settings,
                session_token=refresh.session_token,
                csrf_token=refresh.csrf_token,
                persistent=refresh.persistent,
            )
        return response

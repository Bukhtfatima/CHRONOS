"""Security headers added to every response."""

from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import Response

# The API serves JSON and files only, so the policy can be very strict.
API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
# The React web app (served from the same address when FRONTEND_DIST is set): own scripts and
# styles only, no inline code; Inter comes from Google Fonts.
PAGE_CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; "
    "font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; "
    "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
)
# Swagger UI (development only) loads its assets from a CDN.
DOCS_CSP = (
    "default-src 'self'; img-src 'self' data: https://fastapi.tiangolo.com; "
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
    "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; frame-ancestors 'none'"
)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, *, hsts: bool, docs_path: str | None = None) -> None:  # type: ignore[no-untyped-def]
        super().__init__(app)
        self.hsts = hsts
        self.docs_path = docs_path

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        response = await call_next(request)
        headers = response.headers
        headers.setdefault("X-Content-Type-Options", "nosniff")
        headers.setdefault("X-Frame-Options", "DENY")
        headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
        headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        path = request.url.path
        is_docs = self.docs_path is not None and path.startswith(self.docs_path)
        is_api = path == "/api" or path.startswith("/api/")
        if is_docs:
            headers.setdefault("Content-Security-Policy", DOCS_CSP)
        elif is_api:
            headers.setdefault("Content-Security-Policy", API_CSP)
            # Personal data must not be cached by the browser or proxies.
            headers.setdefault("Cache-Control", "no-store")
        else:
            # Web app files: hashed assets never change; the page itself is always re-checked.
            headers.setdefault("Content-Security-Policy", PAGE_CSP)
            immutable = path.startswith("/assets/")
            headers.setdefault(
                "Cache-Control", "public, max-age=31536000, immutable" if immutable else "no-cache"
            )
        if self.hsts:
            headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        return response

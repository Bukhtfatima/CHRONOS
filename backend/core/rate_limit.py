"""Rate limiting with slowapi (login: 5 attempts per minute per IP address).

The in-memory storage is right for a single server process. With several workers or servers,
point `storage_uri` at Redis so the counters are shared.
"""

from fastapi import Request
from fastapi.responses import JSONResponse
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

TOO_MANY_REQUESTS = "Too many attempts. Please wait a minute and try again."

limiter = Limiter(key_func=get_remote_address, headers_enabled=False)


def rate_limit_exceeded_handler(request: Request, exc: Exception) -> JSONResponse:
    del request, exc  # the limit details are not shown to the client
    return JSONResponse(
        status_code=429, content={"detail": TOO_MANY_REQUESTS}, headers={"Retry-After": "60"}
    )


__all__ = ["RateLimitExceeded", "limiter", "rate_limit_exceeded_handler"]

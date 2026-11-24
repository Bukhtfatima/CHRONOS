"""Clean JSON errors. Stack traces, SQL, file paths and submitted values never reach the client."""

import logging
from http import HTTPStatus

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import Response

from backend.core.rate_limit import RateLimitExceeded, rate_limit_exceeded_handler
from backend.services.errors import ServiceError

logger = logging.getLogger("chronos.errors")

INTERNAL_ERROR = "Something went wrong. Please try again."
INVALID_REQUEST = "The request is not valid."


def _status_text(status_code: int) -> str:
    try:
        return HTTPStatus(status_code).phrase
    except ValueError:
        return "Error"


async def http_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, StarletteHTTPException):  # pragma: no cover - registered for it
        raise exc
    # Our own HTTPExceptions carry short, user-safe text; anything else gets the status phrase.
    detail = exc.detail if isinstance(exc.detail, str) else _status_text(exc.status_code)
    return JSONResponse(
        status_code=exc.status_code, content={"detail": detail}, headers=exc.headers
    )


async def validation_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, RequestValidationError):  # pragma: no cover - registered for it
        raise exc
    # Field names and messages only. Pydantic's "input" and "ctx" are dropped, so values such
    # as passwords are never echoed back.
    errors = [
        {
            "field": ".".join(str(part) for part in error.get("loc", ()) if part != "body"),
            "message": str(error.get("msg", "Invalid value")),
        }
        for error in exc.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": INVALID_REQUEST, "errors": errors})


async def service_error_handler(request: Request, exc: Exception) -> JSONResponse:
    """Domain errors from services carry short, user-safe messages."""
    if not isinstance(exc, ServiceError):  # pragma: no cover - registered for it
        raise exc
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail, **exc.extra})


class CatchAllErrorsMiddleware(BaseHTTPMiddleware):
    """Turns unexpected exceptions into a generic 500 *inside* the middleware stack, so the
    response still gets the security and CORS headers."""

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        try:
            return await call_next(request)
        except Exception:
            # Log the error type and route only: no request body, cookies or personal data.
            logger.exception("Unhandled error on %s %s", request.method, request.url.path)
            return JSONResponse(status_code=500, content={"detail": INTERNAL_ERROR})


def install_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(StarletteHTTPException, http_exception_handler)
    app.add_exception_handler(RequestValidationError, validation_exception_handler)
    app.add_exception_handler(RateLimitExceeded, rate_limit_exceeded_handler)
    app.add_exception_handler(ServiceError, service_error_handler)

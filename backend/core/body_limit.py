"""Rejects oversized request bodies before they are read or parsed.

Starlette parses a whole multipart upload before the route runs, so the size has to be checked
first, from the Content-Length header. Requests without a length (chunked) are counted while
streaming.
"""

from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

FILE_TOO_LARGE = "The file is larger than 10 MB."
REQUEST_TOO_LARGE = "The request is too large."
JSON_LIMIT = 1024 * 1024  # ordinary API requests
UPLOAD_LIMIT = 10 * 1024 * 1024 + 512 * 1024  # 10 MB file + multipart overhead
UPLOAD_PATHS = ("/api/import/excel",)


class BodySizeLimitMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        path: str = scope["path"]
        is_upload = path.startswith(UPLOAD_PATHS)
        limit = UPLOAD_LIMIT if is_upload else JSON_LIMIT
        too_large = JSONResponse(
            {"detail": FILE_TOO_LARGE if is_upload else REQUEST_TOO_LARGE}, status_code=413
        )
        length = Headers(scope=scope).get("content-length")
        if length is not None and length.isdigit() and int(length) > limit:
            await too_large(scope, receive, send)
            return

        received = 0

        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > limit:
                    raise _BodyTooLargeError
            return message

        try:
            await self.app(scope, limited_receive, send)
        except _BodyTooLargeError:
            await too_large(scope, receive, send)


class _BodyTooLargeError(Exception):
    pass

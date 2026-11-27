"""Admits at most as many requests at a time as the database pool has connections (NFR-04).

Why: FastAPI runs synchronous dependencies and endpoints in a shared thread pool (40 threads).
A request takes a database connection in a dependency (get_current_user), then waits for a
thread again to run its endpoint. Under load, every thread can end up blocked waiting for a
pooled connection while the connections are held by requests waiting for a thread: nothing
moves until SQLAlchemy's 30-second pool timeout fails them all (measured: 100 concurrent users
-> 5 requests/s and 40 errors).

Waiting here is asynchronous and holds no thread, so with this gate a thread never waits for a
connection and the deadlock cannot happen.
"""

import asyncio

from starlette.types import ASGIApp, Receive, Scope, Send


class ConcurrencyLimitMiddleware:
    def __init__(self, app: ASGIApp, limit: int) -> None:
        if limit < 1:
            raise ValueError("limit must be at least 1")
        self.app = app
        self.limit = limit
        self._semaphore: asyncio.Semaphore | None = None

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        if self._semaphore is None:  # created inside the running event loop
            self._semaphore = asyncio.Semaphore(self.limit)
        async with self._semaphore:
            await self.app(scope, receive, send)

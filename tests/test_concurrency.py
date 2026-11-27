"""The request gate that prevents the thread-pool / connection-pool deadlock (NFR-04)."""

import asyncio

import httpx
import pytest
from fastapi import FastAPI

from backend.core.concurrency import ConcurrencyLimitMiddleware


@pytest.mark.anyio
async def test_gate_never_admits_more_requests_than_the_limit() -> None:
    app = FastAPI()
    app.add_middleware(ConcurrencyLimitMiddleware, limit=3)
    state = {"now": 0, "peak": 0}

    @app.get("/work")
    async def work() -> dict[str, int]:
        state["now"] += 1
        state["peak"] = max(state["peak"], state["now"])
        await asyncio.sleep(0.02)
        state["now"] -= 1
        return {"ok": 1}

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        responses = await asyncio.gather(*(client.get("/work") for _ in range(20)))

    assert all(r.status_code == 200 for r in responses)
    assert state["peak"] == 3


def test_gate_matches_the_database_pool(app: FastAPI, auth_settings) -> None:  # type: ignore[no-untyped-def]
    gates = [m for m in app.user_middleware if m.cls is ConcurrencyLimitMiddleware]
    assert len(gates) == 1
    assert gates[0].kwargs["limit"] == auth_settings.db_pool_size + auth_settings.db_max_overflow


def test_limit_must_be_positive() -> None:
    with pytest.raises(ValueError):
        ConcurrencyLimitMiddleware(FastAPI(), limit=0)

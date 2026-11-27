"""Security audit of every API route (NFR-13, NFR-14, NFR-16, NFR-17, project security rules).

Walks the dependency tree of each route, so a new route without a login, role check or CSRF
check fails here before it can ship.
"""

from collections.abc import Callable, Iterator
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.dependencies.models import Dependant
from fastapi.routing import APIRoute, _IncludedRouter
from fastapi.testclient import TestClient

from backend.api.deps import get_current_user
from backend.app.main import create_app
from backend.config import Settings

# The only routes reachable without signing in. Everything else needs a session.
PUBLIC = {
    ("GET", "/api/health"),
    ("GET", "/api/health/live"),  # process only, no database
    ("POST", "/api/auth/login"),  # rate-limited, generic error
    ("POST", "/api/auth/logout"),  # clears cookies; ends sessions only with a valid CSRF token
    ("GET", "/api/auth/setup"),
    ("POST", "/api/auth/setup"),  # closed for good once an account exists; rate-limited
    ("GET", "/api/public/timetables"),  # published only, rate-limited
    ("GET", "/api/public/timetables/{timetable_id}/export"),  # published PDF only
}

# Signed-in routes open to every role on purpose (own data only).
ANY_SIGNED_IN = {("GET", "/api/auth/me"), ("POST", "/api/auth/password")}

RATE_LIMITED = {
    ("POST", "/api/auth/login"),
    ("POST", "/api/auth/setup"),
    ("GET", "/api/public/timetables"),
    ("GET", "/api/public/timetables/{timetable_id}/export"),
}


def _calls(dependant: Dependant) -> Iterator[Callable[..., Any]]:
    for sub in dependant.dependencies:
        if sub.call is not None:
            yield sub.call
        yield from _calls(sub)


def _is_role_check(call: Callable[..., Any]) -> bool:
    return getattr(call, "__qualname__", "").startswith("require_role.")


def _walk(routes: list[Any], outer: str = "") -> Iterator[tuple[str, str, APIRoute]]:
    """FastAPI 0.165 keeps included routers nested (_IncludedRouter) instead of copying their
    routes into app.routes, so walk them. Each include context carries the full prefix."""
    for route in routes:
        if isinstance(route, _IncludedRouter):
            base = outer + route.include_context.prefix
            for sub in route.original_router.routes:
                if isinstance(sub, APIRoute):
                    for method in sorted(sub.methods - {"HEAD"}):
                        yield method, base + sub.path, sub
            nested = [r for r in route.original_router.routes if isinstance(r, _IncludedRouter)]
            yield from _walk(nested, base)
        elif isinstance(route, APIRoute):
            for method in sorted(route.methods - {"HEAD"}):
                yield method, outer + route.path, route


def _routes(app: FastAPI) -> list[tuple[str, str, APIRoute]]:
    found = [r for r in _walk(app.routes) if r[1].startswith("/api")]
    # Guard: the audit must see every documented route, or it would pass on an empty list.
    documented = {
        (method.upper(), path) for path, ops in app.openapi()["paths"].items() for method in ops
    }
    assert {(m, p) for m, p, _ in found} == documented
    assert len(found) > 50
    return found


@pytest.fixture(scope="module")
def production_app() -> FastAPI:
    settings = Settings(
        env="production",
        database_url="postgresql+psycopg://u:p@127.0.0.1:5432/x",
        secret_key="s" * 48,
        frontend_origin="https://chronos.example.edu",
        cookie_secure=True,
    )
    return create_app(settings)


def test_every_protected_route_requires_a_login_and_a_role(production_app: FastAPI) -> None:
    unprotected = []
    no_role = []
    for method, path, route in _routes(production_app):
        if (method, path) in PUBLIC:
            continue
        calls = list(_calls(route.dependant))
        if get_current_user not in calls:
            unprotected.append(f"{method} {path}")
        elif (method, path) not in ANY_SIGNED_IN and not any(_is_role_check(c) for c in calls):
            no_role.append(f"{method} {path}")
    assert unprotected == [], "routes without a login check"
    assert no_role == [], "routes without require_role"


def test_every_write_route_checks_csrf(production_app: FastAPI) -> None:
    """get_current_user verifies the X-CSRF-Token header for POST/PUT/PATCH/DELETE, so every
    protected write route is covered. Public writes are listed and justified in PUBLIC."""
    missing = [
        f"{method} {path}"
        for method, path, route in _routes(production_app)
        if method in {"POST", "PUT", "PATCH", "DELETE"}
        and (method, path) not in PUBLIC
        and get_current_user not in list(_calls(route.dependant))
    ]
    assert missing == []


def test_public_routes_are_exactly_the_expected_ones(production_app: FastAPI) -> None:
    found = {(m, p) for m, p, _ in _routes(production_app)}
    assert found >= PUBLIC
    # The interactive API docs are switched off in production.
    assert ("GET", "/api/docs") not in found
    assert ("GET", "/api/openapi.json") not in found


def test_rate_limits_are_attached(production_app: FastAPI) -> None:
    from backend.core.rate_limit import limiter

    limited = {
        (method, path)
        for method, path, route in _routes(production_app)
        if f"{route.endpoint.__module__}.{route.endpoint.__name__}"
        in {**limiter._route_limits, **limiter._dynamic_route_limits}
    }
    assert limited >= RATE_LIMITED


def test_production_cookies_and_headers(production_app: FastAPI) -> None:
    with TestClient(production_app, base_url="https://testserver") as client:
        response = client.get("/api/auth/setup")  # no database needed for the headers check
    headers = response.headers
    assert headers["x-content-type-options"] == "nosniff"
    assert headers["x-frame-options"] == "DENY"
    assert headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert "default-src" in headers["content-security-policy"]
    assert headers["strict-transport-security"].startswith("max-age=")


def test_cors_allows_only_the_frontend_origin(production_app: FastAPI) -> None:
    with TestClient(production_app, base_url="https://testserver") as client:
        allowed = client.options(
            "/api/auth/login",
            headers={
                "Origin": "https://chronos.example.edu",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type,x-csrf-token",
            },
        )
        other = client.options(
            "/api/auth/login",
            headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"},
        )
    assert allowed.headers["access-control-allow-origin"] == "https://chronos.example.edu"
    assert allowed.headers["access-control-allow-credentials"] == "true"
    assert "access-control-allow-origin" not in other.headers


def test_session_cookie_flags(client: TestClient, admin, settings: Settings) -> None:  # type: ignore[no-untyped-def]
    """Login cookies: the session is httpOnly + SameSite=Strict (+ Secure outside local http);
    the CSRF cookie is readable by the page but also SameSite=Strict."""
    from tests.helpers import PASSWORD

    response = client.post(
        "/api/auth/login", json={"email": "admin@usindh.edu.pk", "password": PASSWORD}
    )
    cookies = {c.split("=", 1)[0]: c.lower() for c in response.headers.get_list("set-cookie")}
    session = cookies[settings.session_cookie_name]
    csrf = cookies[settings.csrf_cookie_name]
    assert "httponly" in session and "samesite=strict" in session and "path=/api" in session
    assert "httponly" not in csrf and "samesite=strict" in csrf
    assert "token" not in response.json() and "csrf" not in response.text.lower()


def test_unexpected_errors_never_reach_the_client(app: FastAPI) -> None:
    @app.get("/api/__boom")
    def boom() -> None:
        raise RuntimeError("secret detail: SELECT * FROM users; C:\\chronos\\backend")

    with TestClient(app, raise_server_exceptions=False) as test_client:
        response = test_client.get("/api/__boom")
    assert response.status_code == 500
    assert "secret" not in response.text and "SELECT" not in response.text
    assert "Traceback" not in response.text and "chronos" not in response.text.lower()


def test_engine_hides_statement_parameters_in_errors() -> None:
    from backend.db.session import engine

    assert engine.hide_parameters is True

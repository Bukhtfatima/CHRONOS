"""App setup: health check, security headers, CORS and docs visibility."""

from fastapi.testclient import TestClient

from backend.app.main import create_app
from backend.config import Settings


def test_health_reports_database_ok(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_routes_live_under_api_prefix(client: TestClient) -> None:
    assert client.get("/health").status_code == 404


def test_security_headers_on_every_response(client: TestClient) -> None:
    for path in ("/api/health", "/api/does-not-exist"):
        headers = client.get(path).headers
        assert headers["X-Content-Type-Options"] == "nosniff"
        assert headers["X-Frame-Options"] == "DENY"
        assert headers["Referrer-Policy"] == "strict-origin-when-cross-origin"
        assert "default-src 'none'" in headers["Content-Security-Policy"]
        assert headers["Cache-Control"] == "no-store"
        # HSTS only in production (local development runs on plain http).
        assert "Strict-Transport-Security" not in headers


def test_hsts_in_production(settings: Settings) -> None:
    app = create_app(settings.model_copy(update={"env": "production", "cookie_secure": True}))
    response = TestClient(app).get("/api/does-not-exist")
    assert response.headers["Strict-Transport-Security"].startswith("max-age=")


def test_cors_allows_only_the_frontend_origin(client: TestClient, settings: Settings) -> None:
    preflight = {
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type,x-csrf-token",
    }
    allowed = client.options(
        "/api/health", headers={"Origin": settings.frontend_origin, **preflight}
    )
    assert allowed.status_code == 200
    assert allowed.headers["Access-Control-Allow-Origin"] == settings.frontend_origin
    assert allowed.headers["Access-Control-Allow-Credentials"] == "true"
    assert "x-csrf-token" in allowed.headers["Access-Control-Allow-Headers"].lower()

    evil = client.options("/api/health", headers={"Origin": "https://evil.example", **preflight})
    assert "Access-Control-Allow-Origin" not in evil.headers
    simple = client.get("/api/health", headers={"Origin": "https://evil.example"})
    assert "Access-Control-Allow-Origin" not in simple.headers


def test_docs_only_in_development(client: TestClient, settings: Settings) -> None:
    assert client.get("/api/docs").status_code == 200
    assert client.get("/api/openapi.json").status_code == 200
    production = TestClient(
        create_app(settings.model_copy(update={"env": "production", "cookie_secure": True}))
    )
    assert production.get("/api/docs").status_code == 404
    assert production.get("/api/openapi.json").status_code == 404


def test_wildcard_origin_is_rejected() -> None:
    try:
        Settings(
            database_url="postgresql+psycopg://u:p@localhost/x",
            secret_key="x" * 40,
            frontend_origin="*",
        )
    except ValueError:
        return
    raise AssertionError("FRONTEND_ORIGIN='*' must be rejected")

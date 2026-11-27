"""One-address deployment (API + web app) and the optional public demo."""

from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.app.main import create_app
from backend.app.models import Timetable, TimetableStatus, User
from backend.config import Settings
from backend.db.session import get_db
from backend.scripts import reset_demo
from backend.scripts.demo import load_demo, wipe

DEMO_PASSWORD = "Demo-Chronos-2026"
BASE = {"database_url": "postgresql+psycopg://u:p@127.0.0.1:5432/x", "secret_key": "s" * 48}


# ---------------------------------------------------------------- settings


@pytest.mark.parametrize(
    "url",
    ["postgres://u:p@ep-x.neon.tech/db?sslmode=require", "postgresql://u:p@ep-x.neon.tech/db"],
)
def test_plain_provider_urls_use_the_psycopg_driver(url: str) -> None:
    settings = Settings(**{**BASE, "database_url": url})
    assert str(settings.database_url).startswith("postgresql+psycopg://u:p@ep-x.neon.tech/db")


def test_render_address_becomes_the_allowed_origin(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RENDER_EXTERNAL_URL", "https://chronos.onrender.com")
    monkeypatch.delenv("FRONTEND_ORIGIN", raising=False)
    assert Settings(**BASE, _env_file=None).frontend_origin == "https://chronos.onrender.com"  # type: ignore[call-arg]


@pytest.mark.parametrize("password", [None, "short", "nouppercase1"])
def test_demo_mode_needs_a_strong_password(password: str | None) -> None:
    with pytest.raises(ValidationError, match="DEMO_PASSWORD"):
        Settings(**BASE, demo_mode=True, demo_password=password)


# ---------------------------------------------------------------- web app served by the API


@pytest.fixture
def dist(tmp_path: Path) -> Path:
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<!doctype html><title>CHRONOS</title>")
    (tmp_path / "assets" / "index-abc123.js").write_text("console.log(1)")
    (tmp_path / "favicon.svg").write_text("<svg/>")
    (tmp_path.parent / "secret.txt").write_text("never served")
    return tmp_path


@pytest.fixture
def site(db: Session, auth_settings: Settings, dist: Path):  # type: ignore[no-untyped-def]
    application = create_app(auth_settings.model_copy(update={"frontend_dist": dist}))
    application.dependency_overrides[get_db] = lambda: db
    with TestClient(application) as client:
        yield client


def test_pages_get_the_web_app_with_a_page_policy(site: TestClient) -> None:
    for path in ("/", "/login", "/hod/dashboard", "/timetables"):
        response = site.get(path)
        assert response.status_code == 200, path
        assert "<title>CHRONOS</title>" in response.text
        assert response.headers["cache-control"] == "no-cache"
        csp = response.headers["content-security-policy"]
        assert "script-src 'self'" in csp and "unsafe-inline" not in csp


def test_hashed_assets_are_cached_and_files_are_served(site: TestClient) -> None:
    asset = site.get("/assets/index-abc123.js")
    assert asset.status_code == 200
    assert asset.headers["cache-control"] == "public, max-age=31536000, immutable"
    assert site.get("/favicon.svg").text == "<svg/>"


def test_files_outside_the_app_folder_are_never_served(site: TestClient) -> None:
    for path in ("/../secret.txt", "/%2e%2e/secret.txt", "/assets/../../secret.txt"):
        assert "never served" not in site.get(path).text


def test_api_stays_json_and_private(site: TestClient) -> None:
    missing = site.get("/api/does-not-exist")
    assert missing.status_code == 404
    assert missing.headers["content-type"].startswith("application/json")
    live = site.get("/api/health/live")
    assert live.json() == {"status": "ok"}
    assert live.headers["cache-control"] == "no-store"
    assert live.headers["content-security-policy"].startswith("default-src 'none'")


def test_missing_build_is_reported(auth_settings: Settings, tmp_path: Path) -> None:
    with pytest.raises(RuntimeError, match=r"index.html"):
        create_app(auth_settings.model_copy(update={"frontend_dist": tmp_path}))


# ---------------------------------------------------------------- public demo


def demo_app(db: Session, auth_settings: Settings, demo: bool) -> FastAPI:
    settings = auth_settings.model_copy(
        update={"demo_mode": demo, "demo_password": DEMO_PASSWORD if demo else None}
    )
    application = create_app(settings)
    application.dependency_overrides[get_db] = lambda: db
    return application


def test_demo_logins_are_listed_only_in_demo_mode(db: Session, auth_settings: Settings) -> None:
    with TestClient(demo_app(db, auth_settings, demo=False)) as client:
        assert client.get("/api/auth/setup").json()["demo"] is None
    with TestClient(demo_app(db, auth_settings, demo=True)) as client:
        demo = client.get("/api/auth/setup").json()["demo"]
    assert demo["password"] == DEMO_PASSWORD
    assert [a["role"] for a in demo["accounts"]] == ["ADMINISTRATOR", "DEPARTMENT_HEAD", "TEACHER"]


def test_demo_data_includes_a_published_timetable(db: Session, auth_settings: Settings) -> None:
    settings = auth_settings.model_copy(update={"demo_mode": True, "demo_password": DEMO_PASSWORD})
    load_demo(db, settings)

    assert db.scalar(select(func.count()).select_from(User)) == 8
    published = db.scalars(
        select(Timetable).where(Timetable.status == TimetableStatus.PUBLISHED)
    ).all()
    assert len(published) == 1 and published[0].semester == 6
    with TestClient(demo_app(db, auth_settings, demo=True)) as client:
        login = client.post(
            "/api/auth/login", json={"email": "rabia.abro@usindh.edu.pk", "password": DEMO_PASSWORD}
        )
        assert login.status_code == 200
        mine = client.get("/api/timetables/mine").json()
        assert len(mine) == 1 and mine[0]["entries"]

    wipe(db)
    assert db.scalar(select(func.count()).select_from(User)) == 0


def test_reset_refuses_without_demo_mode(capsys: pytest.CaptureFixture[str]) -> None:
    assert reset_demo.main() == 1
    assert "DEMO_MODE" in capsys.readouterr().err

"""Shared pytest fixtures: a separate test database, a transactional session and a test client.

The test database (TEST_DATABASE_URL, e.g. .../chronos_test) is rebuilt once per run with the
real Alembic migrations, so the migrations themselves are tested. Every test runs inside a
transaction that is rolled back afterwards, so tests never see each other's data.
"""

from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from backend.app.main import create_app
from backend.config import Settings, get_settings
from backend.db.session import get_db

pytest_plugins = ["tests.timetable_data"]

ROOT = Path(__file__).resolve().parent.parent
ALEMBIC_INI = ROOT / "backend" / "alembic.ini"


def _test_database_url() -> str:
    settings = get_settings()
    if settings.test_database_url is None:
        pytest.exit("Set TEST_DATABASE_URL in backend/.env to run the tests.", returncode=2)
    url = str(settings.test_database_url)
    name = make_url(url).database or ""
    # Safety net: never run the destructive test setup against a real database.
    if not name.endswith("_test") or url == str(settings.database_url):
        pytest.exit("TEST_DATABASE_URL must point to a separate *_test database.", returncode=2)
    return url


def alembic_config(url: str) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.attributes["db_url"] = url
    return config


@pytest.fixture(scope="session")
def database_url() -> str:
    return _test_database_url()


@pytest.fixture(scope="session")
def engine(database_url: str) -> Iterator[Engine]:
    test_engine = create_engine(database_url, pool_pre_ping=True)
    # Start from an empty schema, then apply every migration.
    with test_engine.begin() as connection:
        connection.execute(text("DROP SCHEMA public CASCADE"))
        connection.execute(text("CREATE SCHEMA public"))
    command.upgrade(alembic_config(database_url), "head")
    yield test_engine
    test_engine.dispose()


@pytest.fixture
def db(engine: Engine) -> Iterator[Session]:
    """A session whose work is rolled back after the test (commits become savepoints)."""
    connection = engine.connect()
    transaction = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    try:
        yield session
    finally:
        session.close()
        transaction.rollback()
        connection.close()


@pytest.fixture
def settings() -> Settings:
    return get_settings()


@pytest.fixture
def auth_settings(settings: Settings) -> Settings:
    # http://testserver: cookies must not require HTTPS; no refresh unless a test asks for it.
    return settings.model_copy(
        update={"env": "development", "cookie_secure": False, "token_refresh_after_seconds": 600}
    )


@pytest.fixture(autouse=True)
def _reset_rate_limits() -> Iterator[None]:
    from backend.core.rate_limit import limiter

    limiter.reset()
    yield
    limiter.reset()


@pytest.fixture
def app(db: Session, auth_settings: Settings) -> Iterator[FastAPI]:
    application = create_app(auth_settings)
    application.dependency_overrides[get_db] = lambda: db
    yield application
    application.dependency_overrides.clear()


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app, base_url="http://testserver") as test_client:
        yield test_client


# ---------------------------------------------------------------- accounts and signed-in clients

from tests.helpers import Api, make_department, make_teacher, make_user  # noqa: E402


@pytest.fixture
def department(db: Session):  # type: ignore[no-untyped-def]
    return make_department(db, "Software Engineering")


@pytest.fixture
def other_department(db: Session):  # type: ignore[no-untyped-def]
    return make_department(db, "Computer Science")


@pytest.fixture
def admin(db: Session):  # type: ignore[no-untyped-def]
    from backend.app.models import Role

    return make_user(db, "admin@usindh.edu.pk", Role.ADMINISTRATOR, name="Admin Office")


@pytest.fixture
def hod(db: Session, department):  # type: ignore[no-untyped-def]
    from backend.app.models import Role

    return make_user(
        db,
        "hod@usindh.edu.pk",
        Role.DEPARTMENT_HEAD,
        department.department_id,
        name="Dr. Farhan Shaikh",
    )


@pytest.fixture
def teacher(db: Session, department):  # type: ignore[no-untyped-def]
    return make_teacher(
        db, "T-001", "rabia@usindh.edu.pk", department.department_id, "Dr. Rabia Abro"
    )


@pytest.fixture
def api(app: FastAPI):  # type: ignore[no-untyped-def]
    """api(user) -> a client signed in as that user (CSRF header added automatically)."""

    clients: dict[int, Api] = {}

    def signed_in(user) -> Api:  # type: ignore[no-untyped-def]
        # One sign-in per user and test (the login rate limit is 5 per minute).
        if user.user_id not in clients:
            clients[user.user_id] = Api.login(
                TestClient(app, base_url="http://testserver"), user.email
            )
        return clients[user.user_id]

    return signed_in


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"

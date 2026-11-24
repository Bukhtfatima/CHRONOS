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
def app(db: Session, settings: Settings) -> Iterator[FastAPI]:
    application = create_app(settings.model_copy(update={"env": "development"}))
    application.dependency_overrides[get_db] = lambda: db
    yield application
    application.dependency_overrides.clear()


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app, base_url="http://testserver") as test_client:
        yield test_client

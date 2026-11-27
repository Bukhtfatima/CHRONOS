"""Authentication and authorization (FR-01 – FR-05, NFR-13 – NFR-15)."""

from collections.abc import Iterator
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import APIRouter, Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from backend.api.deps import CurrentUser, require_role, require_same_department
from backend.app.models import Department, Role, Teacher, User
from backend.config import Settings
from backend.core.passwords import hash_password
from backend.core.rate_limit import limiter
from backend.core.tokens import create_session_token, decode_session_token

PASSWORD = "Chronos-Test-2026"
SESSION = "chronos_session"
CSRF = "csrf_token"


# ---------------------------------------------------------------- fixtures


@pytest.fixture(autouse=True)
def _reset_rate_limits() -> Iterator[None]:
    limiter.reset()
    yield
    limiter.reset()


@pytest.fixture
def auth_settings(settings: Settings) -> Settings:
    # http://testserver: cookies must not require HTTPS; no refresh unless a test asks for it.
    return settings.model_copy(
        update={"env": "development", "cookie_secure": False, "token_refresh_after_seconds": 600}
    )


@pytest.fixture
def app(db: Session, auth_settings: Settings) -> Iterator[FastAPI]:
    """The real app plus a few routes that exist only in tests, to exercise the dependencies."""
    from backend.app.main import create_app
    from backend.db.session import get_db

    application = create_app(auth_settings)
    probe = APIRouter(prefix="/api/test")

    @probe.post("/write")
    def write(user: CurrentUser) -> dict[str, int]:
        return {"user_id": user.user_id}

    @probe.get("/hod-only")
    def hod_only(user: User = Depends(require_role(Role.DEPARTMENT_HEAD))) -> dict[str, str]:  # noqa: B008
        return {"role": user.role}

    @probe.get("/departments/{department_id}")
    def department(user: User = Depends(require_same_department())) -> dict[str, bool]:  # noqa: B008
        return {"ok": True}

    @probe.get("/boom")
    def boom() -> None:
        raise RuntimeError("database password is hunter2 at C:\\secret\\path.py")

    application.include_router(probe)
    application.dependency_overrides[get_db] = lambda: db
    yield application
    application.dependency_overrides.clear()


@pytest.fixture
def department(db: Session) -> Department:
    dept = Department(department_name="Software Engineering")
    db.add(dept)
    db.flush()
    return dept


def make_user(
    db: Session, email: str, role: Role, department_id: int | None = None, **extra
) -> User:  # type: ignore[no-untyped-def]
    user = User(
        name=email.split("@")[0].title(),
        email=email,
        role=role,
        department_id=department_id,
        password_hash=hash_password(PASSWORD),
        **extra,
    )
    db.add(user)
    db.flush()
    return user


@pytest.fixture
def admin(db: Session) -> User:
    return make_user(db, "admin@usindh.edu.pk", Role.ADMINISTRATOR)


@pytest.fixture
def hod(db: Session, department: Department) -> User:
    return make_user(db, "hod@usindh.edu.pk", Role.DEPARTMENT_HEAD, department.department_id)


@pytest.fixture
def teacher(db: Session, department: Department) -> User:
    user = make_user(db, "rabia@usindh.edu.pk", Role.TEACHER, department.department_id)
    db.add(
        Teacher(
            teacher_id="T-001",
            user_id=user.user_id,
            department_id=department.department_id,
            designation="Lecturer",
        )
    )
    db.flush()
    return user


def login(client: TestClient, email: str, password: str = PASSWORD, **extra: object):  # type: ignore[no-untyped-def]
    return client.post("/api/auth/login", json={"email": email, "password": password, **extra})


def set_cookie_headers(response) -> dict[str, str]:  # type: ignore[no-untyped-def]
    """name -> full Set-Cookie header."""
    return {h.split("=", 1)[0]: h for h in response.headers.get_list("set-cookie")}


# ---------------------------------------------------------------- login


def test_login_success_sets_secure_cookies_and_returns_the_user(
    client: TestClient, teacher: User
) -> None:
    response = login(client, "Rabia@USINDH.edu.pk ")  # case and spaces do not matter
    assert response.status_code == 200
    body = response.json()
    assert body == {
        "user_id": teacher.user_id,
        "name": teacher.name,
        "email": "rabia@usindh.edu.pk",
        "role": "TEACHER",
        "teacher_id": "T-001",
        "department_id": teacher.department_id,
    }
    cookies = set_cookie_headers(response)
    session_cookie = cookies[SESSION].lower()
    assert "httponly" in session_cookie and "samesite=strict" in session_cookie
    assert (
        "path=/api" in session_cookie and "max-age" not in session_cookie
    )  # browser-session cookie
    csrf_cookie = cookies[CSRF].lower()
    assert (
        "httponly" not in csrf_cookie
        and "samesite=strict" in csrf_cookie
        and "path=/;" in csrf_cookie + ";"
    )
    # The token is only in the httpOnly cookie, never in the body.
    token = client.cookies.get(SESSION)
    assert token and token not in response.text


def test_remember_me_makes_cookies_persistent_for_15_minutes(
    client: TestClient, admin: User
) -> None:
    response = login(client, admin.email, remember_me=True)
    for header in set_cookie_headers(response).values():
        assert "max-age=900" in header.lower()


def test_secure_flag_follows_settings(app: FastAPI, admin: User, auth_settings: Settings) -> None:
    app.state.settings = auth_settings.model_copy(update={"cookie_secure": True})
    response = login(TestClient(app), admin.email)
    assert all("secure" in h.lower() for h in set_cookie_headers(response).values())


@pytest.mark.parametrize("case", ["wrong_password", "unknown_email", "inactive"])
def test_failed_login_is_generic(client: TestClient, db: Session, admin: User, case: str) -> None:
    email, password = admin.email, PASSWORD
    if case == "wrong_password":
        password = "Wrong-Pass-1"
    elif case == "unknown_email":
        email = "nobody@usindh.edu.pk"
    else:
        admin.is_active = False
        db.flush()
    response = login(client, email, password)
    assert response.status_code == 401
    assert response.json() == {"detail": "Incorrect email or password."}
    assert "set-cookie" not in response.headers


def test_login_is_rate_limited_to_5_per_minute(client: TestClient, admin: User) -> None:
    statuses = [login(client, admin.email, "Wrong-Pass-1").status_code for _ in range(5)]
    assert statuses == [401] * 5
    blocked = login(client, admin.email)  # even the correct password is refused now
    assert blocked.status_code == 429
    assert blocked.json()["detail"].startswith("Too many attempts")
    assert blocked.headers["Retry-After"] == "60"


def test_validation_errors_never_echo_submitted_values(client: TestClient) -> None:
    secret = "MySecretPassword123"
    response = client.post(
        "/api/auth/login", json={"email": "not-an-email", "password": secret, "admin": True}
    )
    assert response.status_code == 422
    assert secret not in response.text
    assert response.json()["detail"] == "The request is not valid."
    assert {e["field"] for e in response.json()["errors"]} == {"email", "admin"}


# ---------------------------------------------------------------- current user and session


def test_me_requires_a_session(client: TestClient, hod: User) -> None:
    assert client.get("/api/auth/me").status_code == 401
    login(client, hod.email)
    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["role"] == "DEPARTMENT_HEAD" and me.json()["teacher_id"] is None


def test_expired_token_gets_401(app: FastAPI, admin: User, auth_settings: Settings) -> None:
    old = datetime.now(UTC) - timedelta(minutes=16)
    token = create_session_token(
        auth_settings, user_id=admin.user_id, session_version=0, csrf_token="c", now=old
    )
    response = TestClient(app).get("/api/auth/me", headers={"Cookie": f"{SESSION}={token}"})
    assert response.status_code == 401
    assert response.json() == {"detail": "Your session has ended. Please sign in again."}


@pytest.mark.parametrize("secret", ["x" * 48, None])
def test_forged_or_tampered_token_gets_401(
    app: FastAPI, admin: User, auth_settings: Settings, secret: str | None
) -> None:
    if secret:  # signed with another key
        token = create_session_token(
            auth_settings.model_copy(update={"secret_key": secret}),
            user_id=admin.user_id,
            session_version=0,
            csrf_token="c",
        )
    else:  # "alg: none" token
        token = "eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiIxIn0."
    assert (
        TestClient(app).get("/api/auth/me", headers={"Cookie": f"{SESSION}={token}"}).status_code
        == 401
    )


def test_logout_clears_cookies_and_invalidates_the_token(
    client: TestClient, db: Session, admin: User
) -> None:
    login(client, admin.email)
    stolen = client.cookies.get(SESSION)
    response = client.post(
        "/api/auth/logout", headers={"X-CSRF-Token": client.cookies.get(CSRF) or ""}
    )
    assert response.status_code == 204
    assert all("max-age=0" in h.lower() for h in set_cookie_headers(response).values())
    db.refresh(admin)
    assert admin.session_version == 1
    # A copy of the old cookie no longer works (server-side logout).
    assert client.get("/api/auth/me", headers={"Cookie": f"{SESSION}={stolen}"}).status_code == 401


def test_logout_without_session_still_succeeds(client: TestClient) -> None:
    assert client.post("/api/auth/logout").status_code == 204


def test_deactivated_account_loses_its_session(
    client: TestClient, db: Session, admin: User
) -> None:
    login(client, admin.email)
    admin.is_active = False
    db.flush()
    assert client.get("/api/auth/me").status_code == 401


def test_sliding_session_refreshes_an_older_token(
    app: FastAPI, admin: User, auth_settings: Settings
) -> None:
    app.state.settings = auth_settings.model_copy(update={"token_refresh_after_seconds": 60})
    client = TestClient(app)
    login(client, admin.email, remember_me=True)
    csrf = client.cookies.get(CSRF) or ""
    old = datetime.now(UTC) - timedelta(minutes=5)
    aged = create_session_token(
        auth_settings,
        user_id=admin.user_id,
        session_version=0,
        csrf_token=csrf,
        persistent=True,
        now=old,
    )
    response = client.get("/api/auth/me", headers={"Cookie": f"{SESSION}={aged}; {CSRF}={csrf}"})
    assert response.status_code == 200
    new_cookies = set_cookie_headers(response)
    assert "max-age=900" in new_cookies[SESSION].lower()  # still a persistent session
    new_token = new_cookies[SESSION].split(";")[0].split("=", 1)[1]
    claims = decode_session_token(auth_settings, new_token)
    assert claims.issued_at > old + timedelta(minutes=4)
    assert new_cookies[CSRF].split(";")[0] == f"{CSRF}={csrf}"  # same CSRF token keeps working


def test_fresh_token_is_not_reissued(client: TestClient, admin: User) -> None:
    login(client, admin.email)
    assert "set-cookie" not in client.get("/api/auth/me").headers


# ---------------------------------------------------------------- CSRF, roles, departments


def test_write_requests_need_the_csrf_header(client: TestClient, admin: User) -> None:
    login(client, admin.email)
    csrf = client.cookies.get(CSRF) or ""
    missing = client.post("/api/test/write")
    assert missing.status_code == 403
    assert "could not be verified" in missing.json()["detail"]
    assert client.post("/api/test/write", headers={"X-CSRF-Token": "forged"}).status_code == 403
    ok = client.post("/api/test/write", headers={"X-CSRF-Token": csrf})
    assert ok.status_code == 200 and ok.json() == {"user_id": admin.user_id}


def test_csrf_token_must_belong_to_the_session(
    app: FastAPI, admin: User, auth_settings: Settings
) -> None:
    """An attacker who plants a matching cookie+header pair still fails (signed double submit)."""
    client = TestClient(app)
    login(client, admin.email)
    session = client.cookies.get(SESSION)
    response = TestClient(app).post(
        "/api/test/write",
        headers={"Cookie": f"{SESSION}={session}; {CSRF}=planted", "X-CSRF-Token": "planted"},
    )
    assert response.status_code == 403


def test_wrong_role_gets_403(client: TestClient, teacher: User, hod: User) -> None:
    assert client.get("/api/test/hod-only").status_code == 401
    login(client, teacher.email)
    forbidden = client.get("/api/test/hod-only")
    assert forbidden.status_code == 403
    assert forbidden.json() == {"detail": "You do not have permission to do that."}
    client.post("/api/auth/logout", headers={"X-CSRF-Token": client.cookies.get(CSRF) or ""})
    login(client, hod.email)
    assert client.get("/api/test/hod-only").json() == {"role": "DEPARTMENT_HEAD"}


def test_department_head_only_reaches_own_department(
    client: TestClient, db: Session, hod: User, admin: User
) -> None:
    other = Department(department_name="Computer Science")
    db.add(other)
    db.flush()
    login(client, hod.email)
    assert client.get(f"/api/test/departments/{hod.department_id}").status_code == 200
    assert client.get(f"/api/test/departments/{other.department_id}").status_code == 403
    client.post("/api/auth/logout", headers={"X-CSRF-Token": client.cookies.get(CSRF) or ""})
    login(client, admin.email)  # administrators manage every department
    assert client.get(f"/api/test/departments/{other.department_id}").status_code == 200


# ---------------------------------------------------------------- public routes and errors


def test_public_routes_work_without_login(client: TestClient) -> None:
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/auth/setup").status_code == 200


def test_unexpected_errors_are_clean_json(client: TestClient) -> None:
    response = client.get("/api/test/boom")
    assert response.status_code == 500
    assert response.json() == {"detail": "Something went wrong. Please try again."}
    for leak in ("hunter2", "secret", "Traceback", "RuntimeError", ".py"):
        assert leak not in response.text
    assert response.headers["X-Content-Type-Options"] == "nosniff"


def test_unknown_route_and_method(client: TestClient) -> None:
    assert client.get("/api/nope").json() == {"detail": "Not Found"}
    assert client.delete("/api/auth/me").status_code == 405


# ---------------------------------------------------------------- first-run setup


def test_first_run_setup_creates_one_administrator(client: TestClient) -> None:
    assert client.get("/api/auth/setup").json() == {"needs_setup": True, "demo": None}
    weak = client.post(
        "/api/auth/setup",
        json={"name": "Admin Office", "email": "admin@usindh.edu.pk", "password": "weakpass"},
    )
    assert weak.status_code == 422 and "weakpass" not in weak.text

    created = client.post(
        "/api/auth/setup",
        json={"name": "Admin Office", "email": "Admin@usindh.edu.pk", "password": PASSWORD},
    )
    assert created.status_code == 201
    assert (
        created.json()["role"] == "ADMINISTRATOR"
        and created.json()["email"] == "admin@usindh.edu.pk"
    )
    assert client.get("/api/auth/me").status_code == 200  # signed in right away

    assert client.get("/api/auth/setup").json() == {"needs_setup": False, "demo": None}
    again = client.post(
        "/api/auth/setup",
        json={"name": "Intruder", "email": "x@usindh.edu.pk", "password": PASSWORD},
    )
    assert again.status_code == 409
    assert login(client, "admin@usindh.edu.pk").status_code == 200

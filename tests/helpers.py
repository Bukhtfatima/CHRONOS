"""Test helpers: accounts, signed-in clients and Excel workbooks."""

import io
from typing import Any

import httpx
import openpyxl
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from backend.app.models import Department, Role, Teacher, User
from backend.core.passwords import hash_password

PASSWORD = "Chronos-Test-2026"
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
_HASH = hash_password(PASSWORD)  # hashing is slow on purpose; do it once


def make_department(db: Session, name: str) -> Department:
    department = Department(department_name=name)
    db.add(department)
    db.flush()
    return department


def make_user(
    db: Session,
    email: str,
    role: Role,
    department_id: int | None = None,
    *,
    name: str | None = None,
) -> User:
    user = User(
        name=name or email.split("@")[0].title(),
        email=email,
        role=role,
        department_id=department_id,
        password_hash=_HASH,
    )
    db.add(user)
    db.flush()
    return user


def make_teacher(db: Session, teacher_id: str, email: str, department_id: int, name: str) -> User:
    user = make_user(db, email, Role.TEACHER, department_id, name=name)
    db.add(
        Teacher(
            teacher_id=teacher_id,
            user_id=user.user_id,
            department_id=department_id,
            designation="Lecturer",
        )
    )
    db.flush()
    return user


class Api:
    """A signed-in TestClient that sends the CSRF header on every write request."""

    def __init__(self, client: TestClient) -> None:
        self.client = client

    @classmethod
    def login(cls, client: TestClient, email: str, password: str = PASSWORD) -> "Api":
        response = client.post("/api/auth/login", json={"email": email, "password": password})
        assert response.status_code == 200, response.text
        return cls(client)

    def sign_in_elsewhere(self, email: str, password: str) -> httpx.Response:
        """A login attempt from another browser (does not replace this client's session)."""
        other = TestClient(self.client.app, base_url="http://testserver")
        return other.post("/api/auth/login", json={"email": email, "password": password})

    def _csrf(self, kwargs: dict[str, Any]) -> dict[str, Any]:
        headers = dict(kwargs.pop("headers", {}) or {})
        headers.setdefault("X-CSRF-Token", self.client.cookies.get("csrf_token") or "")
        return {**kwargs, "headers": headers}

    def get(self, url: str, **kwargs: Any) -> httpx.Response:
        return self.client.get(url, **kwargs)

    def post(self, url: str, **kwargs: Any) -> httpx.Response:
        return self.client.post(url, **self._csrf(kwargs))

    def put(self, url: str, **kwargs: Any) -> httpx.Response:
        return self.client.put(url, **self._csrf(kwargs))

    def patch(self, url: str, **kwargs: Any) -> httpx.Response:
        return self.client.patch(url, **self._csrf(kwargs))

    def delete(self, url: str, **kwargs: Any) -> httpx.Response:
        return self.client.delete(url, **self._csrf(kwargs))


def workbook(sheets: dict[str, list[list[Any]]]) -> bytes:
    """An .xlsx file: {"Students": [header_row, row, row, ...], ...}."""
    book = openpyxl.Workbook()
    book.remove(book.active)  # type: ignore[arg-type]
    for name, rows in sheets.items():
        sheet = book.create_sheet(name)
        for row in rows:
            sheet.append(row)
    buffer = io.BytesIO()
    book.save(buffer)
    return buffer.getvalue()

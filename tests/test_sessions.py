"""/api/sessions – academic sessions such as "Fall 2026" (FR-09)."""

from datetime import date

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.models import AcademicSession, User

FALL = {"name": "Fall 2026", "start_date": "2026-09-01", "end_date": "2027-01-15"}
SPRING = {"name": "Spring 2027", "start_date": "2027-02-01", "end_date": "2027-06-15"}


def test_administrator_manages_sessions(api, admin: User) -> None:  # type: ignore[no-untyped-def]
    client = api(admin)
    fall = client.post("/api/sessions", json=FALL)
    assert fall.status_code == 201
    assert fall.json() == {"session_id": fall.json()["session_id"], **FALL}
    assert client.post("/api/sessions", json=SPRING).status_code == 201

    listed = client.get("/api/sessions").json()
    assert [s["name"] for s in listed["items"]] == ["Spring 2027", "Fall 2026"]  # newest first
    assert client.get("/api/sessions?search=fall").json()["total"] == 1

    session_id = fall.json()["session_id"]
    renamed = client.patch(f"/api/sessions/{session_id}", json={"name": "Autumn 2026"})
    assert renamed.status_code == 200 and renamed.json()["name"] == "Autumn 2026"
    assert client.delete(f"/api/sessions/{session_id}").status_code == 204
    assert client.get(f"/api/sessions/{session_id}").status_code == 404


def test_everyone_reads_only_administrators_write(  # type: ignore[no-untyped-def]
    api, admin: User, hod: User, teacher: User
) -> None:
    created = api(admin).post("/api/sessions", json=FALL).json()
    for user in (hod, teacher):
        client = api(user)
        assert client.get("/api/sessions").json()["total"] == 1
        assert client.post("/api/sessions", json=SPRING).status_code == 403
        assert (
            client.patch(
                f"/api/sessions/{created['session_id']}", json={"name": "X 2026"}
            ).status_code
            == 403
        )
        assert client.delete(f"/api/sessions/{created['session_id']}").status_code == 403


@pytest.mark.parametrize(
    ("body", "message"),
    [
        ({**FALL, "end_date": "2026-09-01"}, "The end date must be after the start date."),
        ({**FALL, "end_date": "2026-08-01"}, "The end date must be after the start date."),
        ({**FALL, "end_date": "2027-12-31"}, "A session can be at most one year long."),
        ({**FALL, "start_date": "01-09-2026"}, None),
        ({**FALL, "name": "F"}, None),
        ({**FALL, "name": "x" * 51}, None),
        ({**FALL, "extra": 1}, None),
    ],
)
def test_invalid_sessions_are_rejected(api, admin: User, body, message) -> None:  # type: ignore[no-untyped-def]
    response = api(admin).post("/api/sessions", json=body)
    assert response.status_code == 422
    if message:
        assert message in response.text


@pytest.mark.parametrize(
    ("start", "end", "allowed"),
    [
        ("2027-01-15", "2027-05-01", False),  # starts on the last day of Fall (inclusive)
        ("2026-06-01", "2026-09-01", False),  # ends on the first day of Fall
        ("2026-10-01", "2026-11-01", False),  # inside Fall
        ("2026-06-01", "2027-03-01", False),  # around Fall
        ("2027-01-16", "2027-05-01", True),  # the day after Fall ends
        ("2026-06-01", "2026-08-31", True),  # the day before Fall starts
    ],
)
def test_sessions_never_overlap(api, admin: User, start, end, allowed) -> None:  # type: ignore[no-untyped-def]
    client = api(admin)
    assert client.post("/api/sessions", json=FALL).status_code == 201
    response = client.post(
        "/api/sessions", json={"name": "Other 2026", "start_date": start, "end_date": end}
    )
    assert response.status_code == (201 if allowed else 409)
    if not allowed:
        assert "overlap Fall 2026 (01 Sep 2026 to 15 Jan 2027)" in response.json()["detail"]


def test_updates_are_checked_too(api, admin: User) -> None:  # type: ignore[no-untyped-def]
    client = api(admin)
    fall = client.post("/api/sessions", json=FALL).json()
    spring = client.post("/api/sessions", json=SPRING).json()
    url = f"/api/sessions/{spring['session_id']}"
    assert client.patch(url, json={"start_date": "2027-01-10"}).status_code == 409
    assert client.patch(url, json={"end_date": "2027-01-20"}).status_code == 422  # before start
    assert client.patch(url, json={"name": "Fall 2026"}).status_code == 409  # duplicate name
    # Moving a session within its own dates is not an overlap with itself.
    assert client.patch(url, json={"start_date": "2027-02-02"}).status_code == 200
    assert fall["session_id"] != spring["session_id"]


def test_database_rejects_overlaps_even_without_the_service(db: Session) -> None:
    db.add(
        AcademicSession(name="Fall 2026", start_date=date(2026, 9, 1), end_date=date(2027, 1, 15))
    )
    db.flush()
    db.add(AcademicSession(name="Overlap", start_date=date(2026, 12, 1), end_date=date(2027, 3, 1)))
    with pytest.raises(IntegrityError, match="ex_academic_sessions_no_overlap"):
        db.flush()
    db.rollback()

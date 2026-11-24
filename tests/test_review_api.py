"""Review workflow, correction requests, change history, My Timetable and the public viewer
(FR-41 – FR-72, BR-10 – BR-16, NFR-08, NFR-10, NFR-12)."""

from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.app.models import (
    Approval,
    ApprovalDecision,
    ChangeHistory,
    Classroom,
    Course,
    Department,
    Role,
    RoomType,
    Timetable,
    TimetableEntry,
    TimetableStatus,
    TimetableType,
    User,
    Weekday,
)
from tests.helpers import make_teacher, make_user

START = date(2026, 9, 1)
MONDAY = START + timedelta(days=(7 - START.weekday()) % 7)
TUESDAY = MONDAY + timedelta(days=1)
SUNDAY = MONDAY - timedelta(days=1)


@dataclass
class World:
    department: Department
    hod: User
    rabia: User  # T-001
    imran: User  # T-002
    se361: Course
    cs363: Course


@pytest.fixture
def world(db: Session, department: Department, hod: User, teacher: User) -> World:
    dep = department.department_id
    imran = make_teacher(db, "T-002", "imran@usindh.edu.pk", dep, "Engr. Imran Chandio")
    se361 = Course(
        department_id=dep,
        course_code="SE-361",
        course_title="Software Construction",
        semester=6,
        teacher_id="T-001",
        weekly_sessions=1,
    )
    cs363 = Course(
        department_id=dep,
        course_code="CS-363",
        course_title="Database Systems",
        semester=6,
        teacher_id="T-002",
        weekly_sessions=1,
    )
    db.add_all(
        [
            se361,
            cs363,
            Classroom(
                room_id="R-112", room_name="Room 112", capacity=60, room_type=RoomType.LECTURE
            ),
            Classroom(
                room_id="R-114", room_name="Room 114", capacity=60, room_type=RoomType.LECTURE
            ),
        ]
    )
    db.flush()
    # Services roll back on refusals; committing here (a savepoint release inside the test
    # transaction) keeps the fixture data in place. Everything is still undone after the test.
    db.commit()
    return World(department, hod, teacher, imran, se361, cs363)


def make_timetable(
    db: Session,
    world: World,
    status: TimetableStatus = TimetableStatus.DRAFT,
    version: int = 1,
    *,
    semester: int = 6,
) -> tuple[Timetable, TimetableEntry, TimetableEntry]:
    """Two classes on Monday: SE-361 (T-001, R-112, 08:30) and CS-363 (T-002, R-114, 10:00)."""
    timetable = Timetable(
        department_id=world.department.department_id,
        semester=semester,
        timetable_type=TimetableType.CLASS,
        version=version,
        status=status,
        start_date=START,
        end_date=date(2027, 1, 15),
        created_by=world.hod.user_id,
        published_at=datetime.now(UTC) if status is TimetableStatus.PUBLISHED else None,
    )
    db.add(timetable)
    db.flush()
    first = TimetableEntry(
        timetable_id=timetable.timetable_id,
        course_id=world.se361.course_id,
        teacher_id="T-001",
        room_id="R-112",
        date=MONDAY,
        day=Weekday.MONDAY,
        start_time=time(8, 30),
        end_time=time(10, 0),
    )
    second = TimetableEntry(
        timetable_id=timetable.timetable_id,
        course_id=world.cs363.course_id,
        teacher_id="T-002",
        room_id="R-114",
        date=MONDAY,
        day=Weekday.MONDAY,
        start_time=time(10, 0),
        end_time=time(11, 30),
    )
    db.add_all([first, second])
    db.commit()
    return timetable, first, second


def history_count(db: Session) -> int:
    return db.scalar(select(func.count()).select_from(ChangeHistory)) or 0


@pytest.fixture
def other_hod(db: Session, other_department: Department) -> User:
    user = make_user(
        db, "cs.hod@usindh.edu.pk", Role.DEPARTMENT_HEAD, other_department.department_id
    )
    db.commit()
    return user


# ---------------------------------------------------------------- PATCH /timetable-entries/{id}


def test_conflicting_edit_is_rejected_and_entry_unchanged(api, db: Session, world: World) -> None:  # type: ignore[no-untyped-def]
    _, _, second = make_timetable(db, world)
    before = history_count(db)

    # Move CS-363 into Room 112 at 08:30, where SE-361 already is.
    response = api(world.hod).patch(
        f"/api/timetable-entries/{second.entry_id}",
        json={"room_id": "R-112", "start_time": "08:30", "end_time": "10:00"},
    )

    assert response.status_code == 409
    body = response.json()
    assert body["detail"] == "This change conflicts with the timetable. The entry was not changed."
    assert body["conflicts"]
    assert any(c["conflict_type"] == "CLASSROOM" for c in body["conflicts"])
    db.expire_all()
    stored = db.get(TimetableEntry, second.entry_id)
    assert stored is not None
    assert (stored.room_id, stored.start_time, stored.end_time) == ("R-114", time(10), time(11, 30))
    assert history_count(db) == before


def test_teacher_double_booking_is_rejected(api, db: Session, world: World) -> None:  # type: ignore[no-untyped-def]
    _, _, second = make_timetable(db, world)
    response = api(world.hod).patch(
        f"/api/timetable-entries/{second.entry_id}",
        json={"teacher_id": "T-001", "start_time": "09:00", "end_time": "10:30"},
    )
    assert response.status_code == 409
    assert any(c["conflict_type"] == "TEACHER" for c in response.json()["conflicts"])
    db.expire_all()
    assert db.get(TimetableEntry, second.entry_id).teacher_id == "T-002"  # type: ignore[union-attr]


def test_valid_edit_changes_only_that_entry_and_records_history(
    api, db: Session, world: World
) -> None:  # type: ignore[no-untyped-def]
    _, first, second = make_timetable(db, world)

    response = api(world.hod).patch(
        f"/api/timetable-entries/{second.entry_id}",
        json={"date": TUESDAY.isoformat(), "room_id": "R-112"},
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert (body["day"], body["room_id"], body["date"]) == ("TUESDAY", "R-112", TUESDAY.isoformat())
    assert (body["start_time"], body["end_time"]) == ("10:00", "11:30")
    db.expire_all()
    untouched = db.get(TimetableEntry, first.entry_id)
    assert untouched is not None
    assert (untouched.room_id, untouched.date, untouched.start_time) == (
        "R-112",
        MONDAY,
        time(8, 30),
    )
    record = db.scalars(
        select(ChangeHistory).where(ChangeHistory.entry_id == second.entry_id)
    ).one()
    assert record.changed_by == world.hod.user_id
    assert record.changed_by_role is Role.DEPARTMENT_HEAD
    assert record.old_values == {"room": "Room 114", "date": MONDAY.isoformat()}
    assert record.new_values == {"room": "Room 112", "date": TUESDAY.isoformat()}


def test_edit_without_changes_records_nothing(api, db: Session, world: World) -> None:  # type: ignore[no-untyped-def]
    _, first, _ = make_timetable(db, world)
    before = history_count(db)
    response = api(world.hod).patch(
        f"/api/timetable-entries/{first.entry_id}", json={"room_id": "R-112"}
    )
    assert response.status_code == 200
    assert history_count(db) == before


@pytest.mark.parametrize(
    ("change", "status_code"),
    [
        ({}, 422),  # nothing to change
        ({"start_time": "11:00", "end_time": "10:00"}, 422),  # BR-07
        ({"date": SUNDAY.isoformat()}, 422),
        ({"room_id": "R-999"}, 422),
        ({"teacher_id": "T-999"}, 422),
        ({"start_time": "8:30"}, 422),  # 24-hour HH:MM only
        ({"course_id": 1}, 422),  # only room, date, time and teacher can change
    ],
)
def test_invalid_edit_requests(api, db: Session, world: World, change, status_code) -> None:  # type: ignore[no-untyped-def]
    _, first, _ = make_timetable(db, world)
    response = api(world.hod).patch(f"/api/timetable-entries/{first.entry_id}", json=change)
    assert response.status_code == status_code, response.text


def test_published_timetables_cannot_be_edited(api, db: Session, world: World) -> None:  # type: ignore[no-untyped-def]
    _, first, _ = make_timetable(db, world, TimetableStatus.PUBLISHED)
    response = api(world.hod).patch(
        f"/api/timetable-entries/{first.entry_id}", json={"room_id": "R-114"}
    )
    assert response.status_code == 409


def test_only_the_departments_head_can_edit(  # type: ignore[no-untyped-def]
    api, db: Session, world: World, other_hod: User, admin: User
) -> None:
    _, first, _ = make_timetable(db, world)
    url = f"/api/timetable-entries/{first.entry_id}"
    assert api(other_hod).patch(url, json={"room_id": "R-114"}).status_code == 403
    assert api(world.rabia).patch(url, json={"room_id": "R-114"}).status_code == 403
    assert api(admin).patch(url, json={"room_id": "R-114"}).status_code == 403
    assert (
        api(world.hod).patch("/api/timetable-entries/999999", json={"room_id": "R-114"}).status_code
        == 404
    )


# ---------------------------------------------------------------- approve / reject / publish


def test_full_approval_chain(api, db: Session, world: World) -> None:  # type: ignore[no-untyped-def]
    timetable, _, _ = make_timetable(db, world)
    hod = api(world.hod)
    tid = timetable.timetable_id

    assert hod.post(f"/api/timetables/{tid}/submit").json()["status"] == "PENDING_APPROVAL"
    assert hod.post(f"/api/timetables/{tid}/approve").json()["status"] == "APPROVED"
    published = hod.post(f"/api/timetables/{tid}/publish")

    assert published.status_code == 200
    assert published.json()["status"] == "PUBLISHED"
    assert published.json()["published_at"] is not None
    approval = db.scalars(select(Approval).where(Approval.timetable_id == tid)).one()
    assert approval.decision is ApprovalDecision.APPROVED
    assert approval.reviewer_id == world.hod.user_id
    statuses = [
        (h.old_values["status"], h.new_values["status"])
        for h in db.scalars(
            select(ChangeHistory)
            .where(ChangeHistory.timetable_id == tid)
            .order_by(ChangeHistory.change_id)
        )
    ]
    assert statuses == [
        ("Draft generated", "Pending approval"),
        ("Pending approval", "Approved"),
        ("Approved", "Published"),
    ]


@pytest.mark.parametrize("status", [TimetableStatus.DRAFT, TimetableStatus.PENDING_APPROVAL])
def test_publish_before_approve_fails(api, db: Session, world: World, status) -> None:  # type: ignore[no-untyped-def]
    timetable, _, _ = make_timetable(db, world, status)
    response = api(world.hod).post(f"/api/timetables/{timetable.timetable_id}/publish")
    assert response.status_code == 409
    assert response.json()["detail"] == "Only approved timetables can be published."
    db.expire_all()
    assert db.get(Timetable, timetable.timetable_id).status is status  # type: ignore[union-attr]


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"reason": ""},
        {"reason": "too short"},  # 9 characters
        {"reason": "    short     "},  # trimmed before counting
        {"reason": None},
    ],
)
def test_reject_without_a_proper_reason_fails(api, db: Session, world: World, body) -> None:  # type: ignore[no-untyped-def]
    timetable, _, _ = make_timetable(db, world, TimetableStatus.PENDING_APPROVAL)
    response = api(world.hod).post(f"/api/timetables/{timetable.timetable_id}/reject", json=body)
    assert response.status_code == 422
    db.expire_all()
    assert db.get(Timetable, timetable.timetable_id).status is TimetableStatus.PENDING_APPROVAL  # type: ignore[union-attr]
    assert db.scalar(select(func.count()).select_from(Approval)) == 0


def test_reject_saves_the_reason(api, db: Session, world: World) -> None:  # type: ignore[no-untyped-def]
    timetable, _, _ = make_timetable(db, world, TimetableStatus.PENDING_APPROVAL)
    reason = "SE-361 clashes with the faculty meeting on Monday."
    response = api(world.hod).post(
        f"/api/timetables/{timetable.timetable_id}/reject", json={"reason": f"  {reason}  "}
    )
    assert response.status_code == 200
    assert response.json()["status"] == "REJECTED"
    approval = db.scalars(select(Approval)).one()
    assert (approval.decision, approval.reason) == (ApprovalDecision.REJECTED, reason)
    record = db.scalars(select(ChangeHistory)).one()
    assert record.new_values == {"status": "Rejected", "reason": reason}


def test_approve_requires_pending_and_no_conflicts(api, db: Session, world: World) -> None:  # type: ignore[no-untyped-def]
    draft, _, _ = make_timetable(db, world)
    assert api(world.hod).post(f"/api/timetables/{draft.timetable_id}/approve").status_code == 409

    # CS-363 needs two classes a week but only has one: the report is not clean.
    world.cs363.weekly_sessions = 2
    pending, _, _ = make_timetable(db, world, TimetableStatus.PENDING_APPROVAL, version=2)
    response = api(world.hod).post(f"/api/timetables/{pending.timetable_id}/approve")
    assert response.status_code == 409
    assert "CS-363 has 1 of 2 weekly classes scheduled." in [
        c["description"] for c in response.json()["conflicts"]
    ]
    db.expire_all()
    assert db.get(Timetable, pending.timetable_id).status is TimetableStatus.PENDING_APPROVAL  # type: ignore[union-attr]


def test_only_the_departments_head_decides(  # type: ignore[no-untyped-def]
    api, db: Session, world: World, other_hod: User, admin: User
) -> None:
    timetable, _, _ = make_timetable(db, world, TimetableStatus.PENDING_APPROVAL)
    tid = timetable.timetable_id
    for user in (other_hod, admin, world.rabia):
        assert api(user).post(f"/api/timetables/{tid}/approve").status_code == 403
        assert (
            api(user)
            .post(f"/api/timetables/{tid}/reject", json={"reason": "Not acceptable at all."})
            .status_code
            == 403
        )
    db.expire_all()
    assert db.get(Timetable, tid).status is TimetableStatus.PENDING_APPROVAL  # type: ignore[union-attr]


def test_older_version_cannot_be_published_after_a_newer_one(  # type: ignore[no-untyped-def]
    api, db: Session, world: World
) -> None:
    old, _, _ = make_timetable(db, world, TimetableStatus.APPROVED, version=1)
    make_timetable(db, world, TimetableStatus.PUBLISHED, version=2)
    response = api(world.hod).post(f"/api/timetables/{old.timetable_id}/publish")
    assert response.status_code == 409


def test_previous_published_versions_stay_accessible(api, db: Session, world: World) -> None:  # type: ignore[no-untyped-def]
    first, _, _ = make_timetable(db, world, TimetableStatus.PUBLISHED, version=1)
    second, _, _ = make_timetable(db, world, TimetableStatus.APPROVED, version=2)
    assert api(world.hod).post(f"/api/timetables/{second.timetable_id}/publish").status_code == 200
    old = api(world.hod).get(f"/api/timetables/{first.timetable_id}")
    assert old.status_code == 200
    assert old.json()["timetable"]["status"] == "PUBLISHED"


# ---------------------------------------------------------------- correction requests


def ask(
    api, user: User, entry: TimetableEntry, description: str = "Please move this class to Tuesday."
):  # type: ignore[no-untyped-def]
    return api(user).post(
        "/api/correction-requests",
        json={"entry_id": entry.entry_id, "change_type": "DAY_OR_TIME", "description": description},
    )


def test_teacher_asks_about_own_published_entry(api, db: Session, world: World) -> None:  # type: ignore[no-untyped-def]
    _, first, _ = make_timetable(db, world, TimetableStatus.PUBLISHED)
    response = ask(api, world.rabia, first)
    assert response.status_code == 201, response.text
    body = response.json()
    assert (body["status"], body["teacher_id"], body["teacher_name"]) == (
        "PENDING",
        "T-001",
        "Dr. Rabia Abro",
    )
    assert body["entry_label"] == "SE-361 · Monday 08:30 – 10:00"


def test_teacher_cannot_ask_about_others_or_drafts(api, db: Session, world: World) -> None:  # type: ignore[no-untyped-def]
    _, _, imrans = make_timetable(db, world, TimetableStatus.PUBLISHED)
    _, draft_entry, _ = make_timetable(db, world, TimetableStatus.DRAFT, version=2)
    assert ask(api, world.rabia, imrans).status_code == 404
    assert ask(api, world.rabia, draft_entry).status_code == 404
    assert ask(api, world.hod, imrans).status_code == 403  # only teachers ask
    _, mine, _ = make_timetable(db, world, TimetableStatus.PUBLISHED, version=3)
    assert ask(api, world.rabia, mine, "short").status_code == 422


def test_teacher_cannot_see_another_teachers_requests(  # type: ignore[no-untyped-def]
    api, db: Session, world: World, other_hod: User
) -> None:
    _, first, second = make_timetable(db, world, TimetableStatus.PUBLISHED)
    rabia_request = ask(api, world.rabia, first).json()["request_id"]
    imran_request = ask(api, world.imran, second).json()["request_id"]

    def ids(user: User) -> set[int]:
        response = api(user).get("/api/correction-requests")
        assert response.status_code == 200
        return {r["request_id"] for r in response.json()}

    assert ids(world.rabia) == {rabia_request}
    assert ids(world.imran) == {imran_request}
    assert ids(world.hod) == {rabia_request, imran_request}
    assert ids(other_hod) == set()


def test_department_head_decides_once(api, db: Session, world: World, other_hod: User) -> None:  # type: ignore[no-untyped-def]
    _, first, _ = make_timetable(db, world, TimetableStatus.PUBLISHED)
    request_id = ask(api, world.rabia, first).json()["request_id"]
    url = f"/api/correction-requests/{request_id}/decision"
    decision = {"status": "ACCEPTED", "response": "Moved to Tuesday 10:00 in the next version."}

    assert api(other_hod).post(url, json=decision).status_code == 403
    assert api(world.rabia).post(url, json=decision).status_code == 403
    assert api(world.hod).post(url, json={"status": "ACCEPTED", "response": ""}).status_code == 422
    assert api(world.hod).post(url, json={"status": "PENDING", "response": "ok"}).status_code == 422

    response = api(world.hod).post(url, json=decision)
    assert response.status_code == 200
    body = response.json()
    assert (body["status"], body["response"], body["reviewed_by"]) == (
        "ACCEPTED",
        decision["response"],
        world.hod.user_id,
    )
    again = api(world.hod).post(url, json={"status": "REJECTED", "response": "Changed my mind."})
    assert again.status_code == 409
    mine = api(world.rabia).get("/api/correction-requests?status=ACCEPTED").json()
    assert [r["response"] for r in mine] == [decision["response"]]


# ---------------------------------------------------------------- change history


def test_change_history_is_paginated_and_scoped(  # type: ignore[no-untyped-def]
    api, db: Session, world: World, other_hod: User, admin: User
) -> None:
    timetable, _, second = make_timetable(db, world)
    hod = api(world.hod)
    tid = timetable.timetable_id
    hod.patch(
        f"/api/timetable-entries/{second.entry_id}",
        json={"room_id": "R-112", "start_time": "11:30", "end_time": "13:00"},
    )
    hod.post(f"/api/timetables/{tid}/submit")
    hod.post(f"/api/timetables/{tid}/approve")

    page = hod.get("/api/change-history?page=1&page_size=2")
    assert page.status_code == 200
    body = page.json()
    assert (body["total"], body["page"], body["page_size"], len(body["items"])) == (3, 1, 2, 2)
    newest = body["items"][0]
    assert newest["new_values"] == {"status": "Approved"}
    assert newest["changed_by_name"] == "Dr. Farhan Shaikh"
    assert newest["changed_by_role"] == "DEPARTMENT_HEAD"
    assert len(hod.get("/api/change-history?page=2&page_size=2").json()["items"]) == 1

    edits = hod.get(f"/api/change-history?entry_id={second.entry_id}").json()["items"]
    assert [e["old_values"] for e in edits] == [{"room": "Room 114", "time": "10:00 – 11:30"}]

    assert api(admin).get("/api/change-history").json()["total"] == 3
    assert api(other_hod).get("/api/change-history").json()["total"] == 0
    assert api(world.rabia).get("/api/change-history").status_code == 403
    assert hod.get("/api/change-history?page_size=101").status_code == 422


# ---------------------------------------------------------------- My Timetable


def test_my_timetable_shows_only_own_published_entries(api, db: Session, world: World) -> None:  # type: ignore[no-untyped-def]
    make_timetable(db, world, TimetableStatus.PUBLISHED, version=1)
    latest, mine, _ = make_timetable(db, world, TimetableStatus.PUBLISHED, version=2)
    make_timetable(db, world, TimetableStatus.DRAFT, version=3)

    response = api(world.rabia).get("/api/timetables/mine")

    assert response.status_code == 200
    body = response.json()
    assert len(body) == 1
    assert body[0]["timetable"]["timetable_id"] == latest.timetable_id
    assert [e["entry_id"] for e in body[0]["entries"]] == [mine.entry_id]
    assert {e["teacher_id"] for e in body[0]["entries"]} == {"T-001"}


def test_my_timetable_covers_every_semester(api, db: Session, world: World) -> None:  # type: ignore[no-untyped-def]
    make_timetable(db, world, TimetableStatus.PUBLISHED, semester=4)
    make_timetable(db, world, TimetableStatus.PUBLISHED, semester=6)
    body = api(world.rabia).get("/api/timetables/mine").json()
    assert sorted(t["timetable"]["semester"] for t in body) == [4, 6]


def test_my_timetable_empty_and_roles(api, db: Session, world: World) -> None:  # type: ignore[no-untyped-def]
    make_timetable(db, world, TimetableStatus.APPROVED)
    assert api(world.rabia).get("/api/timetables/mine").json() == []
    assert api(world.hod).get("/api/timetables/mine").status_code == 403


# ---------------------------------------------------------------- public viewer


@pytest.fixture
def public(app: FastAPI) -> TestClient:
    """A browser with no account at all."""
    return TestClient(app, base_url="http://testserver")


def public_url(world: World, semester: int = 6) -> str:
    return (
        f"/api/public/timetables?department_id={world.department.department_id}"
        f"&semester={semester}&timetable_type=CLASS"
    )


def test_public_never_returns_drafts(public: TestClient, db: Session, world: World) -> None:
    for version, status in enumerate(
        [
            TimetableStatus.DRAFT,
            TimetableStatus.PENDING_APPROVAL,
            TimetableStatus.APPROVED,
            TimetableStatus.REJECTED,
        ],
        start=1,
    ):
        make_timetable(db, world, status, version)

    index = public.get("/api/public/timetables")
    assert index.status_code == 200
    assert index.json()["published"] == []
    assert [d["department_name"] for d in index.json()["departments"]] == ["Software Engineering"]
    response = public.get(public_url(world))
    assert response.status_code == 404
    assert response.json() == {"detail": "No published timetable is available yet."}


def test_public_returns_latest_published_version(
    public: TestClient, db: Session, world: World
) -> None:
    make_timetable(db, world, TimetableStatus.PUBLISHED, version=1)
    latest, first, second = make_timetable(db, world, TimetableStatus.PUBLISHED, version=2)
    make_timetable(db, world, TimetableStatus.DRAFT, version=3)

    response = public.get(public_url(world))

    assert response.status_code == 200
    body = response.json()
    assert body["timetable"]["timetable_id"] == latest.timetable_id
    assert body["timetable"]["status"] == "PUBLISHED"
    assert body["department_name"] == "Software Engineering"
    assert [e["entry_id"] for e in body["entries"]] == [first.entry_id, second.entry_id]
    versions = [t["version"] for t in public.get("/api/public/timetables").json()["published"]]
    assert versions == [2, 1]


def test_public_is_read_only_and_needs_all_filters(public: TestClient, world: World) -> None:
    dep = world.department.department_id
    assert public.get(f"/api/public/timetables?department_id={dep}").status_code == 422
    assert public.get(f"{public_url(world)}&semester=9").status_code == 422
    assert public.post("/api/public/timetables").status_code in (403, 405)
    assert public.get("/api/timetables").status_code == 401  # staff routes still need a login


def test_public_is_rate_limited(public: TestClient, world: World) -> None:
    for _ in range(60):
        assert public.get("/api/public/timetables").status_code == 200
    assert public.get("/api/public/timetables").status_code == 429

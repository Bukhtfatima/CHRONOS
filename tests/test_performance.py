"""Performance rules: no N+1 queries on list endpoints, and edits within NFR-03's 3 seconds.

The query-count tests give every entry its own course, teacher and room, so lazy loading per
row would show up as extra statements (the identity map cannot hide it).
"""

import time
from collections.abc import Callable
from datetime import time as clock
from datetime import timedelta

import pytest
from sqlalchemy import event, insert
from sqlalchemy.orm import Session

from backend.app.models import (
    ChangeHistory,
    Classroom,
    CorrectionChangeType,
    CorrectionRequest,
    CorrectionStatus,
    Course,
    Role,
    RoomType,
    Timetable,
    TimetableEntry,
    TimetableStatus,
    Weekday,
)
from tests.helpers import make_teacher, make_user
from tests.timetable_data import MONDAY, World, make_timetable

DAYS = list(Weekday)


def count_queries(db: Session, call: Callable[[], object]) -> int:
    statements: list[str] = []

    def record(conn, cursor, statement, parameters, context, executemany) -> None:  # type: ignore[no-untyped-def]
        statements.append(statement)

    # Tests share one session with the app: start every measurement equally cold, otherwise
    # rows cached by an earlier request (or expired by a commit) skew the count.
    db.expire_all()
    connection = db.connection()
    event.listen(connection, "before_cursor_execute", record)
    try:
        call()
    finally:
        event.remove(connection, "before_cursor_execute", record)
    return len(statements)


def add_classes(db: Session, world: World, timetable: Timetable, start: int, count: int) -> None:
    """`count` entries, each with its own new teacher, course and room."""
    dep = world.department.department_id
    for n in range(start, start + count):
        make_teacher(db, f"T-{100 + n}", f"t{n}@usindh.edu.pk", dep, f"Teacher {n}")
        db.add(
            Classroom(
                room_id=f"R-{500 + n}",
                room_name=f"Room {500 + n}",
                capacity=60,
                room_type=RoomType.LECTURE,
            )
        )
        course = Course(
            department_id=dep,
            course_code=f"SE-{600 + n}",
            course_title=f"Course {n}",
            semester=6,
            teacher_id=f"T-{100 + n}",
            weekly_sessions=1,
        )
        db.add(course)
        db.flush()
        day = MONDAY + timedelta(days=n % 6)
        db.execute(
            insert(TimetableEntry).values(
                timetable_id=timetable.timetable_id,
                course_id=course.course_id,
                teacher_id=f"T-{100 + n}",
                room_id=f"R-{500 + n}",
                date=day,
                day=DAYS[n % 6],
                start_time=clock(8 + n % 8, 0),
                end_time=clock(9 + n % 8, 0),
            )
        )
    db.commit()


def stays_flat(
    db: Session, call: Callable[[], object], grow: Callable[[], None]
) -> tuple[int, int]:
    call()  # warm-up: sign-in and first-use queries are not part of the comparison
    before = count_queries(db, call)
    grow()
    after = count_queries(db, call)
    return before, after


@pytest.mark.parametrize(
    "url",
    [
        "/api/timetables/{id}",
        "/api/timetables/{id}/export?format=xlsx",
        "/api/public/timetables?department_id={dep}&semester=6&timetable_type=CLASS",
    ],
)
def test_timetable_reads_use_a_fixed_number_of_queries(api, db: Session, world: World, url) -> None:  # type: ignore[no-untyped-def]
    timetable, _, _ = make_timetable(db, world, TimetableStatus.PUBLISHED)
    add_classes(db, world, timetable, 0, 3)
    target = url.format(id=timetable.timetable_id, dep=world.department.department_id)
    hod = api(world.hod)

    def read() -> None:
        assert hod.get(target).status_code == 200

    before, after = stays_flat(db, read, lambda: add_classes(db, world, timetable, 3, 30))
    assert after == before, f"{url}: {before} queries for 5 entries, {after} for 35"


def test_validate_uses_a_fixed_number_of_queries(api, db: Session, world: World) -> None:  # type: ignore[no-untyped-def]
    timetable, _, _ = make_timetable(db, world)
    add_classes(db, world, timetable, 0, 3)
    hod = api(world.hod)

    def validate() -> None:
        assert hod.post(f"/api/timetables/{timetable.timetable_id}/validate").status_code == 200

    before, after = stays_flat(db, validate, lambda: add_classes(db, world, timetable, 3, 30))
    assert after == before


def test_request_and_history_lists_use_a_fixed_number_of_queries(  # type: ignore[no-untyped-def]
    api, db: Session, world: World
) -> None:
    timetable, _, _ = make_timetable(db, world, TimetableStatus.PUBLISHED)
    hod = api(world.hod)

    def add_rows(start: int, count: int) -> None:
        add_classes(db, world, timetable, start, count)
        entries = (
            db.query(TimetableEntry)
            .filter(TimetableEntry.timetable_id == timetable.timetable_id)
            .filter(
                TimetableEntry.teacher_id.in_([f"T-{100 + n}" for n in range(start, start + count)])
            )
            .all()
        )
        for entry in entries:
            db.add(
                CorrectionRequest(
                    teacher_id=entry.teacher_id,
                    entry_id=entry.entry_id,
                    change_type=CorrectionChangeType.ROOM,
                    description="Please use a bigger room.",
                    status=CorrectionStatus.PENDING,
                )
            )
            changer = entry.teacher.user
            db.add(
                ChangeHistory(
                    timetable_id=timetable.timetable_id,
                    entry_id=entry.entry_id,
                    changed_by=changer.user_id,
                    changed_by_role=Role.TEACHER,
                    description="test",
                    old_values={},
                    new_values={},
                )
            )
        db.commit()

    add_rows(0, 3)
    for offset, url in (
        (200, "/api/correction-requests"),
        (300, "/api/change-history?page_size=100"),
    ):

        def read(url: str = url) -> None:
            assert hod.get(url).status_code == 200

        before = count_queries(db, read)
        add_rows(offset, 25)
        after = count_queries(db, read)
        assert after == before, f"{url}: {before} -> {after} queries"


@pytest.mark.parametrize("url", ["/api/users?page_size=100", "/api/teachers?page_size=100"])
def test_account_lists_use_a_fixed_number_of_queries(
    api, db: Session, world: World, admin, url
) -> None:  # type: ignore[no-untyped-def]
    client = api(admin)
    dep = world.department.department_id

    def read() -> None:
        assert client.get(url).status_code == 200

    def grow() -> None:
        for n in range(30):
            make_teacher(db, f"T-{300 + n}", f"x{n}@usindh.edu.pk", dep, f"Extra {n}")
            make_user(db, f"head{n}@usindh.edu.pk", Role.DEPARTMENT_HEAD, dep)
        db.commit()

    before, after = stays_flat(db, read, grow)
    assert after == before, f"{url}: {before} -> {after} queries"


def test_edit_is_validated_and_saved_within_three_seconds(api, db: Session, world: World) -> None:  # type: ignore[no-untyped-def]
    """NFR-03 / NFR-07 through the API, on a timetable with 1,000 entries."""
    timetable, _, second = make_timetable(db, world)
    db.execute(
        insert(TimetableEntry),
        [
            {
                "timetable_id": timetable.timetable_id,
                "course_id": world.se361.course_id,
                "teacher_id": "T-001",
                "room_id": "R-112",
                "date": MONDAY + timedelta(weeks=1 + n // 40),
                "day": Weekday.MONDAY,
                "start_time": clock(8, 0),
                "end_time": clock(9, 0),
            }
            for n in range(998)
        ],
    )
    db.commit()
    hod = api(world.hod)
    started = time.perf_counter()
    response = hod.patch(f"/api/timetable-entries/{second.entry_id}", json={"room_id": "R-112"})
    elapsed = time.perf_counter() - started
    assert response.status_code == 200
    assert elapsed < 3, f"edit took {elapsed:.2f} s"

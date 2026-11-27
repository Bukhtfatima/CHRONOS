"""Shared test data for timetable workflow tests: a small department with two classes."""

from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from backend.app.models import (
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


@pytest.fixture
def other_hod(db: Session, other_department: Department) -> User:
    user = make_user(
        db, "cs.hod@usindh.edu.pk", Role.DEPARTMENT_HEAD, other_department.department_id
    )
    db.commit()
    return user


@pytest.fixture
def public(app: FastAPI) -> TestClient:
    """A browser with no account at all."""
    return TestClient(app, base_url="http://testserver")

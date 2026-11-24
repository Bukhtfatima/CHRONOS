"""Database models: constraints, relationships and the migration matching the models."""

from datetime import date, time

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import Engine, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.models import (
    Approval,
    ApprovalDecision,
    ChangeHistory,
    Classroom,
    Course,
    Department,
    Enrollment,
    Role,
    RoomType,
    Student,
    Teacher,
    TeacherAvailability,
    Timetable,
    TimetableEntry,
    TimetableStatus,
    TimetableType,
    User,
    Weekday,
)
from backend.core.passwords import hash_password
from backend.db.base import Base

HASH = hash_password("Valid-Pass-1")


def make_department(db: Session, name: str = "Software Engineering") -> Department:
    department = Department(department_name=name)
    db.add(department)
    db.flush()
    return department


def make_user(db: Session, email: str, role: Role = Role.ADMINISTRATOR, **extra) -> User:  # type: ignore[no-untyped-def]
    user = User(name="Test User", email=email, role=role, password_hash=HASH, **extra)
    db.add(user)
    db.flush()
    return user


def expect_integrity_error(db: Session, *objects: object) -> None:
    with pytest.raises(IntegrityError), db.begin_nested():
        db.add_all(objects)
        db.flush()


def test_migration_matches_models(engine: Engine) -> None:
    """Every model change must come with a migration (autogenerate finds no difference)."""
    with engine.connect() as connection:
        context = MigrationContext.configure(connection, opts={"compare_type": True})
        assert compare_metadata(context, Base.metadata) == []


def test_user_rules(db: Session) -> None:
    department = make_department(db)
    make_user(db, "admin@usindh.edu.pk")
    make_user(db, "hod@usindh.edu.pk", Role.DEPARTMENT_HEAD, department_id=department.department_id)
    # Duplicate email, upper-case email and a Department Head without department are rejected.
    expect_integrity_error(
        db, User(name="x", email="admin@usindh.edu.pk", role=Role.TEACHER, password_hash=HASH)
    )
    expect_integrity_error(
        db, User(name="x", email="Mixed@usindh.edu.pk", role=Role.TEACHER, password_hash=HASH)
    )
    expect_integrity_error(
        db,
        User(name="x", email="hod2@usindh.edu.pk", role=Role.DEPARTMENT_HEAD, password_hash=HASH),
    )
    stored = db.scalar(select(User).where(User.email == "hod@usindh.edu.pk"))
    assert stored is not None and stored.role is Role.DEPARTMENT_HEAD and stored.is_active


def test_academic_relationships_and_rules(db: Session) -> None:
    department = make_department(db)
    user = make_user(db, "t1@usindh.edu.pk", Role.TEACHER, department_id=department.department_id)
    teacher = Teacher(
        teacher_id="T-001",
        user_id=user.user_id,
        department_id=department.department_id,
        designation="Lecturer",
    )
    student = Student(
        student_id="S-0001",
        roll_number="2023-SE-001",
        name="Ayesha Siddiqui",
        department_id=department.department_id,
        program="BS Software Engineering",
        semester=6,
    )
    course = Course(
        department_id=department.department_id,
        course_code="SE-361",
        course_title="Software Construction",
        semester=6,
        teacher_id="T-001",
    )
    db.add_all([teacher, student, course])
    db.flush()
    db.add(Enrollment(student_id="S-0001", course_id=course.course_id))
    db.flush()

    assert teacher.name == "Test User"
    assert course.weekly_sessions == 3 and course.requires_lab is False
    assert [d.department_name for d in [student.department, course.department]] == [
        "Software Engineering"
    ] * 2
    assert db.get(Student, "S-0001").enrollments[0].course.course_code == "SE-361"  # type: ignore[union-attr]

    expect_integrity_error(db, Enrollment(student_id="S-0001", course_id=course.course_id))
    expect_integrity_error(
        db,
        Student(
            student_id="S-0002",
            roll_number="r2",
            name="x",
            department_id=department.department_id,
            program="p",
            semester=9,
        ),
    )
    expect_integrity_error(
        db, Classroom(room_id="R-1", room_name="Room 1", capacity=0, room_type=RoomType.LECTURE)
    )
    expect_integrity_error(
        db,
        TeacherAvailability(
            teacher_id="T-001", day=Weekday.MONDAY, start_time=time(10), end_time=time(9)
        ),
    )


def test_timetable_rules(db: Session) -> None:
    department = make_department(db)
    hod = make_user(
        db, "hod@usindh.edu.pk", Role.DEPARTMENT_HEAD, department_id=department.department_id
    )
    teacher_user = make_user(
        db, "t1@usindh.edu.pk", Role.TEACHER, department_id=department.department_id
    )
    db.add(
        Teacher(
            teacher_id="T-001",
            user_id=teacher_user.user_id,
            department_id=department.department_id,
            designation="Lecturer",
        )
    )
    course = Course(
        department_id=department.department_id,
        course_code="SE-361",
        course_title="Software Construction",
        semester=6,
    )
    room = Classroom(room_id="L-002", room_name="Lab 2", capacity=60, room_type=RoomType.LAB)
    db.add_all([course, room])
    timetable = Timetable(
        department_id=department.department_id,
        semester=6,
        timetable_type=TimetableType.CLASS,
        version=1,
        start_date=date(2026, 9, 1),
        end_date=date(2027, 1, 15),
    )
    db.add(timetable)
    db.flush()
    assert timetable.status is TimetableStatus.DRAFT

    entry = TimetableEntry(
        timetable_id=timetable.timetable_id,
        course_id=course.course_id,
        teacher_id="T-001",
        room_id="L-002",
        date=date(2026, 9, 7),
        day=Weekday.MONDAY,
        start_time=time(8, 30),
        end_time=time(10),
    )
    db.add(entry)
    db.flush()
    assert timetable.entries == [entry] and entry.room.room_name == "Lab 2"

    # Same version twice, a published timetable without date, a rejection without reason.
    expect_integrity_error(
        db,
        Timetable(
            department_id=department.department_id,
            semester=6,
            timetable_type=TimetableType.CLASS,
            version=1,
            start_date=date(2026, 9, 1),
            end_date=date(2027, 1, 15),
        ),
    )
    expect_integrity_error(
        db,
        Timetable(
            department_id=department.department_id,
            semester=6,
            timetable_type=TimetableType.CLASS,
            version=2,
            status=TimetableStatus.PUBLISHED,
            start_date=date(2026, 9, 1),
            end_date=date(2027, 1, 15),
        ),
    )
    expect_integrity_error(
        db,
        Approval(
            timetable_id=timetable.timetable_id,
            reviewer_id=hod.user_id,
            decision=ApprovalDecision.REJECTED,
            reason="too short",
        ),
    )
    db.add(
        Approval(
            timetable_id=timetable.timetable_id,
            reviewer_id=hod.user_id,
            decision=ApprovalDecision.REJECTED,
            reason="Two papers overlap for batch 2023",
        )
    )

    db.add(
        ChangeHistory(
            timetable_id=timetable.timetable_id,
            entry_id=entry.entry_id,
            changed_by=hod.user_id,
            changed_by_role=Role.DEPARTMENT_HEAD,
            description="SE-361 · Mon 08:30",
            old_values={"room": "Room 112"},
            new_values={"room": "Lab 2"},
        )
    )
    db.flush()
    history = db.scalar(select(ChangeHistory))
    assert (
        history is not None
        and history.new_values == {"room": "Lab 2"}
        and history.user.email == "hod@usindh.edu.pk"
    )

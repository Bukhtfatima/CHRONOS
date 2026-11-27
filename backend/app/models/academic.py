"""Academic data (SRS 7.1: Teachers, Students, Courses, Enrollments, Classrooms,
TeacherAvailability) and academic sessions (FR-09)."""

from __future__ import annotations

from datetime import date, time
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    ForeignKey,
    Integer,
    SmallInteger,
    String,
    Time,
    UniqueConstraint,
    false,
    text,
)
from sqlalchemy.dialects.postgresql import ExcludeConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.app.models._types import pg_enum
from backend.app.models.enums import RoomType, Weekday
from backend.db.base import Base, CreatedAtMixin

if TYPE_CHECKING:
    from backend.app.models.people import Department, User
    from backend.app.models.requests import CorrectionRequest
    from backend.app.models.timetables import TimetableEntry


class Teacher(Base):
    __tablename__ = "teachers"

    # Institutional ID from the Excel template, e.g. "T-001".
    teacher_id: Mapped[str] = mapped_column(String(20), primary_key=True)
    # Every teacher has exactly one login account (the name lives on the user).
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id", ondelete="RESTRICT"), unique=True
    )
    department_id: Mapped[int] = mapped_column(
        ForeignKey("departments.department_id", ondelete="RESTRICT"), index=True
    )
    designation: Mapped[str] = mapped_column(String(100))

    user: Mapped[User] = relationship(back_populates="teacher", lazy="joined")
    department: Mapped[Department] = relationship(back_populates="teachers")
    courses: Mapped[list[Course]] = relationship(back_populates="teacher", passive_deletes="all")
    availability: Mapped[list[TeacherAvailability]] = relationship(
        back_populates="teacher", cascade="all, delete-orphan", passive_deletes=True
    )
    # SRS 7.2: a teacher has many timetable entries and correction requests.
    entries: Mapped[list[TimetableEntry]] = relationship(
        back_populates="teacher", passive_deletes="all"
    )
    correction_requests: Mapped[list[CorrectionRequest]] = relationship(
        back_populates="teacher", passive_deletes="all"
    )

    @property
    def name(self) -> str:
        return self.user.name


class Student(Base):
    """Academic record only: students have no login account (BR-16)."""

    __tablename__ = "students"
    __table_args__ = (CheckConstraint("semester BETWEEN 1 AND 8", name="semester_range"),)

    student_id: Mapped[str] = mapped_column(String(20), primary_key=True)
    department_id: Mapped[int] = mapped_column(
        ForeignKey("departments.department_id", ondelete="RESTRICT"), index=True
    )
    roll_number: Mapped[str] = mapped_column(String(30), unique=True)
    name: Mapped[str] = mapped_column(String(100))
    program: Mapped[str] = mapped_column(String(100))
    semester: Mapped[int] = mapped_column(SmallInteger)

    department: Mapped[Department] = relationship(back_populates="students")
    enrollments: Mapped[list[Enrollment]] = relationship(
        back_populates="student", cascade="all, delete-orphan", passive_deletes=True
    )


class Course(Base):
    __tablename__ = "courses"
    __table_args__ = (
        CheckConstraint("semester BETWEEN 1 AND 8", name="semester_range"),
        CheckConstraint("weekly_sessions BETWEEN 1 AND 10", name="weekly_sessions_range"),
    )

    course_id: Mapped[int] = mapped_column(primary_key=True)
    department_id: Mapped[int] = mapped_column(
        ForeignKey("departments.department_id", ondelete="RESTRICT"), index=True
    )
    course_code: Mapped[str] = mapped_column(String(20), unique=True)
    course_title: Mapped[str] = mapped_column(String(150))
    semester: Mapped[int] = mapped_column(SmallInteger)
    # Scheduling inputs (not in SRS 7.1, needed by the scheduler):
    # who teaches the course, how many classes per week, and whether it needs a lab room.
    teacher_id: Mapped[str | None] = mapped_column(
        ForeignKey("teachers.teacher_id", ondelete="SET NULL"), index=True
    )
    weekly_sessions: Mapped[int] = mapped_column(SmallInteger, server_default=text("3"))
    requires_lab: Mapped[bool] = mapped_column(Boolean, server_default=false())

    department: Mapped[Department] = relationship(back_populates="courses")
    teacher: Mapped[Teacher | None] = relationship(back_populates="courses")
    enrollments: Mapped[list[Enrollment]] = relationship(
        back_populates="course", cascade="all, delete-orphan", passive_deletes=True
    )


class Enrollment(Base):
    """Links a student to a course; used for student conflict detection (FR-24, FR-36)."""

    __tablename__ = "enrollments"
    __table_args__ = (UniqueConstraint("student_id", "course_id"),)

    enrollment_id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[str] = mapped_column(
        ForeignKey("students.student_id", ondelete="CASCADE"), index=True
    )
    course_id: Mapped[int] = mapped_column(
        ForeignKey("courses.course_id", ondelete="CASCADE"), index=True
    )

    student: Mapped[Student] = relationship(back_populates="enrollments")
    course: Mapped[Course] = relationship(back_populates="enrollments")


class Classroom(Base):
    __tablename__ = "classrooms"
    __table_args__ = (CheckConstraint("capacity BETWEEN 1 AND 1000", name="capacity_range"),)

    room_id: Mapped[str] = mapped_column(String(20), primary_key=True)
    room_name: Mapped[str] = mapped_column(String(50), unique=True)
    capacity: Mapped[int] = mapped_column(Integer)
    room_type: Mapped[RoomType] = mapped_column(pg_enum(RoomType, "room_type"))

    # SRS 7.2: one classroom is used by many timetable entries at different times.
    entries: Mapped[list[TimetableEntry]] = relationship(
        back_populates="room", passive_deletes="all"
    )


class TeacherAvailability(Base):
    """One period in which a teacher can teach (FR-12, FR-60)."""

    __tablename__ = "teacher_availability"
    __table_args__ = (
        CheckConstraint("end_time > start_time", name="end_after_start"),
        UniqueConstraint("teacher_id", "day", "start_time"),
    )

    availability_id: Mapped[int] = mapped_column(primary_key=True)
    teacher_id: Mapped[str] = mapped_column(
        ForeignKey("teachers.teacher_id", ondelete="CASCADE"), index=True
    )
    day: Mapped[Weekday] = mapped_column(pg_enum(Weekday, "weekday"))
    start_time: Mapped[time] = mapped_column(Time)
    end_time: Mapped[time] = mapped_column(Time)

    teacher: Mapped[Teacher] = relationship(back_populates="availability")


class AcademicSession(CreatedAtMixin, Base):
    """A term such as "Fall 2026" (FR-09). Timetables are generated for a session's dates.

    Sessions never overlap: an exclusion constraint on the date range guarantees it even for
    two saves at the same moment.
    """

    __tablename__ = "academic_sessions"
    __table_args__ = (
        CheckConstraint("end_date > start_date", name="end_after_start"),
        ExcludeConstraint(
            (text("daterange(start_date, end_date, '[]')"), "&&"),
            using="gist",
            name="ex_academic_sessions_no_overlap",
        ),
    )

    session_id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(50), unique=True)
    start_date: Mapped[date] = mapped_column(Date, index=True)
    end_date: Mapped[date] = mapped_column(Date)

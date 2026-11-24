"""Timetables, their entries and approval decisions (SRS 7.1: Timetables, TimetableEntries,
Approvals)."""

from __future__ import annotations

from datetime import date, datetime, time
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    Text,
    Time,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.app.models._types import pg_enum
from backend.app.models.enums import (
    ApprovalDecision,
    TimetableStatus,
    TimetableType,
    Weekday,
)
from backend.db.base import Base, CreatedAtMixin

if TYPE_CHECKING:
    from backend.app.models.academic import Classroom, Course, Teacher
    from backend.app.models.people import Department, User
    from backend.app.models.requests import ChangeHistory, CorrectionRequest


class Timetable(CreatedAtMixin, Base):
    __tablename__ = "timetables"
    __table_args__ = (
        # Each version number is unique per department, semester and type (NFR-12).
        UniqueConstraint("department_id", "semester", "timetable_type", "version"),
        CheckConstraint("semester BETWEEN 1 AND 8", name="semester_range"),
        CheckConstraint("version >= 1", name="version_positive"),
        CheckConstraint("end_date >= start_date", name="end_not_before_start"),
        CheckConstraint(
            "status <> 'PUBLISHED' OR published_at IS NOT NULL", name="published_has_date"
        ),
        Index("ix_timetables_lookup", "department_id", "semester", "timetable_type", "status"),
    )

    timetable_id: Mapped[int] = mapped_column(primary_key=True)
    department_id: Mapped[int] = mapped_column(
        ForeignKey("departments.department_id", ondelete="RESTRICT")
    )
    semester: Mapped[int] = mapped_column(SmallInteger)
    timetable_type: Mapped[TimetableType] = mapped_column(pg_enum(TimetableType, "timetable_type"))
    version: Mapped[int] = mapped_column(Integer)
    status: Mapped[TimetableStatus] = mapped_column(
        pg_enum(TimetableStatus, "timetable_status"), default=TimetableStatus.DRAFT
    )
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    # Examination length in minutes (FR-25); only for examination timetables.
    exam_duration_minutes: Mapped[int | None] = mapped_column(SmallInteger)
    created_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.user_id", ondelete="SET NULL"), index=True
    )
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    department: Mapped[Department] = relationship(back_populates="timetables")
    # SRS 7.2: one timetable has many entries and approval records.
    entries: Mapped[list[TimetableEntry]] = relationship(
        back_populates="timetable",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="TimetableEntry.entry_id",
    )
    approvals: Mapped[list[Approval]] = relationship(
        back_populates="timetable", cascade="all, delete-orphan", passive_deletes=True
    )


class TimetableEntry(Base):
    """One scheduled class or examination."""

    __tablename__ = "timetable_entries"
    __table_args__ = (
        CheckConstraint("end_time > start_time", name="end_after_start"),
        # Fast conflict checks (project performance rules).
        Index("ix_entries_timetable_day_start", "timetable_id", "day", "start_time"),
        Index("ix_entries_room_day_start", "room_id", "day", "start_time"),
        Index("ix_entries_teacher_day_start", "teacher_id", "day", "start_time"),
    )

    entry_id: Mapped[int] = mapped_column(primary_key=True)
    timetable_id: Mapped[int] = mapped_column(
        ForeignKey("timetables.timetable_id", ondelete="CASCADE")
    )
    course_id: Mapped[int] = mapped_column(
        ForeignKey("courses.course_id", ondelete="RESTRICT"), index=True
    )
    teacher_id: Mapped[str] = mapped_column(ForeignKey("teachers.teacher_id", ondelete="RESTRICT"))
    room_id: Mapped[str] = mapped_column(ForeignKey("classrooms.room_id", ondelete="RESTRICT"))
    # Date of the activity (BR-07); for weekly classes, the first occurrence in the term.
    date: Mapped[date] = mapped_column(Date)
    day: Mapped[Weekday] = mapped_column(pg_enum(Weekday, "weekday"))
    start_time: Mapped[time] = mapped_column(Time)
    end_time: Mapped[time] = mapped_column(Time)

    timetable: Mapped[Timetable] = relationship(back_populates="entries")
    course: Mapped[Course] = relationship(lazy="joined")
    teacher: Mapped[Teacher] = relationship(back_populates="entries", lazy="joined")
    room: Mapped[Classroom] = relationship(back_populates="entries", lazy="joined")
    # SRS 7.2: one entry has many change-history records.
    history: Mapped[list[ChangeHistory]] = relationship(
        back_populates="entry", passive_deletes="all"
    )
    correction_requests: Mapped[list[CorrectionRequest]] = relationship(
        back_populates="entry", cascade="all, delete-orphan", passive_deletes=True
    )


class Approval(Base):
    """An approve/reject decision by a Department Head (FR-48 – FR-51)."""

    __tablename__ = "approvals"
    __table_args__ = (
        # BR-13: a rejection needs a reason of at least 10 characters.
        CheckConstraint(
            "decision = 'APPROVED' OR char_length(btrim(coalesce(reason, ''))) >= 10",
            name="rejection_has_reason",
        ),
    )

    approval_id: Mapped[int] = mapped_column(primary_key=True)
    timetable_id: Mapped[int] = mapped_column(
        ForeignKey("timetables.timetable_id", ondelete="CASCADE"), index=True
    )
    reviewer_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id", ondelete="RESTRICT"), index=True
    )
    decision: Mapped[ApprovalDecision] = mapped_column(
        pg_enum(ApprovalDecision, "approval_decision")
    )
    reason: Mapped[str | None] = mapped_column(Text)
    decided_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    timetable: Mapped[Timetable] = relationship(back_populates="approvals")
    reviewer: Mapped[User] = relationship()

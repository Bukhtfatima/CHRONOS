"""Correction requests, change history and import history (SRS 7.1: CorrectionRequests,
ChangeHistory, ImportHistory)."""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String, Text, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.app.models._types import pg_enum
from backend.app.models.enums import CorrectionChangeType, CorrectionStatus, ImportStatus, Role
from backend.db.base import Base, CreatedAtMixin

if TYPE_CHECKING:
    from backend.app.models.academic import Teacher
    from backend.app.models.people import User
    from backend.app.models.timetables import Timetable, TimetableEntry


class CorrectionRequest(CreatedAtMixin, Base):
    """A teacher's request to change one of their timetable entries (FR-61 – FR-65)."""

    __tablename__ = "correction_requests"
    __table_args__ = (
        CheckConstraint(
            "char_length(btrim(description)) BETWEEN 1 AND 1000", name="description_length"
        ),
        CheckConstraint(
            "status = 'PENDING' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)",
            name="decided_has_reviewer",
        ),
    )

    request_id: Mapped[int] = mapped_column(primary_key=True)
    teacher_id: Mapped[str] = mapped_column(
        ForeignKey("teachers.teacher_id", ondelete="CASCADE"), index=True
    )
    entry_id: Mapped[int] = mapped_column(
        ForeignKey("timetable_entries.entry_id", ondelete="CASCADE"), index=True
    )
    change_type: Mapped[CorrectionChangeType] = mapped_column(
        pg_enum(CorrectionChangeType, "correction_change_type"),
        default=CorrectionChangeType.OTHER,
    )
    description: Mapped[str] = mapped_column(Text)
    status: Mapped[CorrectionStatus] = mapped_column(
        pg_enum(CorrectionStatus, "correction_status"), default=CorrectionStatus.PENDING, index=True
    )
    response: Mapped[str | None] = mapped_column(Text)
    reviewed_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.user_id", ondelete="SET NULL"), index=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    teacher: Mapped[Teacher] = relationship(back_populates="correction_requests", lazy="joined")
    entry: Mapped[TimetableEntry] = relationship(back_populates="correction_requests")
    reviewer: Mapped[User | None] = relationship()


class ChangeHistory(Base):
    """Audit trail of timetable changes and decisions (FR-66 – FR-69, NFR-10, BR-15)."""

    __tablename__ = "change_history"

    change_id: Mapped[int] = mapped_column(primary_key=True)
    # Timetable-level events (generate, approve, publish) have no entry.
    timetable_id: Mapped[int | None] = mapped_column(
        ForeignKey("timetables.timetable_id", ondelete="SET NULL"), index=True
    )
    entry_id: Mapped[int | None] = mapped_column(
        ForeignKey("timetable_entries.entry_id", ondelete="SET NULL"), index=True
    )
    changed_by: Mapped[int] = mapped_column(
        ForeignKey("users.user_id", ondelete="RESTRICT"), index=True
    )
    # The role at the time of the change (NFR-10), even if the account changes later.
    changed_by_role: Mapped[Role] = mapped_column(pg_enum(Role, "user_role"))
    description: Mapped[str] = mapped_column(String(200))
    old_values: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    new_values: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    changed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )

    timetable: Mapped[Timetable | None] = relationship()
    entry: Mapped[TimetableEntry | None] = relationship(back_populates="history")
    user: Mapped[User] = relationship(lazy="joined")


class ImportHistory(Base):
    """One Excel upload and its result (FR-22). SRS 7.2: an administrator uploads many files."""

    __tablename__ = "import_history"
    __table_args__ = (
        CheckConstraint(
            "total_rows >= 0 AND successful_rows >= 0 AND failed_rows >= 0",
            name="row_counts_not_negative",
        ),
    )

    import_id: Mapped[int] = mapped_column(primary_key=True)
    uploaded_by: Mapped[int] = mapped_column(
        ForeignKey("users.user_id", ondelete="RESTRICT"), index=True
    )
    # Display name only; uploads are never stored under the user's file name.
    file_name: Mapped[str] = mapped_column(String(255))
    status: Mapped[ImportStatus] = mapped_column(pg_enum(ImportStatus, "import_status"))
    total_rows: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    successful_rows: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    failed_rows: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    uploaded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )

    uploader: Mapped[User] = relationship(lazy="joined")


class ImportBatch(Base):
    """An uploaded workbook that passed the file checks and waits for "Import N valid rows".

    Holds the parsed cell values (never the file itself) so the confirm step can validate them
    again against the current database. Deleted after confirmation; expires after an hour.
    """

    __tablename__ = "import_batches"

    batch_id: Mapped[int] = mapped_column(primary_key=True)
    uploaded_by: Mapped[int] = mapped_column(
        ForeignKey("users.user_id", ondelete="CASCADE"), index=True
    )
    file_name: Mapped[str] = mapped_column(String(255))
    # {"Students": [{"row": 2, "values": {"student_id": "S-0001", ...}}, ...], ...}
    rows: Mapped[dict[str, Any]] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )

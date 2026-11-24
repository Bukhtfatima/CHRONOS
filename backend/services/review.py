"""Review workflow: single-entry edits and the approval chain (FR-41 – FR-52, BR-10 – BR-14).

DRAFT --submit--> PENDING_APPROVAL --approve--> APPROVED --publish--> PUBLISHED
          \\________________ reject __________/
Every step runs in ONE transaction and writes change history (NFR-08, NFR-10). Status changes
lock the timetable row, so a double click cannot approve or publish twice.
"""

from dataclasses import replace
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.app.models import (
    Approval,
    ApprovalDecision,
    ChangeHistory,
    Classroom,
    Teacher,
    Timetable,
    TimetableEntry,
    TimetableStatus,
    User,
)
from backend.app.schemas.review import UpdateEntryRequest
from backend.services.academic import department_scope
from backend.services.conflict_checker import CheckContext, check_entry
from backend.services.errors import ConflictError, InvalidDataError, NotFoundError, saving
from backend.services.scheduling_common import ConflictItem, time_range, weekday_of
from backend.services.timetables import (
    STATUS_TEXT,
    conflict_report,
    enrolled_students,
    entries_of,
    entry_facts,
    teacher_availability,
    timetable_name,
)

EDITABLE = {TimetableStatus.DRAFT, TimetableStatus.PENDING_APPROVAL}


def conflicts_payload(conflicts: list[ConflictItem]) -> dict[str, object]:
    return {
        "conflicts": [
            {
                "conflict_type": c.conflict_type.value,
                "description": c.description,
                "entry_ids": list(c.entry_ids),
            }
            for c in conflicts
        ]
    }


def _locked_timetable(db: Session, user: User, timetable_id: int) -> Timetable:
    timetable = db.get(Timetable, timetable_id, with_for_update=True, populate_existing=True)
    if timetable is None:
        raise NotFoundError("This timetable was not found.")
    department_scope(user, timetable.department_id)
    return timetable


def _history(
    db: Session,
    user: User,
    timetable: Timetable,
    description: str,
    old: dict[str, object],
    new: dict[str, object],
    entry_id: int | None = None,
) -> None:
    db.add(
        ChangeHistory(
            timetable_id=timetable.timetable_id,
            entry_id=entry_id,
            changed_by=user.user_id,
            changed_by_role=user.role,
            description=description,
            old_values=old,
            new_values=new,
        )
    )


def _change_status(
    db: Session,
    user: User,
    timetable: Timetable,
    status: TimetableStatus,
    extra: dict[str, object] | None = None,
) -> None:
    _history(
        db,
        user,
        timetable,
        timetable_name(timetable),
        {"status": STATUS_TEXT[timetable.status]},
        {"status": STATUS_TEXT[status], **(extra or {})},
    )
    timetable.status = status


# ---------------------------------------------------------------- single-entry edit


def _short_label(entry: TimetableEntry) -> str:
    return f"{entry.course.course_code} · {entry.day.value[:3].title()} {entry.start_time:%H:%M}"


def update_entry(
    db: Session, user: User, entry_id: int, body: UpdateEntryRequest
) -> TimetableEntry:
    """FR-41 – FR-46, BR-10, BR-11: validate first; on any conflict nothing changes."""
    entry = db.get(TimetableEntry, entry_id)
    if entry is None:
        raise NotFoundError("This timetable entry was not found.")
    timetable = _locked_timetable(db, user, entry.timetable_id)
    if timetable.status not in EDITABLE:
        raise ConflictError(
            "Only draft timetables and timetables waiting for approval can be edited."
        )

    room = entry.room
    if body.room_id is not None and body.room_id != entry.room_id:
        room = db.get(Classroom, body.room_id)
        if room is None:
            raise InvalidDataError("The selected room does not exist.")
    teacher = entry.teacher
    if body.teacher_id is not None and body.teacher_id != entry.teacher_id:
        teacher = db.get(Teacher, body.teacher_id)
        if teacher is None:
            raise InvalidDataError("The selected teacher does not exist.")
    new_date = body.date or entry.date
    new_day = weekday_of(new_date)
    if new_day is None:
        raise InvalidDataError("Classes and exams cannot be scheduled on a Sunday.")
    start = body.start_time or entry.start_time
    end = body.end_time or entry.end_time
    if end <= start:  # BR-07
        raise InvalidDataError("The end time must be after the start time.")

    entries = entries_of(db, timetable)
    others = [entry_facts(e) for e in entries if e.entry_id != entry.entry_id]
    candidate = replace(
        entry_facts(entry),
        room_id=room.room_id,
        room_name=room.room_name,
        room_capacity=room.capacity,
        teacher_id=teacher.teacher_id,
        teacher_name=teacher.name,
        date=new_date,
        day=new_day,
        start=start,
        end=end,
    )
    teacher_ids = sorted({e.teacher_id for e in entries} | {teacher.teacher_id})
    ctx = CheckContext(
        timetable_type=timetable.timetable_type,
        start_date=timetable.start_date,
        end_date=timetable.end_date,
        students_by_course=enrolled_students(db, sorted({e.course_id for e in entries})),
        availability=teacher_availability(db, teacher_ids),
    )
    conflicts = check_entry(candidate, others, ctx)
    if conflicts:
        db.rollback()  # release the lock; the entry stays exactly as it was (FR-45)
        raise ConflictError(
            "This change conflicts with the timetable. The entry was not changed.",
            extra=conflicts_payload(conflicts),
        )

    old_values: dict[str, object] = {}
    new_values: dict[str, object] = {}
    if room.room_id != entry.room_id:
        old_values["room"], new_values["room"] = entry.room.room_name, room.room_name
    if teacher.teacher_id != entry.teacher_id:
        old_values["teacher"], new_values["teacher"] = entry.teacher.name, teacher.name
    if new_date != entry.date:
        old_values["date"], new_values["date"] = entry.date.isoformat(), new_date.isoformat()
    if (start, end) != (entry.start_time, entry.end_time):
        old_values["time"] = time_range(entry.start_time, entry.end_time)
        new_values["time"] = time_range(start, end)
    if not new_values:
        db.rollback()
        return entry  # nothing changed, nothing recorded

    label = _short_label(entry)
    with saving(db):
        entry.room_id, entry.teacher_id = room.room_id, teacher.teacher_id
        entry.date, entry.day, entry.start_time, entry.end_time = new_date, new_day, start, end
        _history(db, user, timetable, label, old_values, new_values, entry_id=entry.entry_id)
    db.refresh(entry)
    return entry


# ---------------------------------------------------------------- approval chain


def submit_for_review(db: Session, user: User, timetable_id: int) -> Timetable:
    timetable = _locked_timetable(db, user, timetable_id)
    if timetable.status is not TimetableStatus.DRAFT:
        db.rollback()
        raise ConflictError("Only drafts can be sent to review.")
    with saving(db):
        _change_status(db, user, timetable, TimetableStatus.PENDING_APPROVAL)
    return timetable


def approve(db: Session, user: User, timetable_id: int) -> Timetable:
    """FR-48, BR-12: only a Department Head of the department; no conflicts may remain."""
    timetable = _locked_timetable(db, user, timetable_id)
    if timetable.status is not TimetableStatus.PENDING_APPROVAL:
        db.rollback()
        raise ConflictError("Only timetables waiting for approval can be approved.")
    conflicts = conflict_report(db, timetable)
    if conflicts:
        db.rollback()
        raise ConflictError(
            f"Resolve all {len(conflicts)} conflict(s) before approving.",
            extra=conflicts_payload(conflicts),
        )
    with saving(db):
        db.add(
            Approval(
                timetable_id=timetable.timetable_id,
                reviewer_id=user.user_id,
                decision=ApprovalDecision.APPROVED,
            )
        )
        _change_status(db, user, timetable, TimetableStatus.APPROVED)
    return timetable


def reject(db: Session, user: User, timetable_id: int, reason: str) -> Timetable:
    """FR-49, FR-50, BR-13: the reason (at least 10 characters) is saved with the decision."""
    timetable = _locked_timetable(db, user, timetable_id)
    if timetable.status not in EDITABLE:
        db.rollback()
        raise ConflictError("Only drafts and timetables waiting for approval can be rejected.")
    with saving(db):
        db.add(
            Approval(
                timetable_id=timetable.timetable_id,
                reviewer_id=user.user_id,
                decision=ApprovalDecision.REJECTED,
                reason=reason,
            )
        )
        _change_status(db, user, timetable, TimetableStatus.REJECTED, {"reason": reason})
    return timetable


def publish(db: Session, user: User, timetable_id: int) -> Timetable:
    """FR-52, BR-14, NFR-12: only APPROVED timetables. Version numbers are unique per
    department, semester and type, and earlier published versions stay accessible."""
    timetable = _locked_timetable(db, user, timetable_id)
    if timetable.status is not TimetableStatus.APPROVED:
        db.rollback()
        raise ConflictError("Only approved timetables can be published.")
    newer = db.scalar(
        select(Timetable.version).where(
            Timetable.department_id == timetable.department_id,
            Timetable.semester == timetable.semester,
            Timetable.timetable_type == timetable.timetable_type,
            Timetable.status == TimetableStatus.PUBLISHED,
            Timetable.version > timetable.version,
        )
    )
    if newer is not None:
        db.rollback()
        raise ConflictError(f"Version {newer} is already published, which is newer than this one.")
    with saving(db):
        timetable.published_at = datetime.now(UTC)
        _change_status(db, user, timetable, TimetableStatus.PUBLISHED)
    return timetable

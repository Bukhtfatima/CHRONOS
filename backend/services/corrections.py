"""Teacher correction requests (FR-61 – FR-65).

Teachers ask about their own entries in published timetables only; Department Heads see and
decide the requests of their department's teachers.
"""

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from backend.app.models import (
    CorrectionRequest,
    CorrectionStatus,
    Role,
    Teacher,
    TimetableEntry,
    TimetableStatus,
    User,
)
from backend.app.schemas.review import CorrectionCreate, CorrectionDecision, CorrectionOut
from backend.services.academic import department_scope
from backend.services.errors import ConflictError, ForbiddenError, NotFoundError, saving
from backend.services.scheduling_common import day_label, time_range


def entry_label(entry: TimetableEntry) -> str:
    when = time_range(entry.start_time, entry.end_time)
    return f"{entry.course.course_code} · {day_label(entry.day)} {when}"


def request_out(request: CorrectionRequest) -> CorrectionOut:
    return CorrectionOut(
        request_id=request.request_id,
        teacher_id=request.teacher_id,
        entry_id=request.entry_id,
        description=request.description,
        status=request.status,
        response=request.response,
        reviewed_by=request.reviewed_by,
        created_at=request.created_at,
        change_type=request.change_type,
        teacher_name=request.teacher.name,
        entry_label=entry_label(request.entry),
    )


def _own_teacher(user: User) -> Teacher:
    if user.teacher is None:
        raise ForbiddenError("Your account is not linked to a teacher record.")
    return user.teacher


def create(db: Session, user: User, body: CorrectionCreate) -> CorrectionRequest:
    teacher = _own_teacher(user)
    entry = db.get(TimetableEntry, body.entry_id)
    # Only the teacher's own classes in a published timetable can be questioned; anything
    # else looks like "not found", so drafts and other teachers' entries stay invisible.
    if (
        entry is None
        or entry.teacher_id != teacher.teacher_id
        or entry.timetable.status is not TimetableStatus.PUBLISHED
    ):
        raise NotFoundError("This timetable entry was not found.")
    request = CorrectionRequest(
        teacher_id=teacher.teacher_id,
        entry_id=entry.entry_id,
        change_type=body.change_type,
        description=body.description,
        status=CorrectionStatus.PENDING,
    )
    with saving(db):
        db.add(request)
    db.refresh(request)
    return request


def list_requests(
    db: Session, user: User, status: CorrectionStatus | None, timetable_id: int | None
) -> list[CorrectionRequest]:
    stmt = (
        select(CorrectionRequest)
        .join(CorrectionRequest.teacher)
        .join(CorrectionRequest.entry)
        # request_out reads the teacher's name and the entry's course: load them per page,
        # not per row (no N+1).
        .options(
            selectinload(CorrectionRequest.teacher).joinedload(Teacher.user),
            selectinload(CorrectionRequest.entry),
        )
        .order_by(CorrectionRequest.created_at.desc(), CorrectionRequest.request_id.desc())
    )
    if user.role is Role.TEACHER:
        stmt = stmt.where(CorrectionRequest.teacher_id == _own_teacher(user).teacher_id)
    else:
        department_id = department_scope(user, None)
        if department_id is not None:
            stmt = stmt.where(Teacher.department_id == department_id)
    if status is not None:
        stmt = stmt.where(CorrectionRequest.status == status)
    if timetable_id is not None:
        stmt = stmt.where(TimetableEntry.timetable_id == timetable_id)
    return list(db.scalars(stmt))


def decide(db: Session, user: User, request_id: int, body: CorrectionDecision) -> CorrectionRequest:
    """FR-64, FR-65: accept or reject with a remark the teacher can read."""
    # Lock only the request row: the teacher is eager-loaded with an outer join, which
    # PostgreSQL cannot lock.
    request = db.get(
        CorrectionRequest,
        request_id,
        with_for_update={"of": CorrectionRequest},
        populate_existing=True,
    )
    if request is None:
        raise NotFoundError("This request was not found.")
    department_scope(user, request.teacher.department_id)
    if request.status is not CorrectionStatus.PENDING:
        db.rollback()
        raise ConflictError("This request has already been decided.")
    with saving(db):
        request.status = CorrectionStatus(body.status)
        request.response = body.response
        request.reviewed_by = user.user_id
        request.reviewed_at = datetime.now(UTC)
    return request

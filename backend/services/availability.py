"""Teacher availability (FR-12, FR-60).

Teachers read and replace only their own availability; Department Heads read their
department's; administrators read and manage everyone's.
"""

from collections.abc import Sequence

from sqlalchemy import String, cast, delete, insert, or_, select
from sqlalchemy.orm import Session

from backend.app.models import Role, Teacher, TeacherAvailability, User
from backend.app.schemas import academic as schemas
from backend.app.schemas.common import PageParams
from backend.services.academic import department_scope
from backend.services.errors import ForbiddenError, InvalidDataError, NotFoundError, saving
from backend.services.pagination import like, paginate

DUPLICATE_SLOT = "This teacher already has a period starting at that time on that day."


def _own_teacher_id(user: User) -> str:
    if user.teacher is None:
        raise ForbiddenError("Your account is not linked to a teacher record.")
    return user.teacher.teacher_id


def list_availability(
    db: Session, user: User, params: PageParams, teacher_id: str | None = None
) -> tuple[Sequence[TeacherAvailability], int]:
    stmt = (
        select(TeacherAvailability)
        .join(TeacherAvailability.teacher)
        .order_by(
            TeacherAvailability.teacher_id,
            TeacherAvailability.day,
            TeacherAvailability.start_time,
        )
    )
    if user.role is Role.TEACHER:
        own = _own_teacher_id(user)
        if teacher_id and teacher_id.strip().upper() != own:
            raise ForbiddenError()
        teacher_id = own
    else:
        department_id = department_scope(user, params.department_id)
        if department_id is not None:
            stmt = stmt.where(Teacher.department_id == department_id)
    if teacher_id:
        stmt = stmt.where(TeacherAvailability.teacher_id == teacher_id.strip().upper())
    if params.search:
        pattern = like(params.search)
        stmt = stmt.where(
            or_(
                TeacherAvailability.teacher_id.ilike(pattern),
                cast(TeacherAvailability.day, String).ilike(pattern),
            )
        )
    return paginate(db, stmt, params)


def replace_availability(
    db: Session, user: User, body: schemas.ReplaceAvailabilityRequest
) -> list[TeacherAvailability]:
    """PUT /api/availability: replaces all periods of one teacher in a single transaction."""
    if user.role is Role.TEACHER and body.teacher_id != _own_teacher_id(user):
        raise ForbiddenError()
    if user.role is Role.DEPARTMENT_HEAD:
        raise ForbiddenError()
    if db.get(Teacher, body.teacher_id) is None:
        raise NotFoundError("This teacher was not found.")
    with saving(db, duplicate=DUPLICATE_SLOT):
        db.execute(
            delete(TeacherAvailability).where(TeacherAvailability.teacher_id == body.teacher_id)
        )
        if body.slots:
            db.execute(
                insert(TeacherAvailability),
                [
                    {
                        "teacher_id": body.teacher_id,
                        "day": slot.day,
                        "start_time": slot.start_time,
                        "end_time": slot.end_time,
                    }
                    for slot in body.slots
                ],
            )
    return list(
        db.scalars(
            select(TeacherAvailability)
            .where(TeacherAvailability.teacher_id == body.teacher_id)
            .order_by(TeacherAvailability.day, TeacherAvailability.start_time)
        )
    )


def _get(db: Session, availability_id: int) -> TeacherAvailability:
    record = db.get(TeacherAvailability, availability_id)
    if record is None:
        raise NotFoundError("This availability period was not found.")
    return record


def get_availability(db: Session, user: User, availability_id: int) -> TeacherAvailability:
    record = _get(db, availability_id)
    if user.role is Role.TEACHER and record.teacher_id != _own_teacher_id(user):
        raise ForbiddenError()
    if user.role is Role.DEPARTMENT_HEAD:
        department_scope(user, record.teacher.department_id)
    return record


def create_availability(db: Session, body: schemas.AvailabilityCreate) -> TeacherAvailability:
    if db.get(Teacher, body.teacher_id) is None:
        raise NotFoundError("This teacher was not found.")
    record = TeacherAvailability(**body.model_dump())
    with saving(db, duplicate=DUPLICATE_SLOT):
        db.add(record)
    return record


def update_availability(
    db: Session, availability_id: int, body: schemas.AvailabilityUpdate
) -> TeacherAvailability:
    record = _get(db, availability_id)
    changes = body.model_dump(exclude_unset=True, exclude_none=True)
    start = changes.get("start_time", record.start_time)
    end = changes.get("end_time", record.end_time)
    if end <= start:
        raise InvalidDataError("The end time must be after the start time.")
    with saving(db, duplicate=DUPLICATE_SLOT):
        for field, value in changes.items():
            setattr(record, field, value)
    return record


def delete_availability(db: Session, availability_id: int) -> None:
    record = _get(db, availability_id)
    with saving(db, deleting=True):
        db.delete(record)

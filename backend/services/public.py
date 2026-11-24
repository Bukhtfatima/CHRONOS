"""The public, read-only student viewer (FR-70 – FR-72, BR-16).

Only PUBLISHED timetables ever leave this module. Within a department, semester and type the
highest published version is the current one.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.app.models import Department, Timetable, TimetableStatus, TimetableType
from backend.services.errors import NotFoundError

NOTHING_PUBLISHED = "No published timetable is available yet."


def published_index(db: Session) -> tuple[list[Department], list[Timetable]]:
    departments = list(db.scalars(select(Department).order_by(Department.department_name)))
    published = list(
        db.scalars(
            select(Timetable)
            .where(Timetable.status == TimetableStatus.PUBLISHED)
            .order_by(
                Timetable.department_id,
                Timetable.semester,
                Timetable.timetable_type,
                Timetable.version.desc(),
            )
        )
    )
    return departments, published


def latest_published(
    db: Session, department_id: int, semester: int, timetable_type: TimetableType
) -> Timetable:
    timetable = db.scalar(
        select(Timetable)
        .where(
            Timetable.department_id == department_id,
            Timetable.semester == semester,
            Timetable.timetable_type == timetable_type,
            Timetable.status == TimetableStatus.PUBLISHED,
        )
        .order_by(Timetable.version.desc())
        .limit(1)
    )
    if timetable is None:
        raise NotFoundError(NOTHING_PUBLISHED)
    return timetable


def published_by_id(db: Session, timetable_id: int) -> Timetable:
    timetable = db.get(Timetable, timetable_id)
    if timetable is None or timetable.status is not TimetableStatus.PUBLISHED:
        raise NotFoundError(NOTHING_PUBLISHED)
    return timetable

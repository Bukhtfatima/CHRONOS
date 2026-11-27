"""Public showcase data (DEMO_MODE only): the seed data plus one published timetable.

Used by `prepare` (first start of an empty database) and `reset_demo` (nightly reset).
"""

from datetime import date

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from backend.app.models import Department, Role, User
from backend.app.schemas.timetables import GenerateTimetableRequest
from backend.config import Settings
from backend.scripts.seed import STAFF, TEACHERS, seed
from backend.services import review, timetables

# Shown on the sign-in page in demo mode: one account per role.
DEMO_ACCOUNTS: list[tuple[Role, str, str]] = [
    (STAFF[0][2], STAFF[0][0], STAFF[0][1]),
    (STAFF[1][2], STAFF[1][0], STAFF[1][1]),
    (Role.TEACHER, TEACHERS[0][1], TEACHERS[0][2]),
]
DEMO_TERM = (date(2026, 9, 1), date(2027, 1, 15))  # Fall 2026, as in the seed sessions


def require_demo(settings: Settings) -> str:
    if not settings.demo_mode or not settings.demo_password:
        raise RuntimeError("Demo data is only loaded with DEMO_MODE=true and a DEMO_PASSWORD.")
    return settings.demo_password


def load_demo(db: Session, settings: Settings) -> None:
    """Seed data with the shared demo password, then generate, approve and publish the
    Semester 6 class timetable so every page has something to show. Caller commits."""
    seed(db, password=require_demo(settings))
    db.commit()
    head = db.scalars(select(User).where(User.role == Role.DEPARTMENT_HEAD)).first()
    department = db.scalars(
        select(Department).where(Department.department_id == head.department_id)  # type: ignore[union-attr]
    ).one()
    request = GenerateTimetableRequest(
        timetable_type="CLASS",  # type: ignore[arg-type]
        department_id=department.department_id,
        semester=6,
        start_date=DEMO_TERM[0],
        end_date=DEMO_TERM[1],
    )
    timetable, conflicts = timetables.generate(db, head, settings, request)  # type: ignore[arg-type]
    if conflicts:
        return  # leave the draft for the Department Head to review
    review.submit_for_review(db, head, timetable.timetable_id)  # type: ignore[arg-type]
    review.approve(db, head, timetable.timetable_id)  # type: ignore[arg-type]
    review.publish(db, head, timetable.timetable_id)  # type: ignore[arg-type]


def wipe(db: Session) -> None:
    """Empties every application table (not the migration history). Demo mode only."""
    tables = db.scalars(
        text(
            "SELECT tablename FROM pg_tables WHERE schemaname = 'public' "
            "AND tablename <> 'alembic_version'"
        )
    ).all()
    if tables:
        names = ", ".join(f'"{name}"' for name in tables)  # names come from the catalog
        db.execute(text(f"TRUNCATE {names} RESTART IDENTITY CASCADE"))
    db.commit()

"""Change history (FR-66 – FR-69, NFR-10): who changed what, when, from what to what."""

from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from backend.app.models import ChangeHistory, Timetable, User
from backend.app.schemas.common import PageParams
from backend.app.schemas.review import ChangeHistoryOut
from backend.services.academic import department_scope
from backend.services.pagination import paginate


def history_out(item: ChangeHistory) -> ChangeHistoryOut:
    return ChangeHistoryOut(
        change_id=item.change_id,
        timetable_id=item.timetable_id,
        entry_id=item.entry_id,
        changed_by=item.changed_by,
        changed_by_name=item.user.name,
        changed_by_role=item.changed_by_role,
        description=item.description,
        old_values=item.old_values,
        new_values=item.new_values,
        changed_at=item.changed_at,
    )


def list_history(
    db: Session,
    user: User,
    params: PageParams,
    *,
    timetable_id: int | None = None,
    entry_id: int | None = None,
    changed_by: int | None = None,
) -> tuple[Sequence[ChangeHistory], int]:
    """Newest first. Department Heads see their own department's history only."""
    stmt = (
        select(ChangeHistory)
        .outerjoin(ChangeHistory.timetable)
        .options(joinedload(ChangeHistory.user))
        .order_by(ChangeHistory.changed_at.desc(), ChangeHistory.change_id.desc())
    )
    department_id = department_scope(user, params.department_id)
    if department_id is not None:
        stmt = stmt.where(Timetable.department_id == department_id)
    if timetable_id is not None:
        stmt = stmt.where(ChangeHistory.timetable_id == timetable_id)
    if entry_id is not None:
        stmt = stmt.where(ChangeHistory.entry_id == entry_id)
    if changed_by is not None:
        stmt = stmt.where(ChangeHistory.changed_by == changed_by)
    return paginate(db, stmt, params)

"""Entry edits, correction requests and change history.

PATCH /api/timetable-entries/{id}, /api/correction-requests, /api/change-history.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, status

from backend.api.deps import DbSession, require_role
from backend.api.roles import AnyStaff, Paging
from backend.app.models import CorrectionStatus, Role, User
from backend.app.routers.timetables import entry_out
from backend.app.schemas.common import Page
from backend.app.schemas.review import (
    ChangeHistoryOut,
    CorrectionCreate,
    CorrectionDecision,
    CorrectionOut,
    UpdateEntryRequest,
)
from backend.app.schemas.timetables import TimetableEntryOut
from backend.services import corrections, history, review

HeadOfDepartment = Annotated[User, Depends(require_role(Role.DEPARTMENT_HEAD))]
TeacherUser = Annotated[User, Depends(require_role(Role.TEACHER))]
HistoryReader = Annotated[User, Depends(require_role(Role.ADMINISTRATOR, Role.DEPARTMENT_HEAD))]
IntId = Annotated[int, Path(ge=1)]

entries = APIRouter(prefix="/timetable-entries", tags=["timetables"])
requests = APIRouter(prefix="/correction-requests", tags=["correction requests"])
changes = APIRouter(prefix="/change-history", tags=["change history"])


@entries.patch("/{entry_id}", response_model=TimetableEntryOut)
def update_entry(
    db: DbSession, user: HeadOfDepartment, entry_id: IntId, body: UpdateEntryRequest
) -> TimetableEntryOut:
    """Changes one entry only (BR-11). Conflicting changes are refused with 409 and the
    conflicts; the entry then stays exactly as it was (FR-45)."""
    return entry_out(review.update_entry(db, user, entry_id, body))


@requests.get("", response_model=list[CorrectionOut])
def list_correction_requests(
    db: DbSession,
    user: AnyStaff,
    status_filter: Annotated[CorrectionStatus | None, Query(alias="status")] = None,
    timetable_id: Annotated[int | None, Query(ge=1)] = None,
) -> list[CorrectionOut]:
    """Teachers: their own requests. Department Heads: their department's requests."""
    items = corrections.list_requests(db, user, status_filter, timetable_id)
    return [corrections.request_out(r) for r in items]


@requests.post("", response_model=CorrectionOut, status_code=status.HTTP_201_CREATED)
def create_correction_request(
    db: DbSession, user: TeacherUser, body: CorrectionCreate
) -> CorrectionOut:
    """Saved with status PENDING (FR-61, TC-21)."""
    return corrections.request_out(corrections.create(db, user, body))


@requests.post("/{request_id}/decision", response_model=CorrectionOut)
def decide_correction_request(
    db: DbSession, user: HeadOfDepartment, request_id: IntId, body: CorrectionDecision
) -> CorrectionOut:
    return corrections.request_out(corrections.decide(db, user, request_id, body))


@changes.get("", response_model=Page[ChangeHistoryOut])
def list_change_history(
    db: DbSession,
    user: HistoryReader,
    params: Paging,
    timetable_id: Annotated[int | None, Query(ge=1)] = None,
    entry_id: Annotated[int | None, Query(ge=1)] = None,
    changed_by: Annotated[int | None, Query(ge=1)] = None,
) -> Page[ChangeHistoryOut]:
    items, total = history.list_history(
        db, user, params, timetable_id=timetable_id, entry_id=entry_id, changed_by=changed_by
    )
    return Page[ChangeHistoryOut](
        items=[history.history_out(i) for i in items],
        total=total,
        page=params.page,
        page_size=params.page_size,
    )


routers = [entries, requests, changes]

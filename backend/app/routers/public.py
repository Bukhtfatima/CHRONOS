"""/api/public/timetables – the only data route without login (FR-70 – FR-72, BR-16).

Read-only, published timetables only, rate-limited to 60 requests per minute per IP.
"""

from typing import Annotated, Literal

from fastapi import APIRouter, Path, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from backend.api.deps import DbSession
from backend.app.models import Department, TimetableType
from backend.app.routers.timetables import entry_out, export_response
from backend.app.schemas.academic import DepartmentOut
from backend.app.schemas.review import PublicIndexOut, PublicTimetableOut, PublishedSummaryOut
from backend.app.schemas.timetables import TimetableOut
from backend.core.rate_limit import limiter
from backend.services import export, public, timetables
from backend.services.errors import InvalidDataError

router = APIRouter(prefix="/public", tags=["public"])
PUBLIC_RATE_LIMIT = "60/minute"


def _timetable_out(
    db: Session, department_id: int, semester: int, kind: TimetableType
) -> PublicTimetableOut:
    timetable = public.latest_published(db, department_id, semester, kind)
    department = db.get(Department, timetable.department_id)
    return PublicTimetableOut(
        timetable=TimetableOut.model_validate(timetable),
        entries=[entry_out(e) for e in timetables.entries_of(db, timetable)],
        department_name=department.department_name if department else "",
    )


@router.get("/timetables", response_model=PublicIndexOut | PublicTimetableOut)
@limiter.limit(PUBLIC_RATE_LIMIT)
def public_timetables(
    request: Request,
    db: DbSession,
    department_id: Annotated[int | None, Query(ge=1)] = None,
    semester: Annotated[int | None, Query(ge=1, le=8)] = None,
    timetable_type: Annotated[TimetableType | None, Query()] = None,
) -> PublicIndexOut | PublicTimetableOut:
    """Without filters: departments and the list of published versions (for the filters).
    With department_id, semester and timetable_type: the latest PUBLISHED version, or 404
    "No published timetable is available yet." Drafts and rejected versions never appear."""
    filters = (department_id, semester, timetable_type)
    if all(value is None for value in filters):
        departments, published = public.published_index(db)
        return PublicIndexOut(
            departments=[DepartmentOut.model_validate(d) for d in departments],
            published=[PublishedSummaryOut.model_validate(t) for t in published],
        )
    if any(value is None for value in filters):
        raise InvalidDataError("Choose a department, a semester and a timetable type.")
    return _timetable_out(db, department_id, semester, timetable_type)  # type: ignore[arg-type]


@router.get(
    "/timetables/{timetable_id}/export",
    response_class=StreamingResponse,
    responses={200: {"content": {export.PDF_MEDIA_TYPE: {}}}},
)
@limiter.limit(PUBLIC_RATE_LIMIT)
def public_timetable_pdf(
    request: Request,
    db: DbSession,
    timetable_id: Annotated[int, Path(ge=1)],
    fmt: Annotated[Literal["pdf"], Query(alias="format")] = "pdf",
) -> StreamingResponse:
    """Students download the PDF of a PUBLISHED timetable; anything else is "not found"."""
    return export_response(public.published_by_id(db, timetable_id), db, export.ExportFormat.PDF)

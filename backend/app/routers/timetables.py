"""/api/timetables – generate, list, detail and validate (FR-23 – FR-40)."""

from collections.abc import Sequence
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from backend.api.deps import AppSettings, DbSession, require_role
from backend.api.roles import AnyStaff
from backend.app.models import Role, Timetable, TimetableEntry, TimetableStatus, TimetableType, User
from backend.app.schemas import timetables as s
from backend.app.schemas.review import RejectRequest
from backend.services import export, review
from backend.services import timetables as service
from backend.services.conflict_checker import count_by_type
from backend.services.scheduling_common import ConflictItem

router = APIRouter(prefix="/timetables", tags=["timetables"])
HeadOfDepartment = Annotated[User, Depends(require_role(Role.DEPARTMENT_HEAD))]
TeacherUser = Annotated[User, Depends(require_role(Role.TEACHER))]
TimetableId = Annotated[int, Path(ge=1)]


def entry_out(entry: TimetableEntry) -> s.TimetableEntryOut:
    return s.TimetableEntryOut(
        entry_id=entry.entry_id,
        timetable_id=entry.timetable_id,
        course_id=entry.course_id,
        teacher_id=entry.teacher_id,
        room_id=entry.room_id,
        date=entry.date,
        day=entry.day,
        start_time=entry.start_time,
        end_time=entry.end_time,
        course_code=entry.course.course_code,
        course_title=entry.course.course_title,
        teacher_name=entry.teacher.name,
        room_name=entry.room.room_name,
    )


def report_out(timetable: Timetable, conflicts: Sequence[ConflictItem]) -> s.ConflictReportOut:
    return s.ConflictReportOut(
        timetable_id=timetable.timetable_id,
        conflicts=[
            s.ConflictOut(
                conflict_type=c.conflict_type,
                description=c.description,
                entry_ids=list(c.entry_ids),
            )
            for c in conflicts
        ],
        counts=count_by_type(conflicts),  # type: ignore[arg-type]
    )


def export_response(
    timetable: Timetable, db: Session, fmt: export.ExportFormat
) -> StreamingResponse:
    """Builds the file in memory and streams it with a safe attachment filename."""
    file = export.export(
        timetable, timetable.department.department_name, service.entries_of(db, timetable), fmt
    )
    return StreamingResponse(
        iter([file.content]),
        media_type=file.media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{file.filename}"',
            "Content-Length": str(len(file.content)),
            "Cache-Control": "no-store",
        },
    )


def with_entries(db: Session, timetable: Timetable) -> s.TimetableWithEntriesOut:
    return s.TimetableWithEntriesOut(
        timetable=s.TimetableOut.model_validate(timetable),
        entries=[entry_out(e) for e in service.entries_of(db, timetable)],
    )


@router.post(
    "/generate", response_model=s.GenerateTimetableResponse, status_code=status.HTTP_201_CREATED
)
def generate_timetable(
    db: DbSession, settings: AppSettings, user: HeadOfDepartment, body: s.GenerateTimetableRequest
) -> s.GenerateTimetableResponse:
    """Builds a new DRAFT (Department Head, own department) and checks it for conflicts."""
    timetable, conflicts = service.generate(db, user, settings, body)
    detail = with_entries(db, timetable)
    return s.GenerateTimetableResponse(
        timetable=detail.timetable,
        entries=detail.entries,
        conflicts=report_out(timetable, conflicts),
    )


@router.get("", response_model=list[s.TimetableOut])
def list_timetables(
    db: DbSession,
    user: AnyStaff,
    department_id: Annotated[int | None, Query(ge=1)] = None,
    semester: Annotated[int | None, Query(ge=1, le=8)] = None,
    timetable_type: Annotated[TimetableType | None, Query()] = None,
    status_filter: Annotated[TimetableStatus | None, Query(alias="status")] = None,
) -> list[s.TimetableOut]:
    """Newest first. Teachers only receive published timetables of their department."""
    timetables = service.list_timetables(
        db,
        user,
        department_id=department_id,
        semester=semester,
        timetable_type=timetable_type,
        status=status_filter,
    )
    return [s.TimetableOut.model_validate(t) for t in timetables]


@router.get("/mine", response_model=list[s.TimetableWithEntriesOut])
def my_timetable(
    db: DbSession,
    user: TeacherUser,
    timetable_type: Annotated[TimetableType, Query()] = TimetableType.CLASS,
) -> list[s.TimetableWithEntriesOut]:
    """My Timetable: per semester, the latest published version with only my entries."""
    return [
        s.TimetableWithEntriesOut(
            timetable=s.TimetableOut.model_validate(timetable),
            entries=[entry_out(e) for e in entries],
        )
        for timetable, entries in service.my_timetable(db, user, timetable_type)
    ]


@router.get("/{timetable_id}", response_model=s.TimetableWithEntriesOut)
def get_timetable(
    db: DbSession, user: AnyStaff, timetable_id: TimetableId
) -> s.TimetableWithEntriesOut:
    return with_entries(db, service.get_timetable(db, user, timetable_id))


@router.get(
    "/{timetable_id}/export",
    response_class=StreamingResponse,
    responses={200: {"content": {export.XLSX_MEDIA_TYPE: {}, export.PDF_MEDIA_TYPE: {}}}},
)
def export_timetable(
    db: DbSession,
    user: AnyStaff,
    timetable_id: TimetableId,
    fmt: Annotated[export.ExportFormat, Query(alias="format")],
) -> StreamingResponse:
    """FR-55 – FR-59: Excel or PDF. Teachers can only export published timetables."""
    return export_response(service.get_timetable(db, user, timetable_id), db, fmt)


@router.post("/{timetable_id}/validate", response_model=s.ConflictReportOut)
def validate_timetable(
    db: DbSession, user: AnyStaff, timetable_id: TimetableId
) -> s.ConflictReportOut:
    """Runs every conflict check again on the saved timetable (FR-36 – FR-40)."""
    timetable, conflicts = service.validate(db, user, timetable_id)
    return report_out(timetable, conflicts)


# ---------------------------------------------------------------- approval chain (FR-47 – FR-52)


@router.post("/{timetable_id}/submit", response_model=s.TimetableOut)
def submit_for_review(
    db: DbSession, user: HeadOfDepartment, timetable_id: TimetableId
) -> s.TimetableOut:
    """ "Send to review": DRAFT -> PENDING_APPROVAL."""
    return s.TimetableOut.model_validate(review.submit_for_review(db, user, timetable_id))


@router.post("/{timetable_id}/approve", response_model=s.TimetableOut)
def approve_timetable(
    db: DbSession, user: HeadOfDepartment, timetable_id: TimetableId
) -> s.TimetableOut:
    """BR-12: Department Head of this department only; every conflict must be resolved."""
    return s.TimetableOut.model_validate(review.approve(db, user, timetable_id))


@router.post("/{timetable_id}/reject", response_model=s.TimetableOut)
def reject_timetable(
    db: DbSession, user: HeadOfDepartment, timetable_id: TimetableId, body: RejectRequest
) -> s.TimetableOut:
    """BR-13: a reason of at least 10 characters is required and saved."""
    return s.TimetableOut.model_validate(review.reject(db, user, timetable_id, body.reason))


@router.post("/{timetable_id}/publish", response_model=s.TimetableOut)
def publish_timetable(
    db: DbSession, user: HeadOfDepartment, timetable_id: TimetableId
) -> s.TimetableOut:
    """BR-14: only approved timetables are published to teachers and students."""
    return s.TimetableOut.model_validate(review.publish(db, user, timetable_id))

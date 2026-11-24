"""/api/import – Excel template, upload (validate), confirm and history (FR-14 – FR-22)."""

from typing import Annotated

from fastapi import APIRouter, File, Path, UploadFile
from fastapi.responses import Response
from sqlalchemy import select

from backend.api.deps import DbSession
from backend.api.roles import AdminUser, Paging
from backend.app.models import ImportHistory
from backend.app.schemas.common import Page
from backend.app.schemas.imports import (
    ImportHistoryOut,
    ImportRowErrorOut,
    ImportValidationResultOut,
)
from backend.services import excel_import
from backend.services.pagination import paginate

router = APIRouter(prefix="/import", tags=["import"])
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
READ_CHUNK = 1024 * 1024


def _history_out(item: ImportHistory) -> ImportHistoryOut:
    return ImportHistoryOut(
        import_id=item.import_id,
        uploaded_by=item.uploaded_by,
        uploaded_by_name=item.uploader.name,
        file_name=item.file_name,
        status=item.status,
        total_rows=item.total_rows,
        successful_rows=item.successful_rows,
        failed_rows=item.failed_rows,
        uploaded_at=item.uploaded_at,
    )


async def _read_limited(upload: UploadFile) -> bytes:
    """Reads at most 10 MB + 1 byte, so an oversized file is rejected without loading it all."""
    data = bytearray()
    while chunk := await upload.read(READ_CHUNK):
        data.extend(chunk)
        if len(data) > excel_import.MAX_FILE_BYTES:
            raise excel_import.FileTooLargeError
    return bytes(data)


@router.get("/template")
def download_template(user: AdminUser) -> Response:
    return Response(
        content=excel_import.build_template(),
        media_type=XLSX,
        headers={"Content-Disposition": 'attachment; filename="chronos_template.xlsx"'},
    )


@router.post("/excel", response_model=ImportValidationResultOut)
async def upload_excel(
    db: DbSession, user: AdminUser, file: Annotated[UploadFile, File()]
) -> ImportValidationResultOut:
    """Checks and validates the workbook. Nothing is imported until it is confirmed."""
    try:
        data = await _read_limited(file)
    finally:
        await file.close()
    batch, report = excel_import.upload(db, user, file.filename or "", data)
    return ImportValidationResultOut(
        import_id=batch.batch_id,
        file_name=batch.file_name,
        total_rows=report.total_rows,
        valid_rows=report.valid_rows,
        invalid_rows=report.invalid_rows,
        errors=[ImportRowErrorOut(**e.as_dict()) for e in report.errors],
        error_count=report.error_count,
    )


@router.post("/excel/{import_id}/confirm", response_model=ImportHistoryOut)
def confirm_import(
    db: DbSession, user: AdminUser, import_id: Annotated[int, Path(ge=1)]
) -> ImportHistoryOut:
    """Saves the valid rows (invalid rows are skipped and never saved)."""
    return _history_out(excel_import.confirm(db, user, import_id))


@router.get("/history", response_model=Page[ImportHistoryOut])
def import_history(db: DbSession, user: AdminUser, params: Paging) -> Page[ImportHistoryOut]:
    stmt = select(ImportHistory).order_by(
        ImportHistory.uploaded_at.desc(), ImportHistory.import_id.desc()
    )
    items, total = paginate(db, stmt, params)
    return Page[ImportHistoryOut](
        items=[_history_out(item) for item in items],
        total=total,
        page=params.page,
        page_size=params.page_size,
    )

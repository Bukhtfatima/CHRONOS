"""Excel import schemas (frontend/src/types/importHistory.ts)."""

from datetime import datetime

from backend.app.models import ImportStatus
from backend.app.schemas.common import ApiModel


class ImportRowErrorOut(ApiModel):
    row: int
    sheet: str
    column: str
    problem: str


class ImportValidationResultOut(ApiModel):
    """Upload summary shown before the import is confirmed (BR-09)."""

    import_id: int
    file_name: str
    total_rows: int
    valid_rows: int
    invalid_rows: int
    errors: list[ImportRowErrorOut]
    # When more problems exist than are listed (the list is capped).
    error_count: int


class ImportHistoryOut(ApiModel):
    import_id: int
    uploaded_by: int
    uploaded_by_name: str
    file_name: str
    status: ImportStatus
    total_rows: int
    successful_rows: int
    failed_rows: int
    uploaded_at: datetime

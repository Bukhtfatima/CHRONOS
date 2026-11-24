"""Review workflow schemas: entry edits, decisions, correction requests, history, public view.

Shapes match frontend/src/types (timetableEntry, approval, correctionRequest, changeHistory,
timetable PublicTimetable*)."""

import datetime as dt
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, Field, model_validator

from backend.app.models import (
    CorrectionChangeType,
    CorrectionStatus,
    Role,
    TimetableType,
)
from backend.app.schemas.academic import DepartmentOut, RecordId
from backend.app.schemas.common import ApiModel, StrictModel, Time24
from backend.app.schemas.timetables import TimetableEntryOut, TimetableOut

MIN_REASON_LENGTH = 10  # BR-13


def _trimmed(min_length: int, max_length: int):  # type: ignore[no-untyped-def]
    def check(value: str) -> str:
        value = value.strip()
        if len(value) < min_length:
            raise ValueError(f"Write at least {min_length} characters.")
        if len(value) > max_length:
            raise ValueError(f"Write at most {max_length} characters.")
        return value

    return AfterValidator(check)


Reason = Annotated[str, Field(max_length=2000), _trimmed(MIN_REASON_LENGTH, 1000)]
Remark = Annotated[str, Field(max_length=2000), _trimmed(1, 1000)]


class UpdateEntryRequest(StrictModel):
    """FR-42: only room, date (and so the day), time and teacher can change."""

    room_id: RecordId | None = None
    date: Annotated[dt.date, Field(strict=False)] | None = None
    start_time: Time24 | None = None
    end_time: Time24 | None = None
    teacher_id: RecordId | None = None

    @model_validator(mode="after")
    def _something(self) -> "UpdateEntryRequest":
        if not self.model_fields_set:
            raise ValueError("Nothing to change.")
        return self


class RejectRequest(StrictModel):
    reason: Reason


# ---------------------------------------------------------------- correction requests


class CorrectionCreate(StrictModel):
    entry_id: Annotated[int, Field(ge=1)]
    change_type: Annotated[CorrectionChangeType, Field(strict=False)]
    description: Reason


class CorrectionDecision(StrictModel):
    status: Literal["ACCEPTED", "REJECTED"]
    response: Remark


class CorrectionOut(ApiModel):
    request_id: int
    teacher_id: str
    entry_id: int
    description: str
    status: CorrectionStatus
    response: str | None
    reviewed_by: int | None
    created_at: datetime
    change_type: CorrectionChangeType
    teacher_name: str
    # e.g. "SE-361 · Tuesday 10:00 – 11:30"
    entry_label: str


# ---------------------------------------------------------------- change history


class ChangeHistoryOut(ApiModel):
    change_id: int
    timetable_id: int | None
    entry_id: int | None
    changed_by: int
    changed_by_name: str
    changed_by_role: Role
    description: str
    old_values: dict[str, Any]
    new_values: dict[str, Any]
    changed_at: datetime


# ---------------------------------------------------------------- public viewer (no login)


class PublishedSummaryOut(ApiModel):
    timetable_id: int
    department_id: int
    semester: int
    timetable_type: TimetableType
    version: int
    published_at: datetime | None


class PublicIndexOut(ApiModel):
    departments: list[DepartmentOut]
    published: list[PublishedSummaryOut]


class PublicTimetableOut(ApiModel):
    timetable: TimetableOut
    entries: list[TimetableEntryOut]
    department_name: str

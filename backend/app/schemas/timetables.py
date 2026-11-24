"""Timetable schemas. Shapes match frontend/src/types/timetable.ts and timetableEntry.ts."""

from datetime import date, datetime
from typing import Annotated

from pydantic import Field, model_validator

from backend.app.models import TimetableStatus, TimetableType, Weekday
from backend.app.schemas.common import ApiModel, StrictModel, Time24
from backend.services.scheduling_common import ConflictType

# JSON sends these as strings; accept that while numbers stay strict.
KindField = Annotated[TimetableType, Field(strict=False)]
DateField = Annotated[date, Field(strict=False)]
MAX_PERIOD_DAYS = 366


class GenerateTimetableRequest(StrictModel):
    timetable_type: KindField
    department_id: Annotated[int, Field(ge=1)]
    semester: Annotated[int, Field(ge=1, le=8)]
    start_date: DateField
    end_date: DateField
    # FR-25: length of each examination (minutes). Ignored for class timetables.
    exam_duration_minutes: Annotated[int, Field(ge=60, le=180)] | None = None

    @model_validator(mode="after")
    def _period(self) -> "GenerateTimetableRequest":
        if self.end_date <= self.start_date:
            raise ValueError("The end date must be after the start date.")
        if (self.end_date - self.start_date).days > MAX_PERIOD_DAYS:
            raise ValueError("The period can be at most one year long.")
        return self


class TimetableOut(ApiModel):
    timetable_id: int
    department_id: int
    semester: int
    timetable_type: TimetableType
    version: int
    status: TimetableStatus
    start_date: date
    end_date: date
    exam_duration_minutes: int | None
    created_at: datetime
    published_at: datetime | None


class TimetableEntryOut(ApiModel):
    entry_id: int
    timetable_id: int
    course_id: int
    teacher_id: str
    room_id: str
    date: date
    day: Weekday
    start_time: Time24
    end_time: Time24
    # Joined display fields.
    course_code: str
    course_title: str
    teacher_name: str
    room_name: str


class TimetableWithEntriesOut(ApiModel):
    timetable: TimetableOut
    entries: list[TimetableEntryOut]


class ConflictOut(ApiModel):
    conflict_type: ConflictType
    description: str
    entry_ids: list[int]


class ConflictReportOut(ApiModel):
    timetable_id: int
    conflicts: list[ConflictOut]
    counts: dict[ConflictType, int]


class GenerateTimetableResponse(TimetableWithEntriesOut):
    conflicts: ConflictReportOut

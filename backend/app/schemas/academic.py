"""Academic data schemas. Output shapes match frontend/src/types exactly; request bodies match
the Academic Data forms (frontend/src/pages/admin/AcademicDataPage/tabs.ts)."""

import datetime as dt
from itertools import pairwise
from typing import Annotated

from pydantic import Field, model_validator

from backend.app.models import RoomType, Weekday
from backend.app.schemas.auth import Email, StrongPassword
from backend.app.schemas.common import ApiModel, Code, StrictModel, Text, Time24

# Institutional IDs: letters, digits and dashes, e.g. S-0001, T-001, R-112, LAB-2.
RecordId = Code(r"^[A-Z0-9][A-Z0-9-]{0,19}$", "Use letters, digits and dashes only (e.g. S-0001).")
CourseCode = Code(
    r"^[A-Z]{2,4}-\d{3}[A-Z]?$", "Use a course code like SE-361, or SE-361L for a lab."
)
Semester = Annotated[int, Field(ge=1, le=8)]
DepartmentId = Annotated[int, Field(ge=1)]
# Enums arrive as JSON strings ("MONDAY", "LAB"): allow that while numbers stay strict.
Day = Annotated[Weekday, Field(strict=False)]
RoomKind = Annotated[RoomType, Field(strict=False)]


# ---------------------------------------------------------------- departments


class DepartmentOut(ApiModel):
    department_id: int
    department_name: str


class DepartmentCreate(StrictModel):
    department_name: Text(100, 2)


class DepartmentUpdate(StrictModel):
    department_name: Text(100, 2) | None = None


# ---------------------------------------------------------------- students


class StudentOut(ApiModel):
    student_id: str
    department_id: int
    roll_number: str
    name: str
    program: str
    semester: int


class StudentCreate(StrictModel):
    student_id: RecordId
    roll_number: Code(r"^[A-Z0-9][A-Z0-9/-]{0,29}$", "Use a roll number like 2023-SE-001.", 30)
    name: Text(100, 2)
    department_id: DepartmentId
    program: Text(100, 2)
    semester: Semester


class StudentUpdate(StrictModel):
    """The student ID cannot change (it is the record's identity)."""

    roll_number: (
        Code(r"^[A-Z0-9][A-Z0-9/-]{0,29}$", "Use a roll number like 2023-SE-001.", 30) | None
    ) = None
    name: Text(100, 2) | None = None
    department_id: DepartmentId | None = None
    program: Text(100, 2) | None = None
    semester: Semester | None = None


# ---------------------------------------------------------------- teachers


class TeacherOut(ApiModel):
    teacher_id: str
    user_id: int
    department_id: int
    designation: str
    name: str


class TeacherCreate(StrictModel):
    """Creates the teacher record and the teacher's login account.

    Without a password the account cannot sign in until an administrator sets one
    (Users page or POST /api/users/{id}/password)."""

    teacher_id: RecordId
    name: Text(100, 2)
    email: Email
    department_id: DepartmentId
    designation: Text(100, 2)
    password: StrongPassword | None = None


class TeacherUpdate(StrictModel):
    name: Text(100, 2) | None = None
    email: Email | None = None
    department_id: DepartmentId | None = None
    designation: Text(100, 2) | None = None


# ---------------------------------------------------------------- courses


class CourseOut(ApiModel):
    course_id: int
    department_id: int
    course_code: str
    course_title: str
    semester: int
    # Scheduling inputs (extra fields; the frontend may ignore them).
    teacher_id: str | None
    weekly_sessions: int
    requires_lab: bool


class CourseCreate(StrictModel):
    course_code: CourseCode
    course_title: Text(150, 2)
    department_id: DepartmentId
    semester: Semester
    teacher_id: RecordId | None = None
    weekly_sessions: Annotated[int, Field(ge=1, le=10)] = 3
    requires_lab: bool = False


class CourseUpdate(StrictModel):
    course_code: CourseCode | None = None
    course_title: Text(150, 2) | None = None
    department_id: DepartmentId | None = None
    semester: Semester | None = None
    teacher_id: RecordId | None = None
    weekly_sessions: Annotated[int, Field(ge=1, le=10)] | None = None
    requires_lab: bool | None = None


# ---------------------------------------------------------------- rooms (classrooms and labs)


class ClassroomOut(ApiModel):
    room_id: str
    room_name: str
    capacity: int
    room_type: RoomKind


class ClassroomCreate(StrictModel):
    room_id: RecordId
    room_name: Text(50, 1)
    capacity: Annotated[int, Field(ge=1, le=1000)]
    room_type: RoomKind


class ClassroomUpdate(StrictModel):
    room_name: Text(50, 1) | None = None
    capacity: Annotated[int, Field(ge=1, le=1000)] | None = None
    room_type: RoomKind | None = None


# ---------------------------------------------------------------- enrollments


class EnrollmentOut(ApiModel):
    enrollment_id: int
    student_id: str
    course_id: int


class EnrollmentCreate(StrictModel):
    student_id: RecordId
    course_id: Annotated[int, Field(ge=1)]


class EnrollmentUpdate(StrictModel):
    student_id: RecordId | None = None
    course_id: Annotated[int, Field(ge=1)] | None = None


# ---------------------------------------------------------------- teacher availability


class AvailabilityOut(ApiModel):
    availability_id: int
    teacher_id: str
    day: Weekday
    start_time: Time24
    end_time: Time24


class AvailabilitySlot(StrictModel):
    day: Day
    start_time: Time24
    end_time: Time24

    @model_validator(mode="after")
    def _end_after_start(self) -> "AvailabilitySlot":
        if self.end_time <= self.start_time:
            raise ValueError("The end time must be after the start time.")
        return self


class AvailabilityCreate(AvailabilitySlot):
    teacher_id: RecordId


class AvailabilityUpdate(StrictModel):
    teacher_id: RecordId | None = None
    day: Day | None = None
    start_time: Time24 | None = None
    end_time: Time24 | None = None


class ReplaceAvailabilityRequest(StrictModel):
    """PUT /api/availability: the complete list of periods a teacher can teach (FR-60)."""

    teacher_id: RecordId
    slots: Annotated[list[AvailabilitySlot], Field(max_length=60)]

    @model_validator(mode="after")
    def _no_overlaps(self) -> "ReplaceAvailabilityRequest":
        by_day: dict[Weekday, list[AvailabilitySlot]] = {}
        for slot in self.slots:
            by_day.setdefault(slot.day, []).append(slot)
        for slots in by_day.values():
            slots.sort(key=lambda s: s.start_time)
            for earlier, later in pairwise(slots):
                if later.start_time < earlier.end_time:
                    raise ValueError("Availability periods on the same day must not overlap.")
        return self


# ---------------------------------------------------------------- academic sessions (FR-09)

SessionDate = Annotated[dt.date, Field(strict=False)]  # ISO "2026-09-01" from JSON
MAX_SESSION_DAYS = 366
SESSION_DATES_MESSAGE = "The end date must be after the start date."
SESSION_LENGTH_MESSAGE = "A session can be at most one year long."


def _check_session_dates(start: dt.date | None, end: dt.date | None) -> None:
    if start is None or end is None:
        return
    if end <= start:
        raise ValueError(SESSION_DATES_MESSAGE)
    if (end - start).days > MAX_SESSION_DAYS:
        raise ValueError(SESSION_LENGTH_MESSAGE)


class AcademicSessionOut(ApiModel):
    session_id: int
    name: str
    start_date: dt.date
    end_date: dt.date


class AcademicSessionCreate(StrictModel):
    name: Text(50, 2)
    start_date: SessionDate
    end_date: SessionDate

    @model_validator(mode="after")
    def _dates(self) -> "AcademicSessionCreate":
        _check_session_dates(self.start_date, self.end_date)
        return self


class AcademicSessionUpdate(StrictModel):
    name: Text(50, 2) | None = None
    start_date: SessionDate | None = None
    end_date: SessionDate | None = None

    @model_validator(mode="after")
    def _dates(self) -> "AcademicSessionUpdate":
        _check_session_dates(self.start_date, self.end_date)
        return self

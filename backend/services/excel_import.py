"""Excel import (FR-14 – FR-22, NFR-05, NFR-11, NFR-18, BR-08, BR-09).

Two steps, like the Excel Import page:
1. upload  – check the file, read every sheet, validate every row and keep the parsed values in
             an import batch. Nothing is imported yet; the page shows valid/invalid counts.
2. confirm – validate the kept rows again against the current database and insert the valid
             ones in ONE transaction with bulk inserts, then record the ImportHistory row.

The uploaded file is processed in memory and never written to disk or stored under the user's
file name. openpyxl reads it in read-only mode; defusedxml (installed) protects the XML parsing.
"""

import io
import re
import unicodedata
import zipfile
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from datetime import UTC, datetime, time, timedelta
from typing import Any

import openpyxl
from sqlalchemy import delete, insert, select
from sqlalchemy.orm import Session

from backend.app.models import (
    Classroom,
    Course,
    Department,
    Enrollment,
    ImportBatch,
    ImportHistory,
    ImportStatus,
    Role,
    RoomType,
    Student,
    Teacher,
    TeacherAvailability,
    User,
    Weekday,
)
from backend.services.academic import NO_PASSWORD
from backend.services.errors import NotFoundError, ServiceError, saving

MAX_FILE_BYTES = 10 * 1024 * 1024  # NFR-18
MAX_ROWS = 20_000
MAX_UNCOMPRESSED_BYTES = 200 * 1024 * 1024  # zip-bomb guard
MAX_REPORTED_ERRORS = 500
BATCH_LIFETIME = timedelta(hours=1)
ZIP_SIGNATURE = b"PK\x03\x04"


class UnsupportedFileError(ServiceError):
    status_code = 415
    detail = "Only .xlsx files are accepted."


class FileTooLargeError(ServiceError):
    status_code = 413
    detail = "The file is larger than 10 MB."


class TemplateMismatchError(ServiceError):
    status_code = 422
    detail = "The file does not match the template. Check that all sheets and columns are present."


# ---------------------------------------------------------------- template definition


@dataclass(frozen=True)
class Column:
    header: str
    key: str
    required: bool = True


@dataclass(frozen=True)
class SheetSpec:
    name: str
    columns: tuple[Column, ...]


# Sheet order is also the validation and insert order (later sheets reference earlier ones).
SHEETS: tuple[SheetSpec, ...] = (
    SheetSpec(
        "Teachers",
        (
            Column("Teacher ID", "teacher_id"),
            Column("Name", "name"),
            Column("Department", "department"),
            Column("Designation", "designation"),
            # Every teacher has a login account, so an email is needed (addition to SRS 7.3).
            Column("Email", "email"),
        ),
    ),
    SheetSpec(
        "Students",
        (
            Column("Student ID", "student_id"),
            Column("Roll Number", "roll_number"),
            Column("Name", "name"),
            Column("Department", "department"),
            Column("Semester", "semester"),
            Column("Program", "program", required=False),
        ),
    ),
    SheetSpec(
        "Courses",
        (
            Column("Course Code", "course_code"),
            Column("Course Title", "course_title"),
            Column("Department", "department"),
            Column("Semester", "semester"),
            # Optional scheduling inputs.
            Column("Teacher ID", "teacher_id", required=False),
            Column("Weekly Sessions", "weekly_sessions", required=False),
            Column("Needs Lab", "requires_lab", required=False),
        ),
    ),
    SheetSpec(
        "Classrooms",
        (
            Column("Room ID", "room_id"),
            Column("Room Name", "room_name"),
            Column("Capacity", "capacity"),
            Column("Room Type", "room_type"),
        ),
    ),
    SheetSpec(
        "Enrollments", (Column("Student ID", "student_id"), Column("Course Code", "course_code"))
    ),
    SheetSpec(
        "Availability",
        (
            Column("Teacher ID", "teacher_id"),
            Column("Day", "day"),
            Column("Start Time", "start_time"),
            Column("End Time", "end_time"),
        ),
    ),
)
SHEETS_BY_KEY = {sheet.name.lower(): sheet for sheet in SHEETS}


# ---------------------------------------------------------------- results


@dataclass
class RowError:
    row: int
    sheet: str
    column: str
    problem: str

    def as_dict(self) -> dict[str, Any]:
        return {
            "row": self.row,
            "sheet": self.sheet,
            "column": self.column,
            "problem": self.problem,
        }


@dataclass
class ValidationReport:
    total_rows: int = 0
    invalid_rows: int = 0
    errors: list[RowError] = field(default_factory=list)
    error_count: int = 0
    # Clean, ready-to-insert values per sheet.
    valid: dict[str, list[dict[str, Any]]] = field(default_factory=dict)

    @property
    def valid_rows(self) -> int:
        return self.total_rows - self.invalid_rows

    def add_error(self, error: RowError) -> None:
        self.error_count += 1
        if len(self.errors) < MAX_REPORTED_ERRORS:
            self.errors.append(error)


# ---------------------------------------------------------------- file checks and reading


def safe_display_name(file_name: str | None) -> str:
    """Only for display in the history: path parts and control characters removed."""
    name = (file_name or "upload.xlsx").replace("\\", "/").rsplit("/", 1)[-1]
    name = "".join(ch for ch in name if unicodedata.category(ch)[0] != "C").strip()
    return (name or "upload.xlsx")[:255]


def check_file(file_name: str, data: bytes) -> None:
    """Extension, size, signature and archive structure (NFR-18)."""
    if not file_name.lower().endswith(".xlsx"):
        raise UnsupportedFileError
    if len(data) > MAX_FILE_BYTES:
        raise FileTooLargeError
    if len(data) == 0:
        raise UnsupportedFileError("The file is empty.")
    if not data.startswith(ZIP_SIGNATURE):
        raise UnsupportedFileError  # e.g. a CSV or image renamed to .xlsx
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            names = set(archive.namelist())
            uncompressed = sum(info.file_size for info in archive.infolist())
    except zipfile.BadZipFile:
        raise UnsupportedFileError from None
    if "[Content_Types].xml" not in names or "xl/workbook.xml" not in names:
        raise UnsupportedFileError
    if uncompressed > MAX_UNCOMPRESSED_BYTES or len(names) > 2_000:
        raise UnsupportedFileError("The file is too large to process.")


def _normalize_header(value: object) -> str:
    return " ".join(str(value or "").split()).lower()


def _cell(value: object) -> object:
    """JSON-safe cell value: text trimmed, times as HH:MM, everything else as is."""
    if value is None:
        return None
    if isinstance(value, str):
        value = value.strip()
        return value or None
    if isinstance(value, datetime):
        return (
            value.strftime("%H:%M")
            if value.date() == datetime(1899, 12, 30).date()
            else value.isoformat()
        )
    if isinstance(value, time):
        return value.strftime("%H:%M")
    if isinstance(value, float) and value.is_integer():
        return int(value)
    if isinstance(value, (int, float, bool)):
        return value
    return str(value)


def read_workbook(data: bytes) -> dict[str, list[dict[str, Any]]]:
    """Reads the known sheets into {"Students": [{"row": 2, "values": {...}}, ...]}."""
    try:
        workbook = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    except Exception:
        raise UnsupportedFileError from None
    try:
        parsed: dict[str, list[dict[str, Any]]] = {}
        total = 0
        for worksheet in workbook.worksheets:
            spec = SHEETS_BY_KEY.get(_normalize_header(worksheet.title))
            if spec is None:
                continue  # unknown sheets (e.g. instructions) are ignored
            rows = worksheet.iter_rows(values_only=True)
            header = next(rows, None) or ()
            positions = {_normalize_header(h): i for i, h in enumerate(header) if h is not None}
            missing = [
                c.header for c in spec.columns if c.required and c.header.lower() not in positions
            ]
            if missing:
                raise TemplateMismatchError(
                    f"The sheet '{spec.name}' is missing the column(s): {', '.join(missing)}."
                )
            columns = [(c.key, positions.get(c.header.lower())) for c in spec.columns]
            sheet_rows = []
            for number, values in enumerate(rows, start=2):
                record = {
                    key: _cell(values[index]) if index is not None and index < len(values) else None
                    for key, index in columns
                }
                if all(value is None for value in record.values()):
                    continue  # blank line
                sheet_rows.append({"row": number, "values": record})
                total += 1
                if total > MAX_ROWS:
                    raise TemplateMismatchError(f"A file can contain at most {MAX_ROWS:,} rows.")
            parsed[spec.name] = sheet_rows
        if not parsed:
            raise TemplateMismatchError(
                "No template sheets were found. Use the sheets from chronos_template.xlsx."
            )
        return parsed
    finally:
        workbook.close()


# ---------------------------------------------------------------- value parsers

_ID = re.compile(r"^[A-Z0-9][A-Z0-9-]{0,19}$")
_ROLL = re.compile(r"^[A-Z0-9][A-Z0-9/-]{0,29}$")
_COURSE = re.compile(r"^[A-Z]{2,4}-\d{3}[A-Z]?$")
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_TIME = re.compile(r"^([01]?\d|2[0-3]):([0-5]\d)$")
_DAYS = {d.value.lower(): d for d in Weekday} | {d.value[:3].lower(): d for d in Weekday}
_ROOM_TYPES = {
    "lecture": RoomType.LECTURE,
    "lab": RoomType.LAB,
    "laboratory": RoomType.LAB,
    "exam hall": RoomType.EXAM_HALL,
    "exam_hall": RoomType.EXAM_HALL,
}
_YES = {"yes", "y", "true", "1"}
_NO = {"no", "n", "false", "0"}


class CellError(Exception):
    pass


def _fail(message: str) -> Any:
    raise CellError(message)


def _text(value: object, max_length: int, *, upper: bool = False) -> str:
    if value is None:
        raise CellError("Required field is empty")
    text = " ".join(str(value).split())
    if not text:
        raise CellError("Required field is empty")
    if len(text) > max_length:
        raise CellError(f"Use at most {max_length} characters")
    return text.upper() if upper else text


def _pattern(value: object, regex: re.Pattern[str], example: str, max_length: int = 20) -> str:
    text = _text(value, max_length, upper=True)
    if not regex.fullmatch(text):
        raise CellError(f'"{text}" is not valid (use a value like {example})')
    return text


def _whole_number(value: object, low: int, high: int) -> int:
    if value is None or value == "":
        raise CellError("Required field is empty")
    if isinstance(value, bool):
        raise CellError(f'"{value}" is not a valid number')
    if isinstance(value, int):
        number = value
    elif isinstance(value, float) and value.is_integer():
        number = int(value)
    else:
        text = re.sub(r"(?i)^semester\s*", "", str(value).strip())
        if not text.isdigit():
            raise CellError(f'"{value}" is not a valid number')
        number = int(text)
    if not low <= number <= high:
        raise CellError(f"Use a whole number from {low} to {high}")
    return number


def _time(value: object) -> time:
    if value is None:
        raise CellError("Required field is empty")
    match = _TIME.fullmatch(str(value).strip())
    if not match:
        raise CellError(f"Use HH:MM format (found {value})")
    return time(int(match[1]), int(match[2]))


# ---------------------------------------------------------------- validation


@dataclass
class Lookup:
    """Existing data (database) plus rows accepted earlier in the same file."""

    departments: dict[str, int]  # lower-case name -> id
    department_names: dict[int, str]
    teacher_ids: set[str]
    emails: set[str]
    student_ids: set[str]
    roll_numbers: set[str]
    course_codes: set[str]
    course_ids: dict[str, int]  # code -> id (existing courses only)
    room_ids: set[str]
    room_names: set[str]
    enrollments: set[tuple[str, str]]  # (student_id, course_code)
    slots: set[tuple[str, Weekday, time]]

    @classmethod
    def load(cls, db: Session) -> "Lookup":
        departments = db.execute(select(Department.department_id, Department.department_name)).all()
        courses = db.execute(select(Course.course_code, Course.course_id)).all()
        code_by_id = {course_id: code for code, course_id in courses}
        return cls(
            departments={name.lower(): dep_id for dep_id, name in departments},
            department_names=dict(departments),
            teacher_ids=set(db.scalars(select(Teacher.teacher_id))),
            emails=set(db.scalars(select(User.email))),
            student_ids=set(db.scalars(select(Student.student_id))),
            roll_numbers=set(db.scalars(select(Student.roll_number))),
            course_codes={code for code, _ in courses},
            course_ids={code: course_id for code, course_id in courses},
            room_ids=set(db.scalars(select(Classroom.room_id))),
            room_names={n.lower() for n in db.scalars(select(Classroom.room_name))},
            enrollments={
                (student_id, code_by_id[course_id])
                for student_id, course_id in db.execute(
                    select(Enrollment.student_id, Enrollment.course_id)
                )
                if course_id in code_by_id
            },
            slots={
                (t, d, s)
                for t, d, s in db.execute(
                    select(
                        TeacherAvailability.teacher_id,
                        TeacherAvailability.day,
                        TeacherAvailability.start_time,
                    )
                )
            },
        )

    def department(self, value: object) -> int:
        name = _text(value, 100)
        department_id = self.departments.get(name.lower())
        if department_id is None:
            raise CellError(
                f'Department "{name}" does not exist (add it on the Departments tab first)'
            )
        return department_id


class _Unique:
    """Remembers which row first used a value, for "Duplicate of row N" messages."""

    def __init__(self) -> None:
        self.first_row: dict[object, int] = {}

    def check(self, value: object, row: int, existing: set[Any], label: str) -> None:
        if value in existing:
            raise CellError(f"{label} already exists")
        if value in self.first_row:
            raise CellError(f"Duplicate of row {self.first_row[value]}")

    def remember(self, value: object, row: int) -> None:
        self.first_row.setdefault(value, row)


def _validate_sheet(
    report: ValidationReport,
    spec: SheetSpec,
    rows: Iterable[dict[str, Any]],
    lookup: Lookup,
    validate: Callable[
        [dict[str, Any], int, Callable[[str, Callable[[], Any]], Any]], dict[str, Any] | None
    ],
) -> None:
    headers = {c.key: c.header for c in spec.columns}
    accepted: list[dict[str, Any]] = []
    for item in rows:
        row, values = item["row"], item["values"]
        report.total_rows += 1
        row_errors: list[RowError] = []

        def field(
            key: str,
            parse: Callable[[], Any],
            row: int = row,
            errors: list[RowError] = row_errors,
        ) -> Any:
            try:
                return parse()
            except CellError as error:
                errors.append(RowError(row, spec.name, headers.get(key, key), str(error)))
                return None

        clean = validate(values, row, field)
        if row_errors or clean is None:
            report.invalid_rows += 1
            for problem in row_errors:
                report.add_error(problem)
            continue
        accepted.append(clean)
    report.valid[spec.name] = accepted


def validate_rows(db: Session, parsed: dict[str, list[dict[str, Any]]]) -> ValidationReport:
    """Checks every row (BR-08, BR-09, NFR-11). Pure apart from reading existing data."""
    lookup = Lookup.load(db)
    report = ValidationReport()

    # Teachers --------------------------------------------------------------------------
    seen_teachers, seen_emails = _Unique(), _Unique()

    def teacher(values: dict[str, Any], row: int, field: Any) -> dict[str, Any] | None:
        teacher_id = field("teacher_id", lambda: _pattern(values["teacher_id"], _ID, "T-001"))
        if teacher_id:
            field(
                "teacher_id",
                lambda: seen_teachers.check(
                    teacher_id, row, lookup.teacher_ids, f"Teacher {teacher_id}"
                ),
            )
        email = field("email", lambda: _email(values["email"]))
        if email:
            field(
                "email",
                lambda: seen_emails.check(email, row, lookup.emails, f"An account with {email}"),
            )
        clean = {
            "teacher_id": teacher_id,
            "name": field("name", lambda: _text(values["name"], 100)),
            "department_id": field("department", lambda: lookup.department(values["department"])),
            "designation": field("designation", lambda: _text(values["designation"], 100)),
            "email": email,
        }
        if None in clean.values():
            return None
        seen_teachers.remember(teacher_id, row)
        seen_emails.remember(email, row)
        return clean

    # Students --------------------------------------------------------------------------
    seen_students, seen_rolls = _Unique(), _Unique()

    def student(values: dict[str, Any], row: int, field: Any) -> dict[str, Any] | None:
        student_id = field("student_id", lambda: _pattern(values["student_id"], _ID, "S-0001"))
        if student_id:
            field(
                "student_id",
                lambda: seen_students.check(
                    student_id, row, lookup.student_ids, f"Student {student_id}"
                ),
            )
        roll = field(
            "roll_number", lambda: _pattern(values["roll_number"], _ROLL, "2023-SE-001", 30)
        )
        if roll:
            field(
                "roll_number",
                lambda: seen_rolls.check(roll, row, lookup.roll_numbers, f"Roll number {roll}"),
            )
        department_id = field("department", lambda: lookup.department(values["department"]))
        program = values.get("program")
        clean = {
            "student_id": student_id,
            "roll_number": roll,
            "name": field("name", lambda: _text(values["name"], 100)),
            "department_id": department_id,
            "semester": field("semester", lambda: _whole_number(values["semester"], 1, 8)),
            "program": field("program", lambda: _text(program, 100))
            if program
            else (f"BS {lookup.department_names[department_id]}" if department_id else None),
        }
        if None in clean.values():
            return None
        seen_students.remember(student_id, row)
        seen_rolls.remember(roll, row)
        return clean

    # Courses ---------------------------------------------------------------------------
    seen_courses = _Unique()

    def course(values: dict[str, Any], row: int, field: Any) -> dict[str, Any] | None:
        code = field("course_code", lambda: _pattern(values["course_code"], _COURSE, "SE-361"))
        if code:
            field(
                "course_code",
                lambda: seen_courses.check(code, row, lookup.course_codes, f"Course {code}"),
            )
        teacher_id = None
        if values.get("teacher_id"):
            teacher_id = field(
                "teacher_id",
                lambda: _existing(
                    _pattern(values["teacher_id"], _ID, "T-001"), lookup.teacher_ids, "Teachers"
                ),
            )
        sessions = 3
        if values.get("weekly_sessions") is not None:
            sessions = field(
                "weekly_sessions", lambda: _whole_number(values["weekly_sessions"], 1, 10)
            )
        lab = False
        if values.get("requires_lab") is not None:
            lab = field("requires_lab", lambda: _yes_no(values["requires_lab"]))
        clean = {
            "course_code": code,
            "course_title": field("course_title", lambda: _text(values["course_title"], 150)),
            "department_id": field("department", lambda: lookup.department(values["department"])),
            "semester": field("semester", lambda: _whole_number(values["semester"], 1, 8)),
            "teacher_id": teacher_id,
            "weekly_sessions": sessions,
            "requires_lab": lab,
        }
        required = {k: v for k, v in clean.items() if k != "teacher_id"}
        if None in required.values() or (values.get("teacher_id") and teacher_id is None):
            return None
        seen_courses.remember(code, row)
        return clean

    # Classrooms ------------------------------------------------------------------------
    seen_rooms, seen_room_names = _Unique(), _Unique()

    def classroom(values: dict[str, Any], row: int, field: Any) -> dict[str, Any] | None:
        room_id = field("room_id", lambda: _pattern(values["room_id"], _ID, "R-112"))
        if room_id:
            field(
                "room_id",
                lambda: seen_rooms.check(room_id, row, lookup.room_ids, f"Room {room_id}"),
            )
        name = field("room_name", lambda: _text(values["room_name"], 50))
        if name:
            field(
                "room_name",
                lambda: seen_room_names.check(
                    name.lower(), row, lookup.room_names, f'Room name "{name}"'
                ),
            )
        clean = {
            "room_id": room_id,
            "room_name": name,
            "capacity": field("capacity", lambda: _whole_number(values["capacity"], 1, 1000)),
            "room_type": field("room_type", lambda: _room_type(values["room_type"])),
        }
        if None in clean.values():
            return None
        seen_rooms.remember(room_id, row)
        seen_room_names.remember(name.lower() if name else None, row)
        return clean

    # Enrollments -----------------------------------------------------------------------
    seen_enrollments = _Unique()

    def enrollment(values: dict[str, Any], row: int, field: Any) -> dict[str, Any] | None:
        student_id = field(
            "student_id",
            lambda: _existing(
                _pattern(values["student_id"], _ID, "S-0001"), lookup.student_ids, "Students"
            ),
        )
        code = field(
            "course_code",
            lambda: _existing(
                _pattern(values["course_code"], _COURSE, "SE-361"), lookup.course_codes, "Courses"
            ),
        )
        if student_id and code:
            field(
                "course_code",
                lambda: seen_enrollments.check(
                    (student_id, code),
                    row,
                    lookup.enrollments,
                    f"Enrollment of {student_id} in {code}",
                ),
            )
        if not student_id or not code:
            return None
        seen_enrollments.remember((student_id, code), row)
        return {"student_id": student_id, "course_code": code}

    # Availability ----------------------------------------------------------------------
    seen_slots = _Unique()

    def availability(values: dict[str, Any], row: int, field: Any) -> dict[str, Any] | None:
        teacher_id = field(
            "teacher_id",
            lambda: _existing(
                _pattern(values["teacher_id"], _ID, "T-001"), lookup.teacher_ids, "Teachers"
            ),
        )
        day = field("day", lambda: _day(values["day"]))
        start = field("start_time", lambda: _time(values["start_time"]))
        end = field("end_time", lambda: _time(values["end_time"]))
        if start and end and end <= start:
            field("end_time", lambda: _fail("End Time must be after Start Time"))
            return None
        if teacher_id and day and start:
            key = (teacher_id, day, start)
            field("start_time", lambda: seen_slots.check(key, row, lookup.slots, "This period"))
        if None in (teacher_id, day, start, end):
            return None
        seen_slots.remember((teacher_id, day, start), row)
        return {"teacher_id": teacher_id, "day": day, "start_time": start, "end_time": end}

    validators = {
        "Teachers": teacher,
        "Students": student,
        "Courses": course,
        "Classrooms": classroom,
        "Enrollments": enrollment,
        "Availability": availability,
    }
    for spec in SHEETS:
        if spec.name not in parsed:
            continue
        _validate_sheet(report, spec, parsed[spec.name], lookup, validators[spec.name])
        # Rows accepted from this sheet can be referenced by the following sheets.
        for clean in report.valid.get(spec.name, []):
            if spec.name == "Teachers":
                lookup.teacher_ids.add(clean["teacher_id"])
                lookup.emails.add(clean["email"])
            elif spec.name == "Students":
                lookup.student_ids.add(clean["student_id"])
            elif spec.name == "Courses":
                lookup.course_codes.add(clean["course_code"])
    return report


def _existing(value: str, known: set[str], sheet: str) -> str:
    if value not in known:
        raise CellError(f"{value} does not exist in {sheet}")
    return value


def _email(value: object) -> str:
    text = _text(value, 254).lower()
    if not _EMAIL.fullmatch(text):
        raise CellError(f'"{text}" is not a valid email address')
    return text


def _yes_no(value: object) -> bool:
    if isinstance(value, bool):
        return value
    text = str(value).strip().lower()
    if text in _YES:
        return True
    if text in _NO:
        return False
    raise CellError('Use "Yes" or "No"')


def _room_type(value: object) -> RoomType:
    text = _text(value, 20).lower()
    room_type = _ROOM_TYPES.get(text)
    if room_type is None:
        raise CellError(f'"{value}" is not a room type (use Lecture, Lab or Exam hall)')
    return room_type


def _day(value: object) -> Weekday:
    day = _DAYS.get(_text(value, 20).lower())
    if day is None:
        raise CellError(f'"{value}" is not a weekday (use Monday – Saturday)')
    return day


# ---------------------------------------------------------------- upload and confirm


def upload(
    db: Session, user: User, file_name: str, data: bytes
) -> tuple[ImportBatch, ValidationReport]:
    """Checks and validates a workbook; keeps the parsed rows for the confirm step.

    A file that fails the structure checks is recorded in the history as REJECTED."""
    display_name = safe_display_name(file_name)
    try:
        check_file(display_name, data)
        parsed = read_workbook(data)
    except ServiceError:
        with saving(db):
            db.add(
                ImportHistory(
                    uploaded_by=user.user_id,
                    file_name=display_name,
                    status=ImportStatus.REJECTED,
                    total_rows=0,
                    successful_rows=0,
                    failed_rows=0,
                )
            )
        raise
    report = validate_rows(db, parsed)
    batch = ImportBatch(uploaded_by=user.user_id, file_name=display_name, rows=parsed)
    with saving(db):
        # Old, never-confirmed uploads are cleaned up on the way.
        db.execute(
            delete(ImportBatch).where(ImportBatch.created_at < datetime.now(UTC) - BATCH_LIFETIME)
        )
        db.add(batch)
    return batch, report


def confirm(db: Session, user: User, batch_id: int) -> ImportHistory:
    """Imports the valid rows of an upload in ONE transaction (NFR-08, FR-21)."""
    batch = db.get(ImportBatch, batch_id)
    expired = batch is not None and batch.created_at < datetime.now(UTC) - BATCH_LIFETIME
    if batch is None or batch.uploaded_by != user.user_id or expired:
        raise NotFoundError("This upload has expired. Please upload the file again.")

    # Validate again: the data may have changed since the upload.
    report = validate_rows(db, batch.rows)
    history = ImportHistory(
        uploaded_by=user.user_id,
        file_name=batch.file_name,
        status=ImportStatus.COMPLETED if report.invalid_rows == 0 else ImportStatus.NEEDS_FIXES,
        total_rows=report.total_rows,
        successful_rows=report.valid_rows,
        failed_rows=report.invalid_rows,
    )
    with saving(
        db, duplicate="Some rows changed while you were reviewing them. Upload the file again."
    ):
        _insert(db, report.valid)
        db.add(history)
        db.delete(batch)
    db.refresh(history)
    return history


def _insert(db: Session, valid: dict[str, list[dict[str, Any]]]) -> None:
    """Bulk inserts in dependency order (NFR-05: thousands of rows in well under 10 s)."""
    teachers = valid.get("Teachers", [])
    if teachers:
        user_ids = {
            email: user_id
            for user_id, email in db.execute(
                insert(User).returning(User.user_id, User.email, sort_by_parameter_order=True),
                [
                    {
                        "name": t["name"],
                        "email": t["email"],
                        "role": Role.TEACHER,
                        "department_id": t["department_id"],
                        # Imported teachers sign in after an administrator sets their password.
                        "password_hash": NO_PASSWORD,
                    }
                    for t in teachers
                ],
            )
        }
        db.execute(
            insert(Teacher),
            [
                {
                    "teacher_id": t["teacher_id"],
                    "user_id": user_ids[t["email"]],
                    "department_id": t["department_id"],
                    "designation": t["designation"],
                }
                for t in teachers
            ],
        )
    if valid.get("Students"):
        db.execute(insert(Student), valid["Students"])
    course_ids = dict(db.execute(select(Course.course_code, Course.course_id)).all())
    if valid.get("Courses"):
        for code, course_id in db.execute(
            insert(Course).returning(Course.course_code, Course.course_id),
            valid["Courses"],
        ):
            course_ids[code] = course_id
    if valid.get("Classrooms"):
        db.execute(insert(Classroom), valid["Classrooms"])
    if valid.get("Enrollments"):
        db.execute(
            insert(Enrollment),
            [
                {"student_id": e["student_id"], "course_id": course_ids[e["course_code"]]}
                for e in valid["Enrollments"]
            ],
        )
    if valid.get("Availability"):
        db.execute(insert(TeacherAvailability), valid["Availability"])


# ---------------------------------------------------------------- template


def build_template() -> bytes:
    """chronos_template.xlsx: the six sheets with their column headings (FR-15)."""
    workbook = openpyxl.Workbook()
    workbook.remove(workbook.active)  # type: ignore[arg-type]
    bold = openpyxl.styles.Font(bold=True)
    optional = openpyxl.styles.Font(bold=True, italic=True, color="6B7280")
    order = ["Students", "Teachers", "Courses", "Enrollments", "Classrooms", "Availability"]
    specs = {spec.name: spec for spec in SHEETS}
    for name in order:
        sheet = workbook.create_sheet(name)
        for index, column in enumerate(specs[name].columns, start=1):
            cell = sheet.cell(row=1, column=index, value=column.header)
            cell.font = bold if column.required else optional
            sheet.column_dimensions[cell.column_letter].width = max(16, len(column.header) + 4)
        sheet.freeze_panes = "A2"
    notes = workbook.create_sheet("Instructions")
    for row, text in enumerate(
        [
            "Fill in one row per record. Do not rename the sheets or the column headings.",
            "Grey italic columns are optional.",
            "Department: the exact name of an existing department "
            "(add departments in CHRONOS first).",
            "Times: 24-hour HH:MM, e.g. 08:30 or 13:30. Day: Monday – Saturday.",
            "Room Type: Lecture, Lab or Exam hall. Needs Lab: Yes or No.",
            "Teachers need an email address: it becomes their CHRONOS login.",
        ],
        start=1,
    ):
        notes.cell(row=row, column=1, value=text)
    notes.column_dimensions["A"].width = 100
    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()

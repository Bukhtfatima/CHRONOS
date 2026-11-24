"""Excel import (FR-14 – FR-22, NFR-05, NFR-11, NFR-18, BR-08, BR-09)."""

import io
import time
import zipfile

import openpyxl
import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.app.models import (
    Classroom,
    Course,
    Department,
    Enrollment,
    ImportBatch,
    ImportHistory,
    Student,
    Teacher,
    TeacherAvailability,
    User,
)
from tests.helpers import XLSX, Api, workbook

HEADERS = {
    "Teachers": ["Teacher ID", "Name", "Department", "Designation", "Email"],
    "Students": ["Student ID", "Roll Number", "Name", "Department", "Semester"],
    "Courses": [
        "Course Code",
        "Course Title",
        "Department",
        "Semester",
        "Teacher ID",
        "Weekly Sessions",
        "Needs Lab",
    ],
    "Enrollments": ["Student ID", "Course Code"],
    "Classrooms": ["Room ID", "Room Name", "Capacity", "Room Type"],
    "Availability": ["Teacher ID", "Day", "Start Time", "End Time"],
}
SE = "Software Engineering"


def valid_workbook() -> bytes:
    return workbook(
        {
            "Teachers": [
                HEADERS["Teachers"],
                ["T-101", "Dr. Sana Memon", SE, "Assistant Professor", "sana@usindh.edu.pk"],
            ],
            "Students": [
                HEADERS["Students"],
                ["S-1001", "2023-SE-101", "Ayesha Siddiqui", SE, 6],
                ["S-1002", "2023-SE-102", "Hamza Khoso", "software engineering", "Semester 6"],
            ],
            "Courses": [HEADERS["Courses"], ["SE-365", "Web Engineering", SE, 6, "T-101", 3, "No"]],
            "Enrollments": [HEADERS["Enrollments"], ["S-1001", "SE-365"], ["S-1002", "SE-365"]],
            "Classrooms": [
                HEADERS["Classrooms"],
                ["R-204", "Room 204", 60, "Lecture"],
                ["L-002", "Lab 2", 40, "Lab"],
            ],
            "Availability": [
                HEADERS["Availability"],
                ["T-101", "Monday", "08:30", "10:00"],
                ["T-101", "tue", "10:00", "11:30"],
            ],
        }
    )


def upload(api: Api, data: bytes, name: str = "semester6_data.xlsx", content_type: str = XLSX):  # type: ignore[no-untyped-def]
    return api.post("/api/import/excel", files={"file": (name, data, content_type)})


def count(db: Session, model: type) -> int:
    return db.scalar(select(func.count()).select_from(model)) or 0


@pytest.fixture
def admin_api(api, admin: User, department: Department) -> Api:  # type: ignore[no-untyped-def]
    return api(admin)


# ---------------------------------------------------------------- template


def test_template_has_the_six_sheets(admin_api: Api, api, teacher: User) -> None:  # type: ignore[no-untyped-def]
    response = admin_api.get("/api/import/template")
    assert response.status_code == 200
    assert response.headers["content-type"] == XLSX
    assert 'filename="chronos_template.xlsx"' in response.headers["content-disposition"]
    book = openpyxl.load_workbook(io.BytesIO(response.content), read_only=True)
    assert book.sheetnames[:6] == [
        "Students",
        "Teachers",
        "Courses",
        "Enrollments",
        "Classrooms",
        "Availability",
    ]
    headers = [c.value for c in next(book["Students"].iter_rows(max_row=1))]
    assert headers == ["Student ID", "Roll Number", "Name", "Department", "Semester", "Program"]
    assert api(teacher).get("/api/import/template").status_code == 403


# ---------------------------------------------------------------- valid file


def test_valid_file_is_validated_then_imported_on_confirm(admin_api: Api, db: Session) -> None:
    result = upload(admin_api, valid_workbook())
    assert result.status_code == 200
    summary = result.json()
    assert (summary["total_rows"], summary["valid_rows"], summary["invalid_rows"]) == (10, 10, 0)
    assert summary["errors"] == [] and summary["file_name"] == "semester6_data.xlsx"
    # Nothing is saved before confirmation (BR-09).
    assert count(db, Student) == 0 and count(db, ImportHistory) == 0

    confirmed = admin_api.post(f"/api/import/excel/{summary['import_id']}/confirm")
    assert confirmed.status_code == 200
    history = confirmed.json()
    assert history["status"] == "COMPLETED"
    assert (history["total_rows"], history["successful_rows"], history["failed_rows"]) == (
        10,
        10,
        0,
    )
    assert history["uploaded_by_name"] == "Admin Office"

    assert [
        count(db, m) for m in (Teacher, Student, Course, Enrollment, Classroom, TeacherAvailability)
    ] == [1, 2, 1, 2, 2, 2]
    course = db.scalar(select(Course))
    assert course is not None and course.teacher_id == "T-101" and course.requires_lab is False
    student = db.get(Student, "S-1002")
    assert student is not None and student.semester == 6 and student.program == f"BS {SE}"
    # Imported teachers get an account without a usable password (an admin sets one).
    assert admin_api.sign_in_elsewhere("sana@usindh.edu.pk", "Anything-123").status_code == 401

    # The batch is used up.
    assert admin_api.post(f"/api/import/excel/{summary['import_id']}/confirm").status_code == 404
    listing = admin_api.get("/api/import/history").json()
    assert listing["total"] == 1 and listing["items"][0]["file_name"] == "semester6_data.xlsx"


# ---------------------------------------------------------------- invalid rows


def test_invalid_rows_are_reported_and_skipped(admin_api: Api, db: Session) -> None:
    data = workbook(
        {
            "Students": [
                HEADERS["Students"],
                ["S-2001", "2023-SE-201", "Valid Student", SE, 6],
                ["S-2002", None, "No Roll Number", SE, 6],  # required field empty
                ["S-2001", "2023-SE-203", "Duplicate ID", SE, 6],  # duplicate of row 2
                ["S-2004", "2023-SE-204", "Bad Semester", SE, 9],
                ["S-2005", "2023-SE-205", "Unknown Department", "Physics", 6],
            ],
            "Enrollments": [HEADERS["Enrollments"], ["S-2001", "CS-399"]],  # course does not exist
            "Classrooms": [
                HEADERS["Classrooms"],
                ["R-301", "Room 301", "forty", "Lecture"],
                ["R-302", "Room 302", 40, "Garage"],
            ],
            "Availability": [HEADERS["Availability"], ["T-404", "Monday", "8.30", "10:00"]],
        }
    )
    summary = upload(admin_api, data).json()
    assert (summary["total_rows"], summary["valid_rows"], summary["invalid_rows"]) == (9, 1, 8)
    problems = {(e["row"], e["sheet"], e["column"]): e["problem"] for e in summary["errors"]}
    assert problems[(3, "Students", "Roll Number")] == "Required field is empty"
    assert problems[(4, "Students", "Student ID")] == "Duplicate of row 2"
    assert problems[(5, "Students", "Semester")] == "Use a whole number from 1 to 8"
    assert "does not exist" in problems[(6, "Students", "Department")]
    assert problems[(2, "Enrollments", "Course Code")] == "CS-399 does not exist in Courses"
    assert problems[(2, "Classrooms", "Capacity")] == '"forty" is not a valid number'
    assert "is not a room type" in problems[(3, "Classrooms", "Room Type")]
    assert problems[(2, "Availability", "Start Time")] == "Use HH:MM format (found 8.30)"
    assert problems[(2, "Availability", "Teacher ID")] == "T-404 does not exist in Teachers"

    history = admin_api.post(f"/api/import/excel/{summary['import_id']}/confirm").json()
    assert history["status"] == "NEEDS_FIXES"
    assert (history["successful_rows"], history["failed_rows"]) == (1, 8)
    assert [s.student_id for s in db.scalars(select(Student))] == ["S-2001"]  # only the valid row


def test_existing_records_are_duplicates(admin_api: Api, db: Session) -> None:
    upload_id = upload(admin_api, valid_workbook()).json()["import_id"]
    admin_api.post(f"/api/import/excel/{upload_id}/confirm")
    again = upload(admin_api, valid_workbook()).json()
    assert again["valid_rows"] == 0 and again["invalid_rows"] == 10
    assert any(e["problem"] == "Student S-1001 already exists" for e in again["errors"])


def test_confirm_validates_again(admin_api: Api, db: Session, department: Department) -> None:
    """A record added between upload and confirm is not imported twice."""
    summary = upload(admin_api, valid_workbook()).json()
    db.add(
        Student(
            student_id="S-1001",
            roll_number="2023-SE-999",
            name="Added Meanwhile",
            department_id=department.department_id,
            program="BS",
            semester=6,
        )
    )
    db.flush()
    history = admin_api.post(f"/api/import/excel/{summary['import_id']}/confirm").json()
    assert history["failed_rows"] >= 1 and history["status"] == "NEEDS_FIXES"
    assert db.get(Student, "S-1001").name == "Added Meanwhile"  # type: ignore[union-attr]


# ---------------------------------------------------------------- file checks (NFR-18)


def test_missing_columns_reject_the_file(admin_api: Api, db: Session) -> None:
    data = workbook(
        {"Students": [["Student ID", "Name", "Department", "Semester"], ["S-1", "A", SE, 6]]}
    )
    response = upload(admin_api, data, "students_batch2.xlsx")
    assert response.status_code == 422
    assert (
        response.json()["detail"] == "The sheet 'Students' is missing the column(s): Roll Number."
    )
    rejected = db.scalar(select(ImportHistory))
    assert rejected is not None and rejected.status == "REJECTED"
    assert count(db, ImportBatch) == 0


def test_workbook_without_template_sheets_is_rejected(admin_api: Api) -> None:
    response = upload(admin_api, workbook({"Sheet1": [["a", "b"], [1, 2]]}))
    assert response.status_code == 422 and "No template sheets" in response.json()["detail"]


@pytest.mark.parametrize(
    ("name", "content"),
    [
        ("data.xlsx", b"Student ID,Name\nS-1,Ayesha\n"),  # CSV renamed to .xlsx
        ("data.xlsx", b"\x89PNG\r\n\x1a\n" + b"0" * 100),  # image renamed to .xlsx
        ("data.csv", b"Student ID,Name\n"),  # wrong extension
        ("data.xls", b"\xd0\xcf\x11\xe0" + b"0" * 100),  # old Excel format
    ],
)
def test_non_xlsx_files_are_rejected(admin_api: Api, name: str, content: bytes) -> None:
    response = upload(admin_api, content, name, "application/octet-stream")
    assert response.status_code == 415
    assert response.json()["detail"] == "Only .xlsx files are accepted."


def test_zip_that_is_not_a_workbook_is_rejected(admin_api: Api) -> None:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("hello.txt", "not a workbook")
    assert upload(admin_api, buffer.getvalue()).status_code == 415


def test_file_over_10_mb_is_rejected(admin_api: Api) -> None:
    big = b"PK\x03\x04" + b"0" * (10 * 1024 * 1024)  # 10 MB + 4 bytes
    response = upload(admin_api, big, "big.xlsx")
    assert response.status_code == 413
    assert response.json()["detail"] == "The file is larger than 10 MB."


def test_only_administrators_import(api, hod: User, teacher: User) -> None:  # type: ignore[no-untyped-def]
    for user in (hod, teacher):
        assert upload(api(user), valid_workbook()).status_code == 403
        assert api(user).get("/api/import/history").status_code == 403


def test_another_admins_upload_cannot_be_confirmed(admin_api: Api, api, db: Session) -> None:  # type: ignore[no-untyped-def]
    from backend.app.models import Role
    from tests.helpers import make_user

    summary = upload(admin_api, valid_workbook()).json()
    other = make_user(db, "other@usindh.edu.pk", Role.ADMINISTRATOR)
    assert api(other).post(f"/api/import/excel/{summary['import_id']}/confirm").status_code == 404


# ---------------------------------------------------------------- performance (NFR-05)


def test_5000_rows_within_10_seconds(admin_api: Api, db: Session) -> None:
    students = [HEADERS["Students"]] + [
        [f"S-{n:05d}", f"2024-SE-{n:05d}", f"Student {n}", SE, 1 + n % 8] for n in range(1, 1001)
    ]
    courses = [HEADERS["Courses"]] + [
        [f"SE-{c}", f"Course {c}", SE, 6, None, None, None] for c in range(401, 405)
    ]
    enrollments = [HEADERS["Enrollments"]] + [
        [f"S-{n:05d}", f"SE-{c}"] for n in range(1, 1001) for c in range(401, 405)
    ]
    data = workbook({"Students": students, "Courses": courses, "Enrollments": enrollments[:3997]})

    started = time.perf_counter()
    summary = upload(admin_api, data).json()
    history = admin_api.post(f"/api/import/excel/{summary['import_id']}/confirm").json()
    elapsed = time.perf_counter() - started

    assert summary["total_rows"] == 5000 and summary["invalid_rows"] == 0
    assert history["successful_rows"] == 5000
    assert count(db, Enrollment) == 3996
    assert elapsed < 10, f"5,000 rows took {elapsed:.1f} s"

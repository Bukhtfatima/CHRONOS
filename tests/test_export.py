"""Timetable export to Excel and PDF (FR-55 – FR-59) for staff and the public viewer."""

import io
import time as timer
from datetime import time

import openpyxl
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import insert
from sqlalchemy.orm import Session

from backend.app.models import (
    Course,
    Timetable,
    TimetableEntry,
    TimetableStatus,
    TimetableType,
    User,
    Weekday,
)
from backend.services.export import ExportFormat, export_filename
from tests.timetable_data import MONDAY, World, make_timetable

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _sheet_rows(content: bytes) -> list[tuple[object, ...]]:
    book = openpyxl.load_workbook(io.BytesIO(content), read_only=True)
    return list(book.active.iter_rows(values_only=True))  # type: ignore[union-attr]


def test_head_exports_excel(api, db: Session, world: World) -> None:  # type: ignore[no-untyped-def]
    timetable, _, _ = make_timetable(db, world)
    response = api(world.hod).get(f"/api/timetables/{timetable.timetable_id}/export?format=xlsx")

    assert response.status_code == 200
    assert response.headers["content-type"] == XLSX
    assert (
        response.headers["content-disposition"]
        == 'attachment; filename="CHRONOS_SE_Sem6_Class_v1.xlsx"'
    )
    assert response.headers["cache-control"] == "no-store"
    rows = _sheet_rows(response.content)
    assert rows[0][0] == "Software Engineering – Semester 6 – Class Timetable"
    assert rows[2] == ("Day", "Time", "Course Code", "Course Title", "Teacher", "Room")
    assert rows[3] == (
        "Monday",
        "08:30 – 10:00",
        "SE-361",
        "Software Construction",
        "Dr. Rabia Abro",
        "Room 112",
    )
    assert len(rows) == 5


def test_head_exports_pdf(api, db: Session, world: World) -> None:  # type: ignore[no-untyped-def]
    timetable, _, _ = make_timetable(db, world, TimetableStatus.PUBLISHED, version=3)
    response = api(world.hod).get(f"/api/timetables/{timetable.timetable_id}/export?format=pdf")

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert "CHRONOS_SE_Sem6_Class_v3.pdf" in response.headers["content-disposition"]
    assert response.content.startswith(b"%PDF-")


def test_spreadsheet_text_never_becomes_a_formula(api, db: Session, world: World) -> None:  # type: ignore[no-untyped-def]
    world.se361.course_title = '=HYPERLINK("http://evil.example","Click")'
    db.commit()
    timetable, _, _ = make_timetable(db, world)
    response = api(world.hod).get(f"/api/timetables/{timetable.timetable_id}/export?format=xlsx")

    book = openpyxl.load_workbook(io.BytesIO(response.content))
    cell = book.active["D4"]  # type: ignore[index]
    assert cell.value == world.se361.course_title
    assert cell.data_type == "s"


def test_export_access_rules(api, db: Session, world: World, other_hod: User) -> None:  # type: ignore[no-untyped-def]
    draft, _, _ = make_timetable(db, world)
    published, _, _ = make_timetable(db, world, TimetableStatus.PUBLISHED, version=2)
    draft_url = f"/api/timetables/{draft.timetable_id}/export?format=pdf"

    assert api(world.rabia).get(draft_url).status_code == 404  # teachers: published only
    assert (
        api(world.rabia)
        .get(f"/api/timetables/{published.timetable_id}/export?format=pdf")
        .status_code
        == 200
    )
    assert api(other_hod).get(draft_url).status_code == 404
    assert api(world.hod).get(f"/api/timetables/{draft.timetable_id}/export").status_code == 422
    assert (
        api(world.hod).get(f"/api/timetables/{draft.timetable_id}/export?format=csv").status_code
        == 422
    )


def test_exam_export_has_dates(api, db: Session, world: World) -> None:  # type: ignore[no-untyped-def]
    timetable, _, _ = make_timetable(db, world)
    timetable.timetable_type = TimetableType.EXAMINATION
    db.commit()
    response = api(world.hod).get(f"/api/timetables/{timetable.timetable_id}/export?format=xlsx")
    rows = _sheet_rows(response.content)
    assert rows[2][:3] == ("Date", "Day", "Time")
    assert "CHRONOS_SE_Sem6_Exam_v1.xlsx" in response.headers["content-disposition"]


# ---------------------------------------------------------------- public download


def test_public_downloads_published_pdf_without_login(
    public: TestClient, db: Session, world: World
) -> None:
    timetable, _, _ = make_timetable(db, world, TimetableStatus.PUBLISHED)
    response = public.get(f"/api/public/timetables/{timetable.timetable_id}/export?format=pdf")
    assert response.status_code == 200
    assert response.content.startswith(b"%PDF-")
    assert "CHRONOS_SE_Sem6_Class_v1.pdf" in response.headers["content-disposition"]


@pytest.mark.parametrize(
    "status",
    [
        TimetableStatus.DRAFT,
        TimetableStatus.PENDING_APPROVAL,
        TimetableStatus.APPROVED,
        TimetableStatus.REJECTED,
    ],
)
def test_public_never_exports_unpublished(  # type: ignore[no-untyped-def]
    public: TestClient, db: Session, world: World, status
) -> None:
    timetable, _, _ = make_timetable(db, world, status)
    response = public.get(f"/api/public/timetables/{timetable.timetable_id}/export?format=pdf")
    assert response.status_code == 404
    assert response.json() == {"detail": "No published timetable is available yet."}


def test_public_export_is_pdf_only(public: TestClient, db: Session, world: World) -> None:
    timetable, _, _ = make_timetable(db, world, TimetableStatus.PUBLISHED)
    url = f"/api/public/timetables/{timetable.timetable_id}/export"
    assert public.get(f"{url}?format=xlsx").status_code == 422
    assert public.get(url).status_code == 200  # PDF is the default
    assert public.get("/api/public/timetables/999999/export").status_code == 404


# ---------------------------------------------------------------- names and speed


def test_filenames_are_safe() -> None:
    timetable = Timetable(
        semester=2, timetable_type=TimetableType.CLASS, version=12, status=TimetableStatus.DRAFT
    )
    assert (
        export_filename(timetable, "Department of Computer Science", ExportFormat.PDF)
        == "CHRONOS_DCS_Sem2_Class_v12.pdf"
    )
    assert (
        export_filename(timetable, 'Bad"; name\r\n../x', ExportFormat.XLSX)
        == "CHRONOS_BNX_Sem2_Class_v12.xlsx"
    )
    assert export_filename(timetable, "!!!", ExportFormat.PDF) == "CHRONOS_DEPT_Sem2_Class_v12.pdf"


@pytest.mark.parametrize("fmt", ["xlsx", "pdf"])
def test_thousand_entries_export_within_ten_seconds(api, db: Session, world: World, fmt) -> None:  # type: ignore[no-untyped-def]
    timetable, _, _ = make_timetable(db, world)
    course: Course = world.se361
    days = list(Weekday)
    db.execute(
        insert(TimetableEntry),
        [
            {
                "timetable_id": timetable.timetable_id,
                "course_id": course.course_id,
                "teacher_id": "T-001",
                "room_id": "R-112",
                "date": MONDAY,
                "day": days[n % len(days)],
                "start_time": time(8 + n % 8, 0),
                "end_time": time(9 + n % 8, 0),
            }
            for n in range(998)
        ],
    )
    db.commit()

    started = timer.perf_counter()
    response = api(world.hod).get(f"/api/timetables/{timetable.timetable_id}/export?format={fmt}")
    elapsed = timer.perf_counter() - started

    assert response.status_code == 200
    assert elapsed < 10, f"{fmt} export of 1,000 entries took {elapsed:.1f} s"
    if fmt == "xlsx":
        assert len(_sheet_rows(response.content)) == 3 + 1000

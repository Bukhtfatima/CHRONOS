"""Timetable export to Excel and PDF (FR-55 – FR-59).

Files are built in memory and never written to disk. 1,000 entries take well under a second
in either format, far inside the 10-second limit.
"""

import io
import re
from collections.abc import Sequence
from dataclasses import dataclass
from enum import StrEnum

from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.worksheet import Worksheet
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import LongTable, Paragraph, SimpleDocTemplate, Spacer, TableStyle

from backend.app.models import Timetable, TimetableEntry, TimetableStatus, TimetableType
from backend.services.scheduling_common import date_label, day_label, time_range

XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
PDF_MEDIA_TYPE = "application/pdf"

# Colours from the CHRONOS design (docs/chronos.html).
INK = "1E2A3B"
ACCENT = "2F5D8A"
HEADER_FILL = "E8EEF5"
ZEBRA = "F7F9FC"


class ExportFormat(StrEnum):
    XLSX = "xlsx"
    PDF = "pdf"


MEDIA_TYPES = {ExportFormat.XLSX: XLSX_MEDIA_TYPE, ExportFormat.PDF: PDF_MEDIA_TYPE}


@dataclass(frozen=True)
class ExportFile:
    content: bytes
    filename: str
    media_type: str


# ---------------------------------------------------------------- names and rows


def _initials(department_name: str) -> str:
    """ "Software Engineering" -> "SE"; never more than 6 letters."""
    words = re.findall(r"[A-Za-z0-9]+", department_name)
    initials = "".join(w[0] for w in words if w.lower() not in {"of", "and", "the", "for"})
    return (initials.upper() or "DEPT")[:6]


def export_filename(timetable: Timetable, department_name: str, fmt: ExportFormat) -> str:
    """A safe filename such as CHRONOS_SE_Sem6_Class_v3.pdf: only letters, digits and _ . -"""
    kind = "Class" if timetable.timetable_type is TimetableType.CLASS else "Exam"
    name = (
        f"CHRONOS_{_initials(department_name)}_Sem{timetable.semester}_{kind}"
        f"_v{timetable.version}.{fmt.value}"
    )
    return re.sub(r"[^A-Za-z0-9_.-]", "", name)


def _title(timetable: Timetable, department_name: str) -> str:
    kind = (
        "Class Timetable"
        if timetable.timetable_type is TimetableType.CLASS
        else "Examination Timetable"
    )
    return f"{department_name} – Semester {timetable.semester} – {kind}"


def _subtitle(timetable: Timetable) -> str:
    parts = [f"Version {timetable.version}", timetable.status.value.replace("_", " ").title()]
    if timetable.status is TimetableStatus.PUBLISHED and timetable.published_at is not None:
        parts.append(f"published {timetable.published_at:%d %b %Y}")
    parts.append(f"{date_label(timetable.start_date)} to {date_label(timetable.end_date)}")
    return " · ".join(parts)


def _columns(timetable: Timetable) -> list[str]:
    if timetable.timetable_type is TimetableType.EXAMINATION:
        return ["Date", "Day", "Time", "Course Code", "Course Title", "Teacher", "Room"]
    return ["Day", "Time", "Course Code", "Course Title", "Teacher", "Room"]


def _rows(timetable: Timetable, entries: Sequence[TimetableEntry]) -> list[list[str]]:
    exam = timetable.timetable_type is TimetableType.EXAMINATION
    ordered = sorted(
        entries,
        key=lambda e: (
            e.date if exam else list(type(e.day)).index(e.day),
            e.start_time,
            e.course.course_code,
        ),
    )
    rows = []
    for entry in ordered:
        row = [
            day_label(entry.day),
            time_range(entry.start_time, entry.end_time),
            entry.course.course_code,
            entry.course.course_title,
            entry.teacher.name,
            entry.room.room_name,
        ]
        rows.append([date_label(entry.date), *row] if exam else row)
    return rows


# ---------------------------------------------------------------- Excel


def _text_cell(sheet: Worksheet, value: str, *, bold: bool = False, fill: str | None = None):  # type: ignore[no-untyped-def]
    cell = WriteOnlyCell(sheet, value=value)
    # Always plain text: a value such as "=HYPERLINK(...)" must never become a formula.
    cell.data_type = "s"
    if bold:
        cell.font = Font(bold=True, color=INK)
    if fill:
        cell.fill = PatternFill("solid", fgColor=fill)
    cell.alignment = Alignment(vertical="top", wrap_text=False)
    return cell


def build_xlsx(
    timetable: Timetable, department_name: str, entries: Sequence[TimetableEntry]
) -> bytes:
    book = Workbook(write_only=True)
    sheet = book.create_sheet("Timetable")
    columns = _columns(timetable)
    widths = {"Date": 14, "Day": 12, "Time": 15, "Course Code": 13, "Course Title": 38}
    for index, name in enumerate(columns, start=1):
        sheet.column_dimensions[chr(64 + index)].width = widths.get(name, 26)
    sheet.freeze_panes = "A4"

    title = _text_cell(sheet, _title(timetable, department_name))
    title.font = Font(bold=True, size=14, color=ACCENT)
    sheet.append([title])
    sheet.append([_text_cell(sheet, _subtitle(timetable))])
    sheet.append([_text_cell(sheet, name, bold=True, fill=HEADER_FILL) for name in columns])
    for row in _rows(timetable, entries):
        sheet.append([_text_cell(sheet, value) for value in row])

    buffer = io.BytesIO()
    book.save(buffer)
    return buffer.getvalue()


# ---------------------------------------------------------------- PDF


def _pdf_text(value: str) -> str:
    """Paragraph text is mini-markup; escape it so names are shown exactly as typed."""
    return value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def build_pdf(
    timetable: Timetable, department_name: str, entries: Sequence[TimetableEntry]
) -> bytes:
    buffer = io.BytesIO()
    document = SimpleDocTemplate(
        buffer,
        pagesize=landscape(A4),
        leftMargin=14 * mm,
        rightMargin=14 * mm,
        topMargin=14 * mm,
        bottomMargin=14 * mm,
        title=_title(timetable, department_name),
        author="CHRONOS",
    )
    title_style = ParagraphStyle(
        "title", fontName="Helvetica-Bold", fontSize=15, textColor=colors.HexColor(f"#{ACCENT}")
    )
    small = ParagraphStyle(
        "small", fontName="Helvetica", fontSize=9, textColor=colors.HexColor("#5B6B7F")
    )
    cell = ParagraphStyle("cell", fontName="Helvetica", fontSize=8.5, leading=10.5)
    head = ParagraphStyle("head", parent=cell, fontName="Helvetica-Bold")

    columns = _columns(timetable)
    rows = _rows(timetable, entries)
    data = [[Paragraph(_pdf_text(c), head) for c in columns]]
    data += [[Paragraph(_pdf_text(v), cell) for v in row] for row in rows]
    if not rows:
        data.append([Paragraph("No entries.", cell)] + [""] * (len(columns) - 1))

    widths = {"Date": 28, "Day": 22, "Time": 28, "Course Code": 24, "Course Title": 70}
    col_widths = [widths.get(c, 46) * mm for c in columns]
    table = LongTable(data, colWidths=col_widths, repeatRows=1, hAlign="LEFT")
    style = [
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor(f"#{HEADER_FILL}")),
        ("LINEBELOW", (0, 0), (-1, 0), 0.8, colors.HexColor(f"#{ACCENT}")),
        ("LINEBELOW", (0, 1), (-1, -1), 0.25, colors.HexColor("#D5DCE6")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]
    style += [
        ("BACKGROUND", (0, i), (-1, i), colors.HexColor(f"#{ZEBRA}"))
        for i in range(2, len(data), 2)
    ]
    table.setStyle(TableStyle(style))

    def footer(canvas, doc) -> None:  # type: ignore[no-untyped-def]
        canvas.saveState()
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(colors.HexColor("#5B6B7F"))
        canvas.drawString(14 * mm, 8 * mm, "CHRONOS – Smart Examination and Class Timetable")
        canvas.drawRightString(landscape(A4)[0] - 14 * mm, 8 * mm, f"Page {doc.page}")
        canvas.restoreState()

    story = [
        Paragraph(_pdf_text(_title(timetable, department_name)), title_style),
        Spacer(1, 2 * mm),
        Paragraph(_pdf_text(_subtitle(timetable)), small),
        Spacer(1, 5 * mm),
        table,
    ]
    document.build(story, onFirstPage=footer, onLaterPages=footer)
    return buffer.getvalue()


# ---------------------------------------------------------------- entry point


def export(
    timetable: Timetable,
    department_name: str,
    entries: Sequence[TimetableEntry],
    fmt: ExportFormat,
) -> ExportFile:
    builder = build_pdf if fmt is ExportFormat.PDF else build_xlsx
    return ExportFile(
        content=builder(timetable, department_name, entries),
        filename=export_filename(timetable, department_name, fmt),
        media_type=MEDIA_TYPES[fmt],
    )

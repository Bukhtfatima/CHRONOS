"""The conflict checker: one small dataset per conflict type (BR-01 – BR-07)."""

import time
from dataclasses import replace
from datetime import date
from datetime import time as clock

from backend.app.models import TimetableType, Weekday
from backend.services.conflict_checker import (
    CheckContext,
    EntryFacts,
    check_entries,
    check_entry,
    count_by_type,
)

MON = date(2026, 9, 7)  # a Monday


def entry(entry_id: int, **changes) -> EntryFacts:  # type: ignore[no-untyped-def]
    base = EntryFacts(
        entry_id=entry_id,
        course_id=entry_id,
        course_code=f"SE-{360 + entry_id}",
        teacher_id=f"T-{entry_id:03d}",
        teacher_name=f"Teacher {entry_id}",
        room_id=f"R-{entry_id}",
        room_name=f"Room {entry_id}",
        room_capacity=60,
        date=MON,
        day=Weekday.MONDAY,
        start=clock(8, 30),
        end=clock(10, 0),
    )
    return replace(base, **changes)


def context(students=None, availability=None, kind=TimetableType.CLASS) -> CheckContext:  # type: ignore[no-untyped-def]
    return CheckContext(
        timetable_type=kind,
        start_date=date(2026, 9, 1),
        end_date=date(2027, 1, 15),
        students_by_course=students or {},
        availability=availability or {},
    )


def types(conflicts) -> list[str]:  # type: ignore[no-untyped-def]
    return sorted(c.conflict_type.value for c in conflicts)


def test_a_clean_timetable_has_no_conflicts() -> None:
    entries = [
        entry(1),
        entry(2, start=clock(10, 0), end=clock(11, 30)),
        entry(3, day=Weekday.TUESDAY, date=date(2026, 9, 8)),
    ]
    students = {1: frozenset({"S1"}), 2: frozenset({"S1"}), 3: frozenset({"S1"})}
    assert check_entries(entries, context(students)) == []


def test_student_conflict_when_courses_share_students() -> None:
    students = {1: frozenset({"S1", "S2", "S3"}), 2: frozenset({"S2", "S3", "S9"})}
    conflicts = check_entries([entry(1), entry(2)], context(students))
    assert types(conflicts) == ["STUDENT"]
    assert conflicts[0].entry_ids == (1, 2)
    assert (
        conflicts[0].description
        == "Student overlap between SE-361 and SE-362 (2 students) on Monday 08:30 – 10:00."
    )
    # Different students: no conflict.
    assert (
        check_entries([entry(1), entry(2)], context({1: frozenset({"A"}), 2: frozenset({"B"})}))
        == []
    )


def test_teacher_conflict_and_availability() -> None:
    clash = check_entries(
        [entry(1), entry(2, teacher_id="T-001", teacher_name="Engr. Amir Mal")], context()
    )
    assert types(clash) == ["TEACHER"]

    availability = {"T-001": [(Weekday.MONDAY, clock(10, 0), clock(11, 30))]}
    outside = check_entries([entry(1)], context(availability=availability))
    assert (
        types(outside) == ["TEACHER"]
        and "not available on Monday 08:30 – 10:00" in outside[0].description
    )
    # Back-to-back periods cover a longer exam.
    two_periods = {
        "T-001": [
            (Weekday.MONDAY, clock(8, 30), clock(10, 0)),
            (Weekday.MONDAY, clock(10, 0), clock(11, 30)),
        ]
    }
    exam = entry(1, end=clock(11, 30))
    assert check_entries([exam], context(availability=two_periods)) == []


def test_classroom_conflict() -> None:
    conflicts = check_entries([entry(1), entry(2, room_id="R-1", room_name="Room 1")], context())
    assert types(conflicts) == ["CLASSROOM"]


def test_capacity_conflict() -> None:
    students = {1: frozenset(f"S{n}" for n in range(61))}
    conflicts = check_entries([entry(1)], context(students))
    assert types(conflicts) == ["CAPACITY"]
    assert conflicts[0].description == "Room 1 has 60 seats for 61 students in SE-361."


def test_time_slot_conflicts() -> None:
    backwards = entry(1, start=clock(10, 0), end=clock(9, 0))
    outside = entry(2, date=date(2027, 3, 1), day=Weekday.MONDAY)
    wrong_day = entry(3, day=Weekday.FRIDAY)
    conflicts = check_entries([backwards, outside, wrong_day], context())
    assert types(conflicts) == ["TIME_SLOT", "TIME_SLOT", "TIME_SLOT"]


def test_two_sessions_of_the_same_course_at_once() -> None:
    conflicts = check_entries([entry(1), entry(2, course_id=1, course_code="SE-361")], context())
    assert "STUDENT" in types(conflicts)


def test_exams_clash_by_date_classes_by_weekday() -> None:
    students = {1: frozenset({"S1"}), 2: frozenset({"S1"})}
    next_monday = entry(2, date=date(2026, 9, 14))
    # Weekly classes: both Mondays 08:30 -> clash.
    assert types(check_entries([entry(1), next_monday], context(students))) == ["STUDENT"]
    # Exams: different dates -> no clash.
    assert (
        check_entries([entry(1), next_monday], context(students, kind=TimetableType.EXAMINATION))
        == []
    )


def test_all_conflict_types_are_counted() -> None:
    students = {1: frozenset({"S1"}), 2: frozenset({"S1"})}
    clash = entry(2, teacher_id="T-001", room_id="R-1", room_name="Room 1")
    counts = count_by_type(check_entries([entry(1), clash], context(students)))
    assert counts == {"STUDENT": 1, "TEACHER": 1, "CLASSROOM": 1, "TIME_SLOT": 0, "CAPACITY": 0}


def test_single_entry_edit_is_checked_quickly() -> None:
    """NFR-03 / prompt: validating one edit must take well under 1 second."""
    days = [Weekday.MONDAY, Weekday.TUESDAY, Weekday.WEDNESDAY, Weekday.THURSDAY, Weekday.FRIDAY]
    dates = [date(2026, 9, 7 + i) for i in range(5)]
    slots = [
        (clock(8, 30), clock(10, 0)),
        (clock(10, 0), clock(11, 30)),
        (clock(12, 0), clock(13, 30)),
        (clock(13, 30), clock(15, 0)),
    ]
    others = [
        entry(
            n,
            day=days[n % 5],
            date=dates[n % 5],
            start=slots[n % 4][0],
            end=slots[n % 4][1],
            room_id=f"R-{n % 40}",
        )
        for n in range(1, 1001)
    ]
    students = {n: frozenset(f"S{(n * 7 + k) % 500}" for k in range(40)) for n in range(1, 1002)}
    candidate = entry(1001, start=clock(8, 30), end=clock(10, 0))
    started = time.perf_counter()
    found = check_entry(candidate, others, context(students))
    assert time.perf_counter() - started < 1.0
    assert found  # it clashes with the Monday 08:30 entries

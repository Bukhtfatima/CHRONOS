"""The CP-SAT scheduler on small hand-made datasets and the NFR-02 performance dataset.

Every generated timetable is re-checked with the conflict checker, so the two stay consistent.
"""

import time
from collections import Counter
from datetime import date
from datetime import time as clock

from backend.app.models import RoomType, TimetableType, Weekday
from backend.services.conflict_checker import CheckContext, EntryFacts, check_entries
from backend.services.scheduler import CourseInput, Problem, RoomInput, ScheduleResult, schedule
from backend.services.scheduling_common import ConflictType

TERM = (date(2026, 9, 1), date(2027, 1, 15))
EXAMS = (date(2027, 1, 4), date(2027, 1, 8))  # Monday – Friday: 10 sittings


def course(
    cid: int, teacher: str | None, students: set[str], sessions: int = 3, lab: bool = False
) -> CourseInput:
    return CourseInput(
        cid, f"SE-{300 + cid}", teacher, f"Teacher {teacher}", sessions, lab, frozenset(students)
    )


def rooms(*specs: tuple[str, int, RoomType]) -> list[RoomInput]:
    return [RoomInput(rid, rid, capacity, kind) for rid, capacity, kind in specs]


LECTURE_ROOMS = rooms(
    ("R-1", 60, RoomType.LECTURE), ("R-2", 60, RoomType.LECTURE), ("R-3", 120, RoomType.LECTURE)
)


def solve(problem: Problem, limit: float = 10) -> ScheduleResult:
    return schedule(problem, time_limit_seconds=limit)


def verify(problem: Problem, result: ScheduleResult) -> list:  # type: ignore[type-arg]
    """Runs the conflict checker over the generated entries."""
    by_id = {c.course_id: c for c in problem.courses}
    room_by_id = {r.room_id: r for r in problem.rooms}
    facts = [
        EntryFacts(
            entry_id=n,
            course_id=e.course_id,
            course_code=by_id[e.course_id].course_code,
            teacher_id=e.teacher_id,
            teacher_name=e.teacher_id,
            room_id=e.room_id,
            room_name=e.room_id,
            room_capacity=room_by_id[e.room_id].capacity,
            date=e.date,
            day=e.day,
            start=e.start,
            end=e.end,
        )
        for n, e in enumerate(result.entries, start=1)
    ]
    ctx = CheckContext(
        timetable_type=problem.kind,
        start_date=problem.start_date,
        end_date=problem.end_date,
        students_by_course={c.course_id: c.students for c in problem.courses},
        availability=problem.availability,
    )
    return check_entries(facts, ctx)


def class_problem(courses: list[CourseInput], room_list=None, availability=None) -> Problem:  # type: ignore[no-untyped-def]
    return Problem(
        TimetableType.CLASS, *TERM, courses, room_list or LECTURE_ROOMS, availability or {}
    )


COHORT = {f"S{n}" for n in range(50)}


# ---------------------------------------------------------------- class timetables


def test_semester_cohort_gets_a_clash_free_week() -> None:
    courses = [course(i, f"T{i}", COHORT, sessions=3) for i in range(1, 7)]
    problem = class_problem(courses)
    result = solve(problem)
    assert result.unresolved == []
    assert result.scheduled_sessions == 18
    assert verify(problem, result) == []
    # Weekly slots only (Mon – Fri, the four frontend periods), dates are first occurrences.
    assert {e.start for e in result.entries} <= {
        clock(8, 30),
        clock(10, 0),
        clock(12, 0),
        clock(13, 30),
    }
    assert all(e.date.weekday() < 5 and TERM[0] <= e.date <= TERM[1] for e in result.entries)
    # Sessions of a course are spread over different days.
    per_day = Counter((e.course_id, e.day) for e in result.entries)
    assert max(per_day.values()) == 1


def test_lab_course_gets_a_lab_and_capacity_is_respected() -> None:
    big = {f"S{n}" for n in range(100)}
    courses = [course(1, "T1", big, 2), course(2, "T2", COHORT, 2, lab=True)]
    room_list = rooms(
        ("R-60", 60, RoomType.LECTURE),
        ("R-120", 120, RoomType.LECTURE),
        ("LAB-1", 60, RoomType.LAB),
    )
    problem = class_problem(courses, room_list)
    result = solve(problem)
    assert result.unresolved == [] and verify(problem, result) == []
    assert {e.room_id for e in result.entries if e.course_id == 1} == {"R-120"}
    assert {e.room_id for e in result.entries if e.course_id == 2} == {"LAB-1"}


def test_teacher_availability_is_respected() -> None:
    availability = {"T1": [(Weekday.THURSDAY, clock(8, 30), clock(15, 0))]}
    problem = class_problem([course(1, "T1", COHORT, sessions=2)], availability=availability)
    result = solve(problem)
    assert result.unresolved == [] and verify(problem, result) == []
    assert {e.day for e in result.entries} == {Weekday.THURSDAY}


def test_one_teacher_never_teaches_two_classes_at_once() -> None:
    courses = [course(1, "T1", {"A"}, 4), course(2, "T1", {"B"}, 4)]
    problem = class_problem(courses)
    result = solve(problem)
    assert result.unresolved == [] and verify(problem, result) == []


def test_impossible_dataset_reports_unresolved_conflicts() -> None:
    """Too few slots for the cohort, a teacher with too little availability, a class too big
    for every room and a course without a teacher."""
    crowded = [course(i, f"T{i}", COHORT, sessions=4) for i in range(1, 7)]  # 24 classes > 20 slots
    scarce = course(7, "T7", {"X1"}, sessions=3)
    huge = course(8, "T8", {f"H{n}" for n in range(500)}, sessions=1)
    orphan = course(9, None, {"Y1"}, sessions=2)
    availability = {"T7": [(Weekday.MONDAY, clock(8, 30), clock(10, 0))]}
    problem = class_problem([*crowded, scarce, huge, orphan], availability=availability)
    result = solve(problem)

    kinds = Counter(c.conflict_type for c in result.unresolved)
    assert kinds[ConflictType.TIME_SLOT] >= 1  # cohort does not fit into 20 slots
    descriptions = " | ".join(c.description for c in result.unresolved)
    assert "Teacher T7 is available in only 1 time slot(s), but SE-307 needs 3." in descriptions
    assert "No room has enough seats for SE-308 (500 students)." in descriptions
    assert "SE-309 has no teacher assigned." in descriptions
    # The best partial timetable is still clash-free and uses every slot for the cohort.
    assert verify(problem, result) == []
    assert sum(1 for e in result.entries if e.course_id <= 6) == 20


# ---------------------------------------------------------------- examination timetables


def exam_problem(courses: list[CourseInput], minutes: int = 180) -> Problem:
    hall = rooms(("H-1", 150, RoomType.EXAM_HALL), ("R-1", 60, RoomType.LECTURE))
    return Problem(TimetableType.EXAMINATION, *EXAMS, courses, hall, {}, minutes)


def test_one_exam_per_course_without_student_clashes() -> None:
    courses = [course(i, f"T{i}", COHORT, sessions=3) for i in range(1, 7)]
    problem = exam_problem(courses, minutes=120)
    result = solve(problem)
    assert result.unresolved == [] and verify(problem, result) == []
    assert sorted(e.course_id for e in result.entries) == [1, 2, 3, 4, 5, 6]  # exactly one each
    assert all(EXAMS[0] <= e.date <= EXAMS[1] for e in result.entries)
    assert {(e.start, e.end) for e in result.entries} <= {
        (clock(8, 30), clock(10, 30)),
        (clock(12, 0), clock(14, 0)),
    }
    # 6 exams, 5 days: a student sits at most two exams on one day, never two at once.
    assert max(Counter(e.date for e in result.entries).values()) <= 2


def test_exam_rooms_cover_enrolment() -> None:
    big = {f"S{n}" for n in range(140)}
    problem = exam_problem([course(1, "T1", big), course(2, "T2", {"A"})])
    result = solve(problem)
    assert result.unresolved == [] and verify(problem, result) == []
    assert next(e.room_id for e in result.entries if e.course_id == 1) == "H-1"


def test_too_many_exams_for_the_period_are_reported() -> None:
    courses = [
        course(i, f"T{i}", COHORT) for i in range(1, 13)
    ]  # 12 exams, 10 sittings, one cohort
    problem = exam_problem(courses)
    result = solve(problem)
    assert len(result.entries) == 10 and verify(problem, result) == []
    assert len(result.unresolved) == 2
    assert all("No clash-free exam slot" in c.description for c in result.unresolved)


# ---------------------------------------------------------------- performance (NFR-02)


def performance_problem() -> Problem:
    """500 students in 10 groups of 50, 100 courses (10 per group), 50 teachers with two
    courses each, 30 rooms (20 lecture rooms, 10 labs)."""
    groups = [{f"S{g * 50 + n:03d}" for n in range(50)} for g in range(10)]
    courses = [
        CourseInput(
            course_id=c,
            course_code=f"C-{c:03d}",
            teacher_id=f"T{c // 2:02d}",
            teacher_name=f"Teacher {c // 2}",
            weekly_sessions=1 + c % 2,  # 1 or 2 classes a week
            requires_lab=c % 5 == 0,
            students=frozenset(groups[c // 10]),
        )
        for c in range(100)
    ]
    room_list = [RoomInput(f"R-{r:02d}", f"Room {r}", 60, RoomType.LECTURE) for r in range(20)]
    room_list += [RoomInput(f"L-{r:02d}", f"Lab {r}", 60, RoomType.LAB) for r in range(10)]
    return Problem(TimetableType.CLASS, *TERM, courses, room_list, {})


def test_performance_dataset_within_60_seconds() -> None:
    problem = performance_problem()
    started = time.perf_counter()
    result = schedule(problem, time_limit_seconds=30)
    elapsed = time.perf_counter() - started
    assert elapsed < 60, f"took {elapsed:.1f} s"
    assert result.scheduled_sessions == result.required_sessions == 150
    assert result.unresolved == []
    assert verify(problem, result) == []

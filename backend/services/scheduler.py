"""Timetable generation with Google OR-Tools CP-SAT (FR-23 – FR-35, NFR-02).

Model
-----
One boolean y[c, s] per course c and usable slot s ("course c takes place in slot s").
Hard rules (BR-01 – BR-06):
  * at most the required number of sessions per course (weekly sessions, or 1 exam);
  * a teacher teaches at most one course per slot, and only inside their availability;
  * two courses that share a student never share a slot;
  * rooms: in every slot, for every room size, the courses needing at least that many seats
    never outnumber the rooms with at least that many seats.
The objective schedules as many sessions as possible, then spreads a course's sessions over
different days (classes) and a student's exams over different days (exams).

Why rooms are not decision variables: suitable rooms form nested sets by capacity (a room
that fits 60 students also fits 40), and labs / other rooms are separate families. For nested
sets the per-size counting rule above is exactly Hall's condition, so after solving, giving
each course the smallest free room that fits (largest course first) always succeeds. This
keeps the model small enough for 100 courses and 30 rooms well inside the 60-second target.

When not everything fits, the best timetable found within the time limit is returned with a
list of unresolved items instead of failing.
"""

import os
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import date, time, timedelta
from itertools import combinations
from time import perf_counter

from ortools.sat.python import cp_model

from backend.app.models import RoomType, TimetableType, Weekday
from backend.services.scheduling_common import (
    CLASS_SLOTS,
    DEFAULT_EXAM_MINUTES,
    EXAM_SITTINGS,
    TEACHING_DAYS,
    Availability,
    AvailabilityIndex,
    ConflictItem,
    ConflictType,
    add_minutes,
    first_date_on_or_after,
    weekday_of,
)

# Above this many (pair, day) combinations the exam spreading preference is skipped, so very
# large datasets stay fast (the hard rules are always enforced).
MAX_SPREAD_TERMS = 20_000


@dataclass(frozen=True)
class CourseInput:
    course_id: int
    course_code: str
    teacher_id: str | None
    teacher_name: str
    weekly_sessions: int
    requires_lab: bool
    students: frozenset[str]


@dataclass(frozen=True)
class RoomInput:
    room_id: str
    room_name: str
    capacity: int
    room_type: RoomType


@dataclass(frozen=True)
class Problem:
    kind: TimetableType
    start_date: date
    end_date: date
    courses: Sequence[CourseInput]
    rooms: Sequence[RoomInput]
    availability: Availability
    exam_minutes: int = DEFAULT_EXAM_MINUTES


@dataclass(frozen=True)
class Slot:
    index: int
    date: date
    day: Weekday
    start: time
    end: time


@dataclass(frozen=True)
class PlannedEntry:
    course_id: int
    teacher_id: str
    room_id: str
    date: date
    day: Weekday
    start: time
    end: time


@dataclass
class ScheduleResult:
    entries: list[PlannedEntry] = field(default_factory=list)
    unresolved: list[ConflictItem] = field(default_factory=list)
    status: str = "NOT_SOLVED"
    seconds: float = 0.0
    required_sessions: int = 0

    @property
    def scheduled_sessions(self) -> int:
        return len(self.entries)


# ---------------------------------------------------------------- slots and rooms


def build_slots(problem: Problem) -> list[Slot]:
    slots: list[Slot] = []
    if problem.kind is TimetableType.CLASS:
        # Weekly pattern: each slot's date is its first occurrence in the term.
        for day in TEACHING_DAYS:
            first = first_date_on_or_after(problem.start_date, day)
            if first > problem.end_date:
                continue
            for start, end in CLASS_SLOTS:
                slots.append(Slot(len(slots), first, day, start, end))
        return slots
    current = problem.start_date
    while current <= problem.end_date:
        day = weekday_of(current)
        if day is not None and day in TEACHING_DAYS:
            for start in EXAM_SITTINGS:
                slots.append(
                    Slot(len(slots), current, day, start, add_minutes(start, problem.exam_minutes))
                )
        current += timedelta(days=1)
    return slots


def room_family(problem: Problem, course: CourseInput) -> str:
    """Labs host lab courses; exams use exam halls and lecture rooms; other classes use
    lecture rooms and exam halls."""
    if problem.kind is TimetableType.EXAMINATION:
        return "exam"
    return "lab" if course.requires_lab else "lecture"


def family_rooms(problem: Problem, family: str) -> list[RoomInput]:
    types = {
        "lab": {RoomType.LAB},
        "lecture": {RoomType.LECTURE, RoomType.EXAM_HALL},
        "exam": {RoomType.EXAM_HALL, RoomType.LECTURE},
    }[family]
    return sorted(
        (r for r in problem.rooms if r.room_type in types), key=lambda r: (r.capacity, r.room_id)
    )


# ---------------------------------------------------------------- solving


def schedule(
    problem: Problem, *, time_limit_seconds: float = 30.0, workers: int | None = None
) -> ScheduleResult:
    started = perf_counter()
    result = ScheduleResult()
    slots = build_slots(problem)
    availability = AvailabilityIndex(problem.availability)
    is_exam = problem.kind is TimetableType.EXAMINATION

    def needed(course: CourseInput) -> int:
        return 1 if is_exam else course.weekly_sessions

    result.required_sessions = sum(needed(c) for c in problem.courses)
    if not slots:
        result.unresolved.append(
            ConflictItem(ConflictType.TIME_SLOT, "The selected period contains no teaching days.")
        )
        result.status = "NO_SLOTS"
        return result

    # ---- which courses can be scheduled at all, and where
    schedulable: list[CourseInput] = []
    allowed: dict[int, list[Slot]] = {}
    seats: dict[int, int] = {}
    for course in problem.courses:
        family = room_family(problem, course)
        need_seats = max(len(course.students), 1)
        if course.teacher_id is None:
            result.unresolved.append(
                ConflictItem(ConflictType.TEACHER, f"{course.course_code} has no teacher assigned.")
            )
            continue
        if not any(r.capacity >= need_seats for r in family_rooms(problem, family)):
            kind = "lab" if family == "lab" else "room"
            result.unresolved.append(
                ConflictItem(
                    ConflictType.CAPACITY,
                    f"No {kind} has enough seats for {course.course_code} ({need_seats} students).",
                )
            )
            continue
        usable = [s for s in slots if availability.covers(course.teacher_id, s.day, s.start, s.end)]
        if not usable:
            result.unresolved.append(
                ConflictItem(
                    ConflictType.TEACHER,
                    f"{course.teacher_name} has no available time for {course.course_code}.",
                )
            )
            continue
        schedulable.append(course)
        allowed[course.course_id] = usable
        seats[course.course_id] = need_seats

    model = cp_model.CpModel()
    y: dict[tuple[int, int], cp_model.IntVar] = {}
    for course in schedulable:
        for slot in allowed[course.course_id]:
            y[course.course_id, slot.index] = model.new_bool_var(
                f"y_{course.course_id}_{slot.index}"
            )

    def at(course_id: int, slot_index: int) -> list[cp_model.IntVar]:
        var = y.get((course_id, slot_index))
        return [var] if var is not None else []

    # Sessions per course (at most the requirement; the objective fills as many as possible).
    for course in schedulable:
        model.add(
            sum(y[course.course_id, s.index] for s in allowed[course.course_id]) <= needed(course)
        )

    # Teacher: one course per slot (BR-03).
    by_teacher: dict[str, list[CourseInput]] = {}
    for course in schedulable:
        by_teacher.setdefault(course.teacher_id or "", []).append(course)
    for courses in by_teacher.values():
        if len(courses) < 2:
            continue
        for slot in slots:
            terms = [v for c in courses for v in at(c.course_id, slot.index)]
            if len(terms) > 1:
                model.add_at_most_one(terms)

    # Students: courses that share a student never share a slot (BR-01, BR-02).
    clashing = [
        (a, b)
        for a, b in combinations(schedulable, 2)
        if a.students and b.students and not a.students.isdisjoint(b.students)
    ]
    for a, b in clashing:
        for slot in slots:
            terms = at(a.course_id, slot.index) + at(b.course_id, slot.index)
            if len(terms) == 2:
                model.add_at_most_one(terms)

    # Rooms: per slot and size threshold, demand never exceeds the rooms that fit (BR-04, BR-05).
    families: dict[str, list[CourseInput]] = {}
    for course in schedulable:
        families.setdefault(room_family(problem, course), []).append(course)
    for family, courses in families.items():
        capacities = [r.capacity for r in family_rooms(problem, family)]
        for threshold in sorted({seats[c.course_id] for c in courses}):
            supply = sum(1 for cap in capacities if cap >= threshold)
            demanding = [c for c in courses if seats[c.course_id] >= threshold]
            if len(demanding) <= supply:
                continue  # can never be exceeded
            for slot in slots:
                terms = [v for c in demanding for v in at(c.course_id, slot.index)]
                if len(terms) > supply:
                    model.add(sum(terms) <= supply)

    # Preferences.
    penalties: list[cp_model.LinearExprT] = []
    if not is_exam:
        # Spread a course's sessions over different days.
        for course in schedulable:
            if needed(course) < 2:
                continue
            for day in TEACHING_DAYS:
                terms = [
                    y[course.course_id, s.index] for s in allowed[course.course_id] if s.day is day
                ]
                if len(terms) > 1:
                    extra = model.new_int_var(0, len(terms), f"extra_{course.course_id}_{day}")
                    model.add(extra >= sum(terms) - 1)
                    penalties.append(extra)
    else:
        # Avoid two exams on the same day for a student.
        dates = sorted({s.date for s in slots})
        if len(clashing) * len(dates) <= MAX_SPREAD_TERMS:
            for a, b in clashing:
                for day in dates:
                    terms = [
                        v
                        for s in slots
                        if s.date == day
                        for v in at(a.course_id, s.index) + at(b.course_id, s.index)
                    ]
                    if len(terms) > 1:
                        same_day = model.new_bool_var(f"sameday_{a.course_id}_{b.course_id}_{day}")
                        model.add(same_day >= sum(terms) - 1)
                        penalties.append(same_day)

    scheduled = sum(y.values()) if y else 0
    model.maximize(1000 * scheduled - 10 * sum(penalties) if penalties else 1000 * scheduled)

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = float(time_limit_seconds)
    solver.parameters.num_workers = workers or min(8, os.cpu_count() or 4)
    solver.parameters.random_seed = 7
    status = solver.solve(model) if y else cp_model.OPTIMAL
    result.status = solver.status_name(status) if y else "OPTIMAL"

    chosen: dict[int, list[int]] = {}  # slot index -> course ids
    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        for (course_id, slot_index), var in y.items():
            if solver.value(var):
                chosen.setdefault(slot_index, []).append(course_id)

    # ---- rooms: largest course first, smallest room that fits
    courses_by_id = {c.course_id: c for c in schedulable}
    placed: dict[int, int] = {c.course_id: 0 for c in schedulable}
    for slot in slots:
        taken: set[str] = set()
        for course_id in sorted(chosen.get(slot.index, []), key=lambda cid: -seats[cid]):
            course = courses_by_id[course_id]
            room = next(
                (
                    r
                    for r in family_rooms(problem, room_family(problem, course))
                    if r.capacity >= seats[course_id] and r.room_id not in taken
                ),
                None,
            )
            if room is None:  # cannot happen when the counting rule holds; kept as a safety net
                continue
            taken.add(room.room_id)
            placed[course_id] += 1
            result.entries.append(
                PlannedEntry(
                    course_id=course_id,
                    teacher_id=course.teacher_id or "",
                    room_id=room.room_id,
                    date=slot.date,
                    day=slot.day,
                    start=slot.start,
                    end=slot.end,
                )
            )

    # ---- explain what could not be scheduled
    for course in schedulable:
        missing = needed(course) - placed[course.course_id]
        if missing <= 0:
            continue
        usable = len(allowed[course.course_id])
        if usable < needed(course) and availability.restricts(course.teacher_id or ""):
            description = (
                f"{course.teacher_name} is available in only {usable} time slot(s), "
                f"but {course.course_code} needs {needed(course)}."
            )
            result.unresolved.append(ConflictItem(ConflictType.TEACHER, description))
        elif is_exam:
            result.unresolved.append(
                ConflictItem(
                    ConflictType.TIME_SLOT,
                    f"No clash-free exam slot was found for {course.course_code} "
                    "in the selected period.",
                )
            )
        else:
            result.unresolved.append(
                ConflictItem(
                    ConflictType.TIME_SLOT,
                    f"Only {placed[course.course_id]} of {needed(course)} classes of "
                    f"{course.course_code} could be scheduled without clashes.",
                )
            )

    result.entries.sort(key=lambda e: (e.date, e.start, e.course_id))
    result.seconds = perf_counter() - started
    return result

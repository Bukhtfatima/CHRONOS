"""The single conflict checker (BR-01 – BR-07, BR-10, FR-36 – FR-40).

Used by generation, /validate, single-entry edits and approval, so the rules are checked the
same way everywhere. Pure Python over plain data: no database access inside.

Two entries clash when they overlap in time on the same day (weekly class timetables) or on
the same date (examination timetables).
"""

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, time

from backend.app.models import TimetableType, Weekday
from backend.services.scheduling_common import (
    Availability,
    AvailabilityIndex,
    ConflictItem,
    ConflictType,
    date_label,
    day_label,
    time_range,
    weekday_of,
)


@dataclass(frozen=True)
class EntryFacts:
    """Everything the checker needs to know about one timetable entry."""

    entry_id: int
    course_id: int
    course_code: str
    teacher_id: str
    teacher_name: str
    room_id: str
    room_name: str
    room_capacity: int
    date: date
    day: Weekday
    start: time
    end: time


@dataclass(frozen=True)
class CheckContext:
    timetable_type: TimetableType
    start_date: date
    end_date: date
    # course_id -> enrolled student ids (BR-01, BR-02, BR-05)
    students_by_course: Mapping[int, frozenset[str]]
    availability: Availability


def _group_key(entry: EntryFacts, kind: TimetableType) -> object:
    return entry.date if kind is TimetableType.EXAMINATION else entry.day


def _when(entry: EntryFacts, kind: TimetableType) -> str:
    place = date_label(entry.date) if kind is TimetableType.EXAMINATION else day_label(entry.day)
    return f"{place} {time_range(entry.start, entry.end)}"


def _single_entry_conflicts(
    entry: EntryFacts, ctx: CheckContext, index: AvailabilityIndex
) -> list[ConflictItem]:
    found: list[ConflictItem] = []
    ids = (entry.entry_id,)
    if entry.end <= entry.start:  # BR-07
        found.append(
            ConflictItem(ConflictType.TIME_SLOT, f"{entry.course_code} ends before it starts.", ids)
        )
    if not ctx.start_date <= entry.date <= ctx.end_date:
        found.append(
            ConflictItem(
                ConflictType.TIME_SLOT,
                f"{entry.course_code} on {date_label(entry.date)} is outside the timetable period.",
                ids,
            )
        )
    if weekday_of(entry.date) is not entry.day:
        found.append(
            ConflictItem(
                ConflictType.TIME_SLOT,
                f"{entry.course_code}: {date_label(entry.date)} is not a {day_label(entry.day)}.",
                ids,
            )
        )
    enrolled = len(ctx.students_by_course.get(entry.course_id, ()))
    if enrolled > entry.room_capacity:  # BR-05
        found.append(
            ConflictItem(
                ConflictType.CAPACITY,
                f"{entry.room_name} has {entry.room_capacity} seats for {enrolled} students "
                f"in {entry.course_code}.",
                ids,
            )
        )
    if not index.covers(entry.teacher_id, entry.day, entry.start, entry.end):  # BR-06
        found.append(
            ConflictItem(
                ConflictType.TEACHER,
                f"{entry.teacher_name} is not available on {day_label(entry.day)} "
                f"{time_range(entry.start, entry.end)} ({entry.course_code}).",
                ids,
            )
        )
    return found


def _pair_conflicts(a: EntryFacts, b: EntryFacts, ctx: CheckContext) -> list[ConflictItem]:
    found: list[ConflictItem] = []
    ids = (a.entry_id, b.entry_id)
    when = _when(a, ctx.timetable_type)
    shared = ctx.students_by_course.get(a.course_id, frozenset()) & ctx.students_by_course.get(
        b.course_id, frozenset()
    )
    if a.course_id == b.course_id or shared:  # BR-01, BR-02
        what = (
            f"two sessions of {a.course_code}"
            if a.course_id == b.course_id
            else f"{a.course_code} and {b.course_code}"
        )
        count = f" ({len(shared)} students)" if shared else ""
        found.append(
            ConflictItem(
                ConflictType.STUDENT, f"Student overlap between {what}{count} on {when}.", ids
            )
        )
    if a.teacher_id == b.teacher_id:  # BR-03
        found.append(
            ConflictItem(
                ConflictType.TEACHER,
                f"{a.teacher_name} has {a.course_code} and {b.course_code} "
                f"at the same time ({when}).",
                ids,
            )
        )
    if a.room_id == b.room_id:  # BR-04
        found.append(
            ConflictItem(
                ConflictType.CLASSROOM,
                f"{a.room_name} hosts {a.course_code} and {b.course_code} "
                f"at the same time ({when}).",
                ids,
            )
        )
    return found


def _overlapping_pairs(
    entries: Sequence[EntryFacts], kind: TimetableType
) -> Iterable[tuple[EntryFacts, EntryFacts]]:
    """All pairs that overlap in time on the same day/date (sweep line per group)."""
    groups: dict[object, list[EntryFacts]] = {}
    for entry in entries:
        groups.setdefault(_group_key(entry, kind), []).append(entry)
    for group in groups.values():
        group.sort(key=lambda e: (e.start, e.end, e.entry_id))
        active: list[EntryFacts] = []
        for entry in group:
            active = [other for other in active if other.end > entry.start]
            for other in active:
                yield other, entry
            active.append(entry)


def check_entries(entries: Sequence[EntryFacts], ctx: CheckContext) -> list[ConflictItem]:
    """Every conflict in a set of entries (a whole timetable)."""
    index = AvailabilityIndex(ctx.availability)
    found: list[ConflictItem] = []
    for entry in entries:
        found.extend(_single_entry_conflicts(entry, index=index, ctx=ctx))
    for a, b in _overlapping_pairs(entries, ctx.timetable_type):
        found.extend(_pair_conflicts(a, b, ctx))
    return found


def check_entry(
    candidate: EntryFacts, others: Sequence[EntryFacts], ctx: CheckContext
) -> list[ConflictItem]:
    """Conflicts that one (edited) entry would cause against the rest of the timetable.

    Linear in the number of entries, so a single edit is validated in milliseconds (NFR-03).
    """
    index = AvailabilityIndex(ctx.availability)
    found = _single_entry_conflicts(candidate, ctx, index)
    key = _group_key(candidate, ctx.timetable_type)
    for other in others:
        if other.entry_id == candidate.entry_id or _group_key(other, ctx.timetable_type) != key:
            continue
        if other.start < candidate.end and candidate.start < other.end:
            found.extend(_pair_conflicts(candidate, other, ctx))
    return found


def count_by_type(conflicts: Iterable[ConflictItem]) -> dict[str, int]:
    counts = {conflict_type.value: 0 for conflict_type in ConflictType}
    for conflict in conflicts:
        counts[conflict.conflict_type.value] += 1
    return counts

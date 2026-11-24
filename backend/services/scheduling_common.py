"""Shared scheduling vocabulary: conflict types, time slots, availability and text formatting."""

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from enum import StrEnum

from backend.app.models import Weekday


class ConflictType(StrEnum):
    """The five categories shown on the Review page (frontend CONFLICT_TYPES)."""

    STUDENT = "STUDENT"
    TEACHER = "TEACHER"
    CLASSROOM = "CLASSROOM"
    TIME_SLOT = "TIME_SLOT"
    CAPACITY = "CAPACITY"


@dataclass(frozen=True)
class ConflictItem:
    conflict_type: ConflictType
    description: str
    entry_ids: tuple[int, ...] = field(default=())


# Teaching periods used by the frontend grid (08:30 – 15:00 with a break 11:30 – 12:00).
CLASS_SLOTS: tuple[tuple[time, time], ...] = (
    (time(8, 30), time(10, 0)),
    (time(10, 0), time(11, 30)),
    (time(12, 0), time(13, 30)),
    (time(13, 30), time(15, 0)),
)
TEACHING_DAYS: tuple[Weekday, ...] = (
    Weekday.MONDAY,
    Weekday.TUESDAY,
    Weekday.WEDNESDAY,
    Weekday.THURSDAY,
    Weekday.FRIDAY,
)
# Two examination sittings per day: morning and afternoon (after the break).
EXAM_SITTINGS: tuple[time, ...] = (time(8, 30), time(12, 0))
DEFAULT_EXAM_MINUTES = 180
WEEKDAY_ORDER = list(Weekday)

# teacher_id -> periods the teacher can teach. A teacher missing from the mapping has not
# entered any availability yet and is treated as available at every teaching time.
Availability = Mapping[str, Sequence[tuple[Weekday, time, time]]]


def weekday_of(day: date) -> Weekday | None:
    """Monday – Saturday; None for Sunday (never a teaching day)."""
    index = day.weekday()
    return WEEKDAY_ORDER[index] if index < len(WEEKDAY_ORDER) else None


def first_date_on_or_after(start: date, weekday: Weekday) -> date:
    return start + timedelta(days=(WEEKDAY_ORDER.index(weekday) - start.weekday()) % 7)


def add_minutes(start: time, minutes: int) -> time:
    moment = datetime.combine(date(2000, 1, 1), start) + timedelta(minutes=minutes)
    return moment.time()


def merged_periods(
    periods: Iterable[tuple[Weekday, time, time]],
) -> dict[Weekday, list[tuple[time, time]]]:
    """Joins back-to-back or overlapping periods: 08:30–10:00 + 10:00–11:30 covers 08:30–11:30."""
    by_day: dict[Weekday, list[tuple[time, time]]] = {}
    for day, start, end in sorted(periods, key=lambda p: (WEEKDAY_ORDER.index(p[0]), p[1])):
        spans = by_day.setdefault(day, [])
        if spans and start <= spans[-1][1]:
            spans[-1] = (spans[-1][0], max(spans[-1][1], end))
        else:
            spans.append((start, end))
    return by_day


class AvailabilityIndex:
    """Fast "is the teacher available from start to end on this day?" checks (BR-06)."""

    def __init__(self, availability: Availability) -> None:
        self._merged = {
            teacher: merged_periods(periods) for teacher, periods in availability.items()
        }

    def restricts(self, teacher_id: str) -> bool:
        return teacher_id in self._merged

    def covers(self, teacher_id: str, day: Weekday, start: time, end: time) -> bool:
        spans = self._merged.get(teacher_id)
        if spans is None:
            return True
        return any(s <= start and end <= e for s, e in spans.get(day, ()))


def hhmm(value: time) -> str:
    return value.strftime("%H:%M")


def time_range(start: time, end: time) -> str:
    return f"{hhmm(start)} – {hhmm(end)}"


def day_label(day: Weekday) -> str:
    return day.value.title()


def date_label(value: date) -> str:
    return value.strftime("%d %b %Y")

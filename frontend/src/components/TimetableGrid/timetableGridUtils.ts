import { WEEKDAYS, type Time24, type TimetableEntry, type Weekday } from '@/types';
import { WEEKDAY_LABELS } from '@/utils/labels';
import { formatTimeRange } from '@/utils/time';

/** One teaching period (row) of the weekly grid. */
export interface TimeSlot {
  start: Time24;
  end: Time24;
}

/** A break row shown between two teaching periods. */
export interface TimetableBreak {
  /** Index of the time slot the break follows (0-based). Use -1 to show it before the first slot. */
  afterSlotIndex: number;
  start: Time24;
  end: Time24;
  /** Text after the time range, e.g. "Break" -> "11:30 – 12:00 · Break". */
  label?: string;
}

/** Number of course colours in the design (.c1 – .c6). */
export const COURSE_COLOR_COUNT = 6;

/** Rows of the grid in display order: teaching periods with breaks in between. */
export type TimetableGridRow =
  | { kind: 'slot'; key: string; slot: TimeSlot; slotIndex: number }
  | { kind: 'break'; key: string; item: TimetableBreak };

/**
 * Lookup key for an entry: day + start time, e.g. "MONDAY|08:30".
 * Seconds are ignored, so an API value of "08:30:00" still matches the "08:30" slot.
 */
export function slotKey(day: Weekday, start: Time24): string {
  return `${day}|${normalizeTime(start)}`;
}

/** "08:30:00" -> "08:30"; other values are returned trimmed. */
function normalizeTime(time: Time24): string {
  const value = time.trim();
  return /^\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(value) ? value.slice(0, 5) : value;
}

/**
 * Builds a map from day + start time to the entry in that slot.
 * When two entries share a slot (should not happen after conflict checks) the first one wins.
 */
export function buildSlotLookup(entries: readonly TimetableEntry[]): Map<string, TimetableEntry> {
  const lookup = new Map<string, TimetableEntry>();
  for (const entry of entries) {
    const key = slotKey(entry.day, entry.start_time);
    if (!lookup.has(key)) lookup.set(key, entry);
  }
  return lookup;
}

/**
 * Gives each course a colour index 1–6 in order of first appearance on the grid
 * (earliest period first, then Monday to Friday), which reproduces the design's colours
 * (SE-361 c1, CS-363 c2, SE-365 c3 …). The result does not depend on the order of `entries`,
 * and a course keeps its colour on every day and every render. Entries without a day/time
 * fall back to course-code order.
 */
export function deriveCourseColorIndex(
  entries: readonly (Pick<TimetableEntry, 'course_code'> &
    Partial<Pick<TimetableEntry, 'day' | 'start_time'>>)[],
): Record<string, number> {
  const dayIndex = (day?: Weekday) => (day ? WEEKDAYS.indexOf(day) : WEEKDAYS.length);
  const sorted = [...entries].sort(
    (a, b) =>
      (a.start_time ?? '99:99').localeCompare(b.start_time ?? '99:99') ||
      dayIndex(a.day) - dayIndex(b.day) ||
      a.course_code.localeCompare(b.course_code, 'en'),
  );
  const result: Record<string, number> = {};
  let next = 0;
  for (const { course_code: code } of sorted) {
    if (result[code] !== undefined) continue;
    result[code] = (next % COURSE_COLOR_COUNT) + 1;
    next += 1;
  }
  return result;
}

/** Returns the colour index (1–6) for a course, wrapping out-of-range values. Defaults to 1. */
export function getCourseColor(code: string, colorIndex: Readonly<Record<string, number>>): number {
  const value = colorIndex[code];
  if (value === undefined || !Number.isFinite(value)) return 1;
  const n = Math.trunc(value);
  return ((((n - 1) % COURSE_COLOR_COUNT) + COURSE_COLOR_COUNT) % COURSE_COLOR_COUNT) + 1;
}

/** Orders teaching periods and breaks into display rows. */
export function buildGridRows(
  timeSlots: readonly TimeSlot[],
  breaks: readonly TimetableBreak[],
): TimetableGridRow[] {
  const rows: TimetableGridRow[] = [];
  const pushBreaksAfter = (index: number) => {
    breaks.forEach((item, b) => {
      if (item.afterSlotIndex === index) {
        rows.push({ kind: 'break', key: `break-${b}-${item.start}`, item });
      }
    });
  };
  pushBreaksAfter(-1);
  timeSlots.forEach((slot, slotIndex) => {
    rows.push({ kind: 'slot', key: `slot-${slotIndex}-${slot.start}`, slot, slotIndex });
    pushBreaksAfter(slotIndex);
  });
  return rows;
}

/** Visible text of a break row: "11:30 – 12:00 · Break". */
export function breakText(item: TimetableBreak): string {
  const range = formatTimeRange(item.start, item.end);
  return item.label ? `${range} · ${item.label}` : range;
}

/**
 * Accessible name for one slot, e.g.
 * "Monday 08:30 – 10:00: SE-361 Software Construction, Engr. Amir Mal, Lab 2"
 * or "Monday 10:00 – 11:30: Free".
 */
export function slotAccessibleName(
  day: Weekday,
  slot: TimeSlot,
  entry: TimetableEntry | undefined,
  options: { showTeacher?: boolean; freeText?: string } = {},
): string {
  const prefix = `${WEEKDAY_LABELS[day]} ${formatTimeRange(slot.start, slot.end)}`;
  if (!entry) return `${prefix}: ${options.freeText ?? 'Free'}`;
  const parts = [`${entry.course_code} ${entry.course_title}`];
  if (options.showTeacher && entry.teacher_name) parts.push(entry.teacher_name);
  if (entry.room_name) parts.push(entry.room_name);
  return `${prefix}: ${parts.join(', ')}`;
}

/** Monday to Friday, as in the designs. */
export const DEFAULT_DAYS: readonly Weekday[] = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
];

/** The four teaching periods from docs/chronos.html. */
export const DEFAULT_TIME_SLOTS: readonly TimeSlot[] = [
  { start: '08:30', end: '10:00' },
  { start: '10:00', end: '11:30' },
  { start: '12:00', end: '13:30' },
  { start: '13:30', end: '15:00' },
];

/** The midday break shown after the second period: "11:30 – 12:00 · Break". */
export const DEFAULT_BREAKS: readonly TimetableBreak[] = [
  { afterSlotIndex: 1, start: '11:30', end: '12:00', label: 'Break' },
];

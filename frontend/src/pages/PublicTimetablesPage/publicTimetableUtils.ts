import {
  DEFAULT_BREAKS,
  DEFAULT_DAYS,
  DEFAULT_TIME_SLOTS,
  getCourseColor,
  type TimeSlot,
  type TimetableBreak,
} from '@/components/TimetableGrid/timetableGridUtils';
import {
  TIMETABLE_TYPES,
  type IsoDateTime,
  type PublicTimetableIndex,
  type PublicTimetableParams,
  type TimetableEntry,
  type TimetableType,
  type Weekday,
} from '@/types';
import { formatDate, formatTime24 } from '@/utils/date';
import { timetableKindLabel } from '@/utils/timetables';

/* ---------------------------------------------------------------- filters */

/** Semesters offered in the filter ("Semester 1" … "Semester 8"). */
export const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

export const SEMESTER_OPTIONS = SEMESTERS.map((n) => ({
  value: String(n),
  label: `Semester ${n}`,
}));

/** URL query keys, e.g. /timetables?department=1&semester=6&type=CLASS. */
export const FILTER_PARAMS = {
  department: 'department',
  semester: 'semester',
  type: 'type',
} as const;

/** Parses a positive whole number from the URL; anything else is ignored (null). */
function parsePositiveInt(value: string | null): number | null {
  if (value === null || !/^\d{1,6}$/.test(value.trim())) return null;
  const n = Number(value.trim());
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function isTimetableType(value: string | null): value is TimetableType {
  return value !== null && (TIMETABLE_TYPES as readonly string[]).includes(value);
}

/**
 * Default selection: the first published class timetable in the index, else the first
 * department, Semester 1, Regular class. Undefined when the index lists no departments.
 */
export function defaultSelection(index: PublicTimetableIndex): PublicTimetableParams | undefined {
  const known = new Set(index.departments.map((d) => d.department_id));
  const published = index.published.find(
    (p) =>
      p.timetable_type === 'CLASS' &&
      known.has(p.department_id) &&
      (SEMESTERS as readonly number[]).includes(p.semester),
  );
  if (published) {
    return {
      department_id: published.department_id,
      semester: published.semester,
      timetable_type: 'CLASS',
    };
  }
  const first = index.departments[0];
  if (!first) return undefined;
  return { department_id: first.department_id, semester: 1, timetable_type: 'CLASS' };
}

/**
 * The selection shown on the page: valid values from the URL query, each falling back to the
 * default on its own. Unknown departments, semesters outside 1–8 and unknown types are ignored.
 */
export function resolveSelection(
  index: PublicTimetableIndex,
  search: URLSearchParams,
): PublicTimetableParams | undefined {
  const fallback = defaultSelection(index);
  if (!fallback) return undefined;

  const departmentId = parsePositiveInt(search.get(FILTER_PARAMS.department));
  const semester = parsePositiveInt(search.get(FILTER_PARAMS.semester));
  const type = search.get(FILTER_PARAMS.type);

  return {
    department_id:
      departmentId !== null && index.departments.some((d) => d.department_id === departmentId)
        ? departmentId
        : fallback.department_id,
    semester:
      semester !== null && (SEMESTERS as readonly number[]).includes(semester)
        ? semester
        : fallback.semester,
    timetable_type: isTimetableType(type) ? type : fallback.timetable_type,
  };
}

/**
 * The selection of a shared link, read from the URL alone: only when the department, a
 * semester 1–8 and a known type are all present and well-formed, otherwise undefined.
 * Lets the timetable load in parallel with the index; resolveSelection still validates the
 * department against the index once it arrives.
 */
export function parseCompleteSelection(search: URLSearchParams): PublicTimetableParams | undefined {
  const departmentId = parsePositiveInt(search.get(FILTER_PARAMS.department));
  const semester = parsePositiveInt(search.get(FILTER_PARAMS.semester));
  const type = search.get(FILTER_PARAMS.type);
  if (
    departmentId === null ||
    semester === null ||
    !(SEMESTERS as readonly number[]).includes(semester) ||
    !isTimetableType(type)
  ) {
    return undefined;
  }
  return { department_id: departmentId, semester, timetable_type: type };
}

/** Query string values for a selection. */
export function selectionToSearch(selection: PublicTimetableParams): Record<string, string> {
  return {
    [FILTER_PARAMS.department]: String(selection.department_id),
    [FILTER_PARAMS.semester]: String(selection.semester),
    [FILTER_PARAMS.type]: selection.timetable_type,
  };
}

/* ---------------------------------------------------------------- texts */

/** "Class timetable · Software Engineering · Semester 6". */
export function timetableTitle(
  type: TimetableType,
  departmentName: string | undefined,
  semester: number,
): string {
  const parts = [timetableKindLabel(type)];
  if (departmentName) parts.push(departmentName);
  parts.push(`Semester ${semester}`);
  return parts.join(' · ');
}

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Short weekday names indexed by Date.getDay() (0 = Sunday). WEEKDAYS has no Sunday. */
const SHORT_DAY_BY_INDEX = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/**
 * When a version was published, with 24-hour time: "Mon 10:42" within the last week
 * (including today), otherwise "16 Nov 2026 10:42". Empty for a missing or invalid value.
 */
export function publishedWhen(value: IsoDateTime | null | undefined, now = new Date()): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const days = Math.round((startOfDay(now) - startOfDay(d)) / DAY_MS);
  const time = formatTime24(d);
  if (days >= 0 && days < 7) return `${SHORT_DAY_BY_INDEX[d.getDay()] ?? ''} ${time}`.trim();
  return `${formatDate(d)} ${time}`;
}

/** "Version 3 · Published Mon 10:42 · Read-only". */
export function versionLine(
  version: number,
  publishedAt: IsoDateTime | null | undefined,
  now = new Date(),
): string {
  const when = publishedWhen(publishedAt, now);
  return [`Version ${version}`, when ? `Published ${when}` : 'Published', 'Read-only'].join(' · ');
}

/** "Software Engineering" -> "software-engineering". */
function slug(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** "software-engineering_semester-6_class_v3.pdf". */
export function pdfFileName(
  departmentName: string,
  semester: number,
  type: TimetableType,
  version: number,
): string {
  const parts = [slug(departmentName), `semester-${semester}`, type.toLowerCase(), `v${version}`];
  return `${parts.filter(Boolean).join('_')}.pdf`;
}

/* ---------------------------------------------------------------- courses */

export interface CourseSummary {
  code: string;
  title: string;
  /** Distinct teacher names of the course, joined with ", ". */
  teachers: string;
  /** Colour 1–6, the same as on the grid. */
  color: number;
}

/** One row per distinct course of the timetable, in grid colour order (as in the design). */
export function summarizeCourses(
  entries: readonly TimetableEntry[],
  colorIndex: Readonly<Record<string, number>>,
): CourseSummary[] {
  const byCode = new Map<string, { title: string; teachers: string[] }>();
  for (const entry of entries) {
    const item = byCode.get(entry.course_code);
    if (!item) {
      byCode.set(entry.course_code, {
        title: entry.course_title,
        teachers: entry.teacher_name ? [entry.teacher_name] : [],
      });
    } else if (entry.teacher_name && !item.teachers.includes(entry.teacher_name)) {
      item.teachers.push(entry.teacher_name);
    }
  }
  const order = (code: string) => colorIndex[code] ?? Number.MAX_SAFE_INTEGER;
  return [...byCode.entries()]
    .sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b, 'en'))
    .map(([code, item]) => ({
      code,
      title: item.title,
      teachers: item.teachers.join(', '),
      color: getCourseColor(code, colorIndex),
    }));
}

/* ---------------------------------------------------------------- grid layout */

/** Monday – Friday, plus Saturday when an entry falls on a Saturday. */
export function gridDays(entries: readonly TimetableEntry[]): readonly Weekday[] {
  return entries.some((e) => e.day === 'SATURDAY') ? [...DEFAULT_DAYS, 'SATURDAY'] : DEFAULT_DAYS;
}

const hhmm = (time: string) => time.trim().slice(0, 5);

/** Rows for an examination grid: the distinct paper times, e.g. one "08:30 – 11:30" row. */
export function examTimeSlots(entries: readonly TimetableEntry[]): TimeSlot[] {
  const seen = new Map<string, TimeSlot>();
  for (const entry of entries) {
    const slot = { start: hhmm(entry.start_time), end: hhmm(entry.end_time) };
    const key = `${slot.start}|${slot.end}`;
    if (!seen.has(key)) seen.set(key, slot);
  }
  return [...seen.values()].sort(
    (a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end),
  );
}

export interface GridLayout {
  timeSlots: readonly TimeSlot[];
  breaks: readonly TimetableBreak[];
}

/**
 * Rows for a class grid. The grid only places entries whose start time is a row start, so
 * a published class at a non-standard time (e.g. 15:00) would silently disappear. Returns
 * null when the four standard periods fit every entry; otherwise the standard periods plus
 * the extra times, with the break kept after the last period that ends before it.
 */
export function classGridLayout(entries: readonly TimetableEntry[]): GridLayout | null {
  const starts = new Set(DEFAULT_TIME_SLOTS.map((slot) => slot.start));
  const extra = new Map<string, TimeSlot>();
  for (const entry of entries) {
    const slot = { start: hhmm(entry.start_time), end: hhmm(entry.end_time) };
    if (!starts.has(slot.start) && !extra.has(slot.start)) extra.set(slot.start, slot);
  }
  if (extra.size === 0) return null;
  const timeSlots = [...DEFAULT_TIME_SLOTS, ...extra.values()].sort(
    (a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end),
  );
  const breaks = DEFAULT_BREAKS.map((item) => {
    let afterSlotIndex = -1;
    timeSlots.forEach((slot, index) => {
      if (slot.end <= item.start) afterSlotIndex = index;
    });
    return { ...item, afterSlotIndex };
  });
  return { timeSlots, breaks };
}

/**
 * Entries that belong to the shown timetable. A second safety net: entries of any other
 * timetable (for example a draft) are never rendered, even if the API sent them.
 */
export function entriesOf(timetableId: number, entries: readonly TimetableEntry[]) {
  return entries.filter((entry) => entry.timetable_id === timetableId);
}

/** True for a valid "YYYY-MM-DD" calendar date. */
export function isIsoDate(value: string | null | undefined): boolean {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y ?? 0, (m ?? 1) - 1, d ?? 1);
  return date.getFullYear() === y && date.getMonth() === (m ?? 0) - 1 && date.getDate() === d;
}

/** Examination papers by date, then start time, then course code. */
export function sortByDate(entries: readonly TimetableEntry[]): TimetableEntry[] {
  return [...entries].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      hhmm(a.start_time).localeCompare(hhmm(b.start_time)) ||
      a.course_code.localeCompare(b.course_code, 'en'),
  );
}

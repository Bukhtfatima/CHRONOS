import type { PillTone } from '@/components/Pill/Pill';
import {
  WEEKDAYS,
  type ConflictReport,
  type ConflictType,
  type Id,
  type Timetable,
  type TimetableEntry,
  type TimetableStatus,
  type TimetableType,
} from '@/types';
import { formatDate } from '@/utils/date';
import { TIMETABLE_STATUS_LABELS } from '@/utils/labels';
import { toMinutes } from '@/utils/time';
import type { DateRange } from './generateSchema';

/** Rows shown per page in the generated entries table. */
export const ENTRIES_PAGE_SIZE = 8;

/** Scheduling periods used when no earlier timetable of the type exists. */
export const FALLBACK_DATES: Record<TimetableType, DateRange> = {
  CLASS: { start_date: '2026-09-01', end_date: '2027-01-15' },
  EXAMINATION: { start_date: '2027-01-04', end_date: '2027-01-15' },
};

/** Reads ?type=CLASS|EXAMINATION. Anything else means a regular class timetable. */
export function parseTimetableType(value: string | null): TimetableType {
  return value === 'EXAMINATION' ? 'EXAMINATION' : 'CLASS';
}

/** Reads ?id=<timetable id>. Only positive whole numbers are accepted. */
export function parseTimetableId(value: string | null): Id | undefined {
  if (value === null || !/^\d+$/.test(value)) return undefined;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

/**
 * Default start and end dates: the period of the newest timetable of the same type for the
 * department and semester, otherwise the standard period for the type.
 */
export function defaultDatesFor(
  type: TimetableType,
  timetables: readonly Timetable[] | undefined,
  departmentId: Id,
  semester: number,
): DateRange {
  const latest = (timetables ?? [])
    .filter(
      (t) =>
        t.timetable_type === type &&
        t.department_id === departmentId &&
        t.semester === semester &&
        t.start_date &&
        t.end_date,
    )
    .sort((a, b) => b.version - a.version || b.timetable_id - a.timetable_id)[0];
  if (latest?.start_date && latest.end_date) {
    return { start_date: latest.start_date, end_date: latest.end_date };
  }
  return FALLBACK_DATES[type];
}

/** Entries in timetable order: day of the week, then start time, then course code. */
export function sortEntries(entries: readonly TimetableEntry[]): TimetableEntry[] {
  return [...entries].sort(
    (a, b) =>
      WEEKDAYS.indexOf(a.day) - WEEKDAYS.indexOf(b.day) ||
      toMinutes(a.start_time) - toMinutes(b.start_time) ||
      a.date.localeCompare(b.date) ||
      a.course_code.localeCompare(b.course_code),
  );
}

/** Examination papers in date order, then by start time and course code. */
export function sortEntriesByDate(entries: readonly TimetableEntry[]): TimetableEntry[] {
  return [...entries].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      toMinutes(a.start_time) - toMinutes(b.start_time) ||
      a.course_code.localeCompare(b.course_code),
  );
}

/** Conflict pills in the order of the design. */
export const CONFLICT_PILLS: ReadonlyArray<{ type: ConflictType; label: string }> = [
  { type: 'STUDENT', label: 'Student' },
  { type: 'TEACHER', label: 'Teacher' },
  { type: 'CLASSROOM', label: 'Classroom' },
  { type: 'TIME_SLOT', label: 'Time slot' },
  { type: 'CAPACITY', label: 'Capacity' },
];

/** "1 conflict" / "3 conflicts". */
export function pluralConflicts(count: number): string {
  return `${count} ${count === 1 ? 'conflict' : 'conflicts'}`;
}

/** Number of conflicts of one type, from the counts or (if missing) the list. */
export function conflictCount(report: ConflictReport | undefined, type: ConflictType): number {
  if (!report) return 0;
  return report.counts?.[type] ?? report.conflicts.filter((c) => c.conflict_type === type).length;
}

/** Ids of all entries that take part in at least one conflict. */
export function conflictingEntryIds(report: ConflictReport | undefined): ReadonlySet<Id> {
  return new Set(report?.conflicts.flatMap((c) => c.entry_ids) ?? []);
}

const STATUS_TONES: Record<TimetableStatus, PillTone> = {
  DRAFT: 'amber',
  PENDING_APPROVAL: 'amber',
  APPROVED: 'blue',
  REJECTED: 'red',
  PUBLISHED: 'green',
};

/** Pill next to the result title: "Draft v4", "Pending approval v4", … */
export function versionPill(timetable: Pick<Timetable, 'status' | 'version'>): {
  tone: PillTone;
  text: string;
} {
  return {
    tone: STATUS_TONES[timetable.status],
    text: `${TIMETABLE_STATUS_LABELS[timetable.status]} v${timetable.version}`,
  };
}

/** "Regular class timetable" / "Examination timetable". */
export function resultTitle(type: TimetableType): string {
  return type === 'CLASS' ? 'Regular class timetable' : 'Examination timetable';
}

/** 90 -> "1 hour 30 minutes", 180 -> "3 hours", 45 -> "45 minutes". */
export function durationText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? 'hour' : 'hours'}`);
  if (rest > 0 || hours === 0) parts.push(`${rest} ${rest === 1 ? 'minute' : 'minutes'}`);
  return parts.join(' ');
}

/**
 * "Exam duration 3 hours" from the papers of an examination timetable (FR-25), or
 * "Exam durations 2 hours, 3 hours" when papers differ. Undefined when there are no papers.
 */
export function examDurationText(entries: readonly TimetableEntry[]): string | undefined {
  const lengths = new Set<number>();
  for (const e of entries) {
    const minutes = toMinutes(e.end_time) - toMinutes(e.start_time);
    if (minutes > 0) lengths.add(minutes);
  }
  if (lengths.size === 0) return undefined;
  const sorted = [...lengths].sort((a, b) => a - b).map(durationText);
  return `${sorted.length === 1 ? 'Exam duration' : 'Exam durations'} ${sorted.join(', ')}`;
}

/**
 * "Software Engineering · Semester 6 · Mon – Fri weekly · 01 Sep 2026 – 15 Jan 2027".
 * Examinations show "Examination period" instead of the weekly pattern, and the length of
 * the papers when `entries` are given.
 */
export function resultSubtitle(
  timetable: Timetable,
  departmentName: string | undefined,
  entries?: readonly TimetableEntry[],
): string {
  const isExam = timetable.timetable_type === 'EXAMINATION';
  const parts = [
    departmentName,
    `Semester ${timetable.semester}`,
    isExam ? 'Examination period' : 'Mon – Fri weekly',
  ];
  if (timetable.start_date && timetable.end_date) {
    parts.push(`${formatDate(timetable.start_date)} – ${formatDate(timetable.end_date)}`);
  }
  if (isExam && entries) parts.push(examDurationText(entries));
  return parts.filter(Boolean).join(' · ');
}

/** "chronos_class_timetable_v5.xlsx". */
export function exportFileName(timetable: Timetable, format: 'xlsx' | 'pdf'): string {
  const kind = timetable.timetable_type === 'CLASS' ? 'class' : 'examination';
  return `chronos_${kind}_timetable_v${timetable.version}.${format}`;
}

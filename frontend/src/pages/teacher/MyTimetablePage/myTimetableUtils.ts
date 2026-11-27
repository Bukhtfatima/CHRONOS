import {
  WEEKDAYS,
  type CorrectionRequest,
  type IsoDateTime,
  type Timetable,
  type TimetableEntry,
} from '@/types';
import { formatDate, formatTime24, termLabel } from '@/utils/date';
import { WEEKDAY_LABELS, WEEKDAY_SHORT_LABELS } from '@/utils/labels';
import { toMinutes } from '@/utils/time';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MINUTES = 7 * 24 * 60;

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Monday = 0 … Saturday = 5, Sunday = 6. */
const mondayIndex = (d: Date) => (d.getDay() + 6) % 7;

/** Academic term of a start date: Aug – Dec "Fall 2026", Jan – May "Spring 2027", else Summer. */
export { termLabel };

/** "Software Engineering · Semester 6 · Fall 2026" (unknown parts are left out). */
/** "Semester 6", "Semesters 4 and 6", "Semesters 2, 4 and 6". */
export function semesterLabel(semesters: readonly number[]): string {
  if (semesters.length <= 1) return `Semester ${semesters[0] ?? ''}`.trim();
  const head = semesters.slice(0, -1).join(', ');
  return `Semesters ${head} and ${semesters[semesters.length - 1]}`;
}

export function pageSubtitle(
  timetable: Timetable | undefined,
  departmentName: string | undefined,
  semesters: readonly number[] = timetable ? [timetable.semester] : [],
): string | undefined {
  if (!timetable) return undefined;
  return [
    departmentName,
    semesterLabel(semesters.length > 0 ? semesters : [timetable.semester]),
    timetable.start_date ? termLabel(timetable.start_date) : undefined,
  ]
    .filter((p): p is string => Boolean(p))
    .join(' · ');
}

/**
 * When the timetable was published, for the green banner:
 * "today at 10:42", "yesterday at 10:42", "Mon 10:42" (within the last week),
 * otherwise "05 Oct 2026 at 10:42". Always 24-hour time.
 */
export function publishedWhen(publishedAt: IsoDateTime, now: Date = new Date()): string {
  const d = new Date(publishedAt);
  if (Number.isNaN(d.getTime())) return '';
  const days = Math.round((startOfDay(now) - startOfDay(d)) / DAY_MS);
  const time = formatTime24(d);
  if (days === 0) return `today at ${time}`;
  if (days === 1) return `yesterday at ${time}`;
  if (days > 1 && days < 7) {
    return `${WEEKDAY_SHORT_LABELS[WEEKDAYS[mondayIndex(d)] ?? 'MONDAY']} ${time}`;
  }
  return `${formatDate(d)} at ${time}`;
}

/**
 * The teacher's next class after `now` in the weekly pattern: later classes today first,
 * then the following days, wrapping around to next week. A class that has already started
 * counts as next week's.
 */
export function nextClass(
  entries: readonly TimetableEntry[],
  now: Date = new Date(),
): TimetableEntry | undefined {
  const nowMinutes = mondayIndex(now) * 24 * 60 + now.getHours() * 60 + now.getMinutes();
  let best: TimetableEntry | undefined;
  let bestOffset = Number.POSITIVE_INFINITY;
  for (const entry of entries) {
    const day = WEEKDAYS.indexOf(entry.day);
    const start = toMinutes(entry.start_time);
    if (day < 0 || Number.isNaN(start)) continue;
    let offset = day * 24 * 60 + start - nowMinutes;
    if (offset <= 0) offset += WEEK_MINUTES;
    if (offset < bestOffset) {
      bestOffset = offset;
      best = entry;
    }
  }
  return best;
}

/** "Mon 08:30". */
export function shortDayTime(entry: TimetableEntry): string {
  return `${WEEKDAY_SHORT_LABELS[entry.day]} ${entry.start_time}`;
}

/** "SE-361 · Lab 2". */
export function courseAndRoom(entry: TimetableEntry): string {
  return entry.room_name ? `${entry.course_code} · ${entry.room_name}` : entry.course_code;
}

/** "All in Semester 6" (or "None in Semester 6" when the teacher has no classes). */
export function classesSub(count: number, semesters: number | readonly number[]): string {
  const list = typeof semesters === 'number' ? [semesters] : semesters;
  return `${count === 0 ? 'None' : 'All'} in ${semesterLabel(list)}`;
}

const time = (value: string) => {
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
};

/** Pending requests, newest first. */
export function pendingRequests(requests: readonly CorrectionRequest[]): CorrectionRequest[] {
  return requests
    .filter((r) => r.status === 'PENDING')
    .sort((a, b) => time(b.created_at) - time(a.created_at) || b.request_id - a.request_id);
}

/** "Tuesday 10:00" from an entry label such as "SE-361 · Tuesday 10:00 – 11:30". */
function dayTimeFromLabel(label: string | undefined): string | undefined {
  const match = label ? /·\s*([A-Z][a-z]+)\s+(\d{2}:\d{2})/.exec(label) : null;
  return match ? `${match[1]} ${match[2]}` : undefined;
}

/** "Tuesday 10:00" for the entry a request is about. */
export function requestDayTime(
  request: CorrectionRequest,
  entries: readonly TimetableEntry[],
): string | undefined {
  const entry = entries.find((e) => e.entry_id === request.entry_id);
  if (entry) return `${WEEKDAY_LABELS[entry.day]} ${entry.start_time}`;
  return dayTimeFromLabel(request.entry_label);
}

/** Value and sub line of the "Open requests" stat card. */
export function openRequestsSummary(
  requests: readonly CorrectionRequest[],
  entries: readonly TimetableEntry[],
): { count: number; sub: string } {
  const pending = pendingRequests(requests);
  const [newest] = pending;
  if (!newest) return { count: 0, sub: 'No open requests' };
  const when = requestDayTime(newest, entries);
  return {
    count: pending.length,
    sub: when ? `${when} correction · Pending` : 'Correction · Pending',
  };
}

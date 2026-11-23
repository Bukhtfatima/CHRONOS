import { WEEKDAYS, type IsoDate, type IsoDateTime, type Weekday } from '@/types';
import { WEEKDAY_SHORT_LABELS } from './labels';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 24 * 60 * 60 * 1000;

const pad = (n: number) => String(n).padStart(2, '0');

/** Parses an ISO date ("2026-09-01") as a local calendar date (no timezone shift). */
export function parseIsoDate(date: IsoDate): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

/** Formats a local Date as "YYYY-MM-DD". */
export function toIsoDate(date: Date): IsoDate {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "2026-09-01" -> "01 Sep 2026" (as on the Generate page). */
export function formatDate(date: IsoDate | Date): string {
  const d = typeof date === 'string' ? parseIsoDate(date) : date;
  return `${pad(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** 24-hour "HH:MM" of a date-time. */
export function formatTime24(value: IsoDateTime | Date): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * Relative label used in activity lists and tables, always with 24-hour time:
 * "Today · 10:42", "Yesterday · 16:05", "Mon · 09:15" (this week),
 * "Last Fri · 14:20" (last week), otherwise "05 Oct 2026 · 09:00".
 */
export function formatRelativeDateTime(value: IsoDateTime, now: Date = new Date()): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const days = Math.round((startOfDay(now) - startOfDay(d)) / DAY_MS);
  const time = formatTime24(d);
  const weekday = WEEKDAYS[(d.getDay() + 6) % 7] ?? 'MONDAY';
  const short = WEEKDAY_SHORT_LABELS[weekday];
  if (days === 0) return `Today · ${time}`;
  if (days === 1) return `Yesterday · ${time}`;
  if (days > 1 && days < 7) return `${short} · ${time}`;
  if (days >= 7 && days < 14) return `Last ${short} · ${time}`;
  return `${formatDate(d)} · ${time}`;
}

/** Relative label without the time, e.g. "Today", "Yesterday", "Mon", "2 weeks ago". */
export function formatRelativeDay(value: IsoDateTime, now: Date = new Date()): string {
  const d = new Date(value);
  const days = Math.round((startOfDay(now) - startOfDay(d)) / DAY_MS);
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return WEEKDAY_SHORT_LABELS[WEEKDAYS[(d.getDay() + 6) % 7] ?? 'MONDAY'];
  if (days < 14) return 'last week';
  return `${Math.floor(days / 7)} weeks ago`;
}

/** Day of the week of an ISO date. */
export function weekdayOf(date: IsoDate): Weekday {
  return WEEKDAYS[(parseIsoDate(date).getDay() + 6) % 7] ?? 'MONDAY';
}

/**
 * Moves a date to another weekday within the same Monday-based week.
 * Used when an entry is moved from Tuesday to Thursday in the Edit entry form.
 */
export function moveToWeekday(date: IsoDate, to: Weekday): IsoDate {
  const d = parseIsoDate(date);
  const from = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() + (WEEKDAYS.indexOf(to) - from));
  return toIsoDate(d);
}

/** True when `end` is strictly after `start` (ISO dates compare as strings). */
export function isDateAfter(end: IsoDate, start: IsoDate): boolean {
  return end > start;
}

/** Academic term of a start date: Aug–Dec "Fall YYYY", Jan–May "Spring YYYY", else "Summer YYYY". */
export function termLabel(startDate: IsoDate): string {
  const d = parseIsoDate(startDate);
  const month = d.getMonth() + 1;
  const season = month >= 8 ? 'Fall' : month <= 5 ? 'Spring' : 'Summer';
  return `${season} ${d.getFullYear()}`;
}

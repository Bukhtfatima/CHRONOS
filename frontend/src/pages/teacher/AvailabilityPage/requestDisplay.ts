import type { CorrectionRequest, TimetableEntry } from '@/types';
import { formatTime24 } from '@/utils/date';
import { CORRECTION_CHANGE_TYPE_LABELS, WEEKDAY_LABELS } from '@/utils/labels';

/** Day names indexed by Date#getDay() (Sunday first). */
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

/** Course, day and start time of the entry a request is about. */
export interface RequestEntryParts {
  code: string;
  day: string;
  start: string;
}

const ENTRY_LABEL_PATTERN = /^\s*(.+?)\s*·\s*([A-Za-z]+)\s+(\d{2}:\d{2})/;

/** Reads "SE-361 · Tuesday 10:00 – 11:30" into its parts. */
export function parseEntryLabel(label: string | undefined): RequestEntryParts | null {
  if (!label) return null;
  const match = ENTRY_LABEL_PATTERN.exec(label);
  if (!match?.[1] || !match[2] || !match[3]) return null;
  return { code: match[1], day: match[2], start: match[3] };
}

function entryParts(
  request: CorrectionRequest,
  entry: TimetableEntry | undefined,
): RequestEntryParts | null {
  const fromLabel = parseEntryLabel(request.entry_label);
  if (fromLabel) return fromLabel;
  if (!entry) return null;
  return { code: entry.course_code, day: WEEKDAY_LABELS[entry.day], start: entry.start_time };
}

/**
 * Short title of a request, as in the design:
 * "Move SE-361 from Tuesday 10:00", "Change the room for SE-361 on Wednesday",
 * "Change SE-361 on Friday 13:30". Falls back to a neutral title (the description is
 * already shown under the title, so it is not repeated).
 */
export const FALLBACK_REQUEST_TITLE = 'Correction request';

export function requestTitle(request: CorrectionRequest, entry?: TimetableEntry): string {
  const parts = entryParts(request, entry);
  if (!parts) return FALLBACK_REQUEST_TITLE;
  const { code, day, start } = parts;
  switch (request.change_type) {
    case 'DAY_OR_TIME':
      return `Move ${code} from ${day} ${start}`;
    case 'ROOM':
      return `Change the room for ${code} on ${day}`;
    default:
      return `Change ${code} on ${day} ${start}`;
  }
}

/** Local midnight of the Monday that starts the week of `date`. */
function startOfWeek(date: Date): number {
  const offset = (date.getDay() + 6) % 7;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - offset).getTime();
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * When a request was sent, by calendar week (weeks start on Monday):
 * "today 09:00", "Fri 15:10" (this week), "last Mon 09:40" (last week), "2 weeks ago".
 */
export function formatSentWhen(value: string, now: Date = new Date()): string {
  const sent = new Date(value);
  if (Number.isNaN(sent.getTime())) return '';
  const time = formatTime24(sent);
  const weeks = Math.round((startOfWeek(now) - startOfWeek(sent)) / WEEK_MS);
  const day = SHORT_DAYS[sent.getDay()] ?? '';
  if (weeks <= 0) return isSameDay(sent, now) ? `today ${time}` : `${day} ${time}`;
  if (weeks === 1) return `last ${day} ${time}`;
  return `${weeks} weeks ago`;
}

/** "Day or time · Sent Fri 15:10". */
export function requestMeta(request: CorrectionRequest, now: Date = new Date()): string {
  const sent = formatSentWhen(request.created_at, now);
  const parts = [
    request.change_type ? CORRECTION_CHANGE_TYPE_LABELS[request.change_type] : null,
    sent ? `Sent ${sent}` : null,
  ];
  return parts.filter(Boolean).join(' · ');
}

/** The Department Head's answer, shown once a request was accepted or rejected. */
export function requestRemark(request: CorrectionRequest): string | null {
  if (request.status === 'PENDING') return null;
  const response = request.response?.trim();
  return response ? response : null;
}

function timeOf(value: string): number {
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

/** Newest request first; ties keep the higher (newer) id first. */
export function sortRequestsNewestFirst(
  requests: readonly CorrectionRequest[],
): CorrectionRequest[] {
  return [...requests].sort(
    (a, b) => timeOf(b.created_at) - timeOf(a.created_at) || b.request_id - a.request_id,
  );
}

import { z } from 'zod';
import type { Step } from '@/components/StepIndicator/StepIndicator';
import {
  DEFAULT_DAYS,
  DEFAULT_TIME_SLOTS,
  type TimeSlot,
} from '@/components/TimetableGrid/timetableGridUtils';
import {
  CONFLICT_TYPES,
  MIN_REJECTION_REASON_LENGTH,
  WEEKDAYS,
  type ChangeHistory,
  type ChangeValues,
  type Classroom,
  type Conflict,
  type ConflictType,
  type IsoDate,
  type Teacher,
  type Time24,
  type TimetableEntry,
  type TimetableStatus,
  type UpdateTimetableEntryRequest,
  type Weekday,
} from '@/types';
import {
  formatDate,
  formatRelativeDateTime,
  moveToWeekday,
  parseIsoDate,
  weekdayOf,
} from '@/utils/date';
import { WEEKDAY_LABELS } from '@/utils/labels';
import { formatTimeRange, toMinutes } from '@/utils/time';
import { isValidIsoDate } from '../GenerateTimetablePage/generateSchema';

/* ---------------------------------------------------------------- query params */

/** Rooms, teachers and departments for the selects and the header (one page of 100). */
export const LOOKUP_LIST_PARAMS = { page: 1, page_size: 100 } as const;
/** Only requests still waiting for an answer are shown (FR-63). */
export const PENDING_REQUEST_PARAMS = { status: 'PENDING' } as const;
export const CHANGE_HISTORY_PAGE_SIZE = 10;

/* ---------------------------------------------------------------- status rules */

/** Only drafts and timetables waiting for a decision can be edited (FR-42). */
export function isEditableStatus(status: TimetableStatus): boolean {
  return status === 'DRAFT' || status === 'PENDING_APPROVAL';
}

/** Why the Edit entry form is read-only for a status, or null when it can be edited. */
export function readOnlyReason(status: TimetableStatus): string | null {
  if (isEditableStatus(status)) return null;
  if (status === 'REJECTED') return 'Rejected timetables cannot be edited. Generate a new draft.';
  return 'Published and approved timetables cannot be edited.';
}

/** "0 hard conflicts", "1 hard conflict", "2 hard conflicts". */
export function hardConflictText(count: number): string {
  return `${count} hard ${count === 1 ? 'conflict' : 'conflicts'}`;
}

/** The three approval steps shown at the top of the page. */
export function buildApprovalSteps(
  status: TimetableStatus,
  version: number,
  conflictCount: number | undefined,
): Step[] {
  const generated =
    conflictCount === undefined
      ? `Draft v${version}`
      : `Draft v${version} · ${hardConflictText(conflictCount)}`;

  let decision: Step;
  if (status === 'APPROVED' || status === 'PUBLISHED') {
    decision = { title: 'Decision', description: 'Approved', state: 'done' };
  } else if (status === 'REJECTED') {
    decision = { title: 'Decision', description: 'Rejected', state: 'done' };
  } else {
    decision = { title: 'Decision', description: 'Waiting for Department Head', state: 'current' };
  }

  let published: Step;
  if (status === 'PUBLISHED') {
    published = {
      title: 'Published',
      description: 'Published to teachers and students',
      state: 'done',
    };
  } else if (status === 'APPROVED') {
    published = { title: 'Published', description: 'Ready to publish', state: 'current' };
  } else {
    published = { title: 'Published', description: 'After approval only', state: 'upcoming' };
  }

  return [{ title: 'Generated', description: generated, state: 'done' }, decision, published];
}

/** "Published today · 10:42" / "Published Mon · 09:15". */
export function publishedAgoText(publishedAt: string | null | undefined): string {
  if (!publishedAt) return 'Published';
  const relative = formatRelativeDateTime(publishedAt);
  if (!relative) return 'Published';
  return `Published ${relative.replace(/^(Today|Yesterday|Last)/, (word) => word.toLowerCase())}`;
}

/* ---------------------------------------------------------------- decision form */

export const REJECTION_REASON_MESSAGE = `Enter a reason of at least ${MIN_REJECTION_REASON_LENGTH} characters.`;

/** BR-13: a rejection needs a reason of at least 10 characters (the server checks again). */
export const rejectionSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(MIN_REJECTION_REASON_LENGTH, REJECTION_REASON_MESSAGE)
    .max(1000, 'Keep the reason under 1000 characters.'),
});
export type RejectionFormValues = z.input<typeof rejectionSchema>;

/* ---------------------------------------------------------------- correction requests */

export const REMARK_REQUIRED_MESSAGE = 'Add a remark before deciding.';

/** FR-64: the Department Head answers every request with a remark. */
export const remarkSchema = z.object({
  remark: z
    .string()
    .trim()
    .min(1, REMARK_REQUIRED_MESSAGE)
    .max(500, 'Keep the remark under 500 characters.'),
});
export type RemarkFormValues = z.input<typeof remarkSchema>;

/* ---------------------------------------------------------------- edit entry form */

const SLOT_SEPARATOR = '-';

/** "08:30-10:00" value of a time slot option. */
export function slotValue(start: string, end: string): string {
  return `${start}${SLOT_SEPARATOR}${end}`;
}

/** Parses a slot option value back into start and end times. */
export function parseSlotValue(value: string): TimeSlot | null {
  const [start, end] = value.split(SLOT_SEPARATOR);
  if (!start || !end) return null;
  return { start, end };
}

/** The examination period an exam paper may be moved within (FR-42). */
export interface EditEntryPeriod {
  start?: IsoDate;
  end?: IsoDate;
}

/** True for a date the timetable can use: a real date that is not a Sunday. */
function isSchedulableDate(value: string): boolean {
  return isValidIsoDate(value) && parseIsoDate(value).getDay() !== 0;
}

/** "Choose a date between 04 Jan 2027 and 15 Jan 2027." (only the known bounds). */
export function periodMessage(period: EditEntryPeriod): string {
  if (period.start && period.end) {
    return `Choose a date between ${formatDate(period.start)} and ${formatDate(period.end)}.`;
  }
  if (period.start) return `Choose a date on or after ${formatDate(period.start)}.`;
  if (period.end) return `Choose a date on or before ${formatDate(period.end)}.`;
  return 'Choose a date.';
}

/**
 * Edit entry form rules. Class timetables move an entry by weekday (`day`). Examination
 * timetables pass the exam period and move a paper to any date in it (`date`).
 * The server validates the change again (FR-43).
 */
export function createEditEntrySchema(period?: EditEntryPeriod) {
  const date = period
    ? z
        .string()
        .trim()
        .min(1, 'Choose a date.')
        .refine(isValidIsoDate, { message: 'Enter a valid date.', abort: true })
        .refine((value) => parseIsoDate(value).getDay() !== 0, {
          message: 'Exams cannot be scheduled on a Sunday.',
          abort: true,
        })
        .refine(
          (value) =>
            (!period.start || value >= period.start) && (!period.end || value <= period.end),
          { message: periodMessage(period) },
        )
    : z.string();
  return z.object({
    day: z.enum(WEEKDAYS, { message: 'Choose a day.' }),
    date,
    slot: z
      .string()
      .min(1, 'Choose a time.')
      .refine((value) => parseSlotValue(value) !== null, 'Choose a time.'),
    room_id: z.string().min(1, 'Choose a room.'),
    teacher_id: z.string().min(1, 'Choose a teacher.'),
  });
}

/** Rules of the class timetable form (entries move by weekday). */
export const editEntrySchema = createEditEntrySchema();
export type EditEntryFormValues = z.infer<typeof editEntrySchema>;

/** Form values for an entry as it is saved now. */
export function entryToFormValues(entry: TimetableEntry): EditEntryFormValues {
  return {
    day: entry.day,
    date: entry.date,
    slot: slotValue(entry.start_time, entry.end_time),
    room_id: entry.room_id,
    teacher_id: entry.teacher_id,
  };
}

export interface SelectOptionLike {
  value: string;
  label: string;
}

/** Monday – Friday options; the entry's own day is added if it is outside that range. */
export function dayOptions(current: Weekday): SelectOptionLike[] {
  const days = DEFAULT_DAYS.includes(current) ? DEFAULT_DAYS : [...DEFAULT_DAYS, current];
  return days.map((day) => ({ value: day, label: WEEKDAY_LABELS[day] }));
}

const MINUTES_PER_DAY = 24 * 60;

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Minutes after midnight -> "HH:MM". */
function toTime24(minutes: number): Time24 {
  return `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;
}

function sortSlots(slots: TimeSlot[]): TimeSlot[] {
  return slots.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
}

/**
 * Exam slots for a paper: every start time of the standard periods or of the papers in this
 * timetable, each keeping this paper's own duration (e.g. 13:30 – 16:30 for a 3-hour paper).
 */
function examSlots(entry: TimetableEntry, entries: readonly TimetableEntry[]): TimeSlot[] {
  const duration = toMinutes(entry.end_time) - toMinutes(entry.start_time);
  if (!(duration > 0)) return [{ start: entry.start_time, end: entry.end_time }];
  const starts = new Set<number>([
    ...DEFAULT_TIME_SLOTS.map((s) => toMinutes(s.start)),
    ...entries.map((e) => toMinutes(e.start_time)),
    toMinutes(entry.start_time),
  ]);
  const slots: TimeSlot[] = [];
  for (const start of starts) {
    if (Number.isNaN(start) || start + duration >= MINUTES_PER_DAY) continue;
    slots.push({ start: toTime24(start), end: toTime24(start + duration) });
  }
  return sortSlots(slots);
}

/**
 * Time options of the Edit entry form. Classes get the standard periods, plus the entry's own
 * time when it is non-standard. When `examEntries` is given (examination timetable), the
 * options are the exam start times of the timetable with this paper's duration.
 */
export function timeOptions(
  entry: TimetableEntry,
  examEntries?: readonly TimetableEntry[],
): SelectOptionLike[] {
  let slots: TimeSlot[];
  if (examEntries) {
    slots = examSlots(entry, examEntries);
  } else {
    slots = [...DEFAULT_TIME_SLOTS];
    if (!slots.some((s) => s.start === entry.start_time && s.end === entry.end_time)) {
      slots.push({ start: entry.start_time, end: entry.end_time });
      sortSlots(slots);
    }
  }
  return slots.map((s) => ({
    value: slotValue(s.start, s.end),
    label: formatTimeRange(s.start, s.end),
  }));
}

/** "Room 204 (60 seats)". The entry's current room is kept even if the list misses it. */
export function roomOptions(
  rooms: readonly Classroom[],
  entry: TimetableEntry,
): SelectOptionLike[] {
  const options = rooms.map((room) => ({
    value: room.room_id,
    label: `${room.room_name} (${room.capacity} seats)`,
  }));
  if (!rooms.some((room) => room.room_id === entry.room_id)) {
    options.unshift({ value: entry.room_id, label: entry.room_name });
  }
  return options;
}

/** Teacher names. The entry's current teacher is kept even if the list misses them. */
export function teacherOptions(
  teachers: readonly Teacher[],
  entry: TimetableEntry,
): SelectOptionLike[] {
  const options = teachers.map((t) => ({ value: t.teacher_id, label: t.name }));
  if (!teachers.some((t) => t.teacher_id === entry.teacher_id)) {
    options.unshift({ value: entry.teacher_id, label: entry.teacher_name });
  }
  return options;
}

/**
 * The entry as it would look after saving the form, used for the live conflict check (BR-10).
 * Returns null while the form holds an incomplete value.
 */
export function buildCandidate(
  entry: TimetableEntry,
  values: Partial<EditEntryFormValues>,
  rooms: readonly Classroom[],
  teachers: readonly Teacher[],
  /** Examination timetables move a paper to `values.date` instead of to a weekday. */
  byDate = false,
): TimetableEntry | null {
  const slot = values.slot ? parseSlotValue(values.slot) : null;
  if (!slot || !values.room_id || !values.teacher_id) return null;
  let date: IsoDate;
  if (byDate) {
    const picked = values.date?.trim();
    if (!picked || !isSchedulableDate(picked)) return null;
    date = picked;
  } else {
    if (!values.day) return null;
    date = values.day === entry.day ? entry.date : moveToWeekday(entry.date, values.day);
  }
  const room = rooms.find((r) => r.room_id === values.room_id);
  const teacher = teachers.find((t) => t.teacher_id === values.teacher_id);
  return {
    ...entry,
    date,
    day: weekdayOf(date),
    start_time: slot.start,
    end_time: slot.end,
    room_id: values.room_id,
    room_name: room?.room_name ?? (values.room_id === entry.room_id ? entry.room_name : ''),
    teacher_id: values.teacher_id,
    teacher_name:
      teacher?.name ?? (values.teacher_id === entry.teacher_id ? entry.teacher_name : ''),
  };
}

/** Only the fields that differ from the saved entry (BR-11: one entry, minimal change). */
export function changedFields(
  entry: TimetableEntry,
  candidate: TimetableEntry,
): UpdateTimetableEntryRequest {
  const body: UpdateTimetableEntryRequest = {};
  if (candidate.room_id !== entry.room_id) body.room_id = candidate.room_id;
  if (candidate.teacher_id !== entry.teacher_id) body.teacher_id = candidate.teacher_id;
  if (candidate.date !== entry.date) body.date = candidate.date;
  if (candidate.start_time !== entry.start_time) body.start_time = candidate.start_time;
  if (candidate.end_time !== entry.end_time) body.end_time = candidate.end_time;
  return body;
}

/* ---------------------------------------------------------------- entries and conflicts */

/** Conflicts of a report grouped by type in one pass (every type has a list, maybe empty). */
export function groupConflictsByType(
  conflicts: readonly Conflict[],
): Record<ConflictType, Conflict[]> {
  const groups = {} as Record<ConflictType, Conflict[]>;
  for (const type of CONFLICT_TYPES) groups[type] = [];
  for (const conflict of conflicts) groups[conflict.conflict_type]?.push(conflict);
  return groups;
}

/* ---------------------------------------------------------------- change history */

const FIELD_LABELS: Record<string, string> = {
  room: 'Room',
  room_id: 'Room',
  room_name: 'Room',
  time: 'Time',
  start_time: 'Time',
  end_time: 'Time',
  date: 'Date',
  day: 'Day',
  teacher: 'Teacher',
  teacher_id: 'Teacher',
  teacher_name: 'Teacher',
  status: 'Status',
};

/** "room_name" -> "Room"; unknown keys become "Some field". */
export function fieldLabel(key: string): string {
  const known = FIELD_LABELS[key];
  if (known) return known;
  const words = key.replace(/_/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : key;
}

/** Field labels of one change in first-seen order, without duplicates. */
function labelsOf(change: Pick<ChangeHistory, 'old_values' | 'new_values'>): string[] {
  const keys = [...Object.keys(change.new_values), ...Object.keys(change.old_values)];
  return [...new Set(keys.map(fieldLabel))];
}

/** "Room" or "Room, Time". */
export function changeFieldText(change: Pick<ChangeHistory, 'old_values' | 'new_values'>): string {
  return labelsOf(change).join(', ');
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function valueText(value: ChangeValues[string] | undefined): string {
  if (value === null || value === undefined || value === '') return 'None';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  const text = String(value);
  return ISO_DATE.test(text) ? formatDate(text) : text;
}

/** The value of one labelled field; start and end times are joined into a range. */
function labelValue(values: ChangeValues, label: string): string {
  if (label === 'Time' && !('time' in values)) {
    const start = values.start_time;
    const end = values.end_time;
    if (start != null && end != null) return formatTimeRange(String(start), String(end));
    return valueText(start ?? end);
  }
  const key = Object.keys(values).find((k) => fieldLabel(k) === label);
  return valueText(key === undefined ? undefined : values[key]);
}

/** "Room 112 → Room 204"; several fields are joined with "; ". */
export function changeValuesText(change: Pick<ChangeHistory, 'old_values' | 'new_values'>): string {
  return labelsOf(change)
    .map(
      (label) =>
        `${labelValue(change.old_values, label)} → ${labelValue(change.new_values, label)}`,
    )
    .join('; ');
}

/** Parses the ?id= query value. Returns undefined when absent and null when invalid. */
export function parseTimetableId(value: string | null): number | null | undefined {
  if (value === null || value.trim() === '') return undefined;
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** The element a location hash such as "#change-history" points to, if it exists. */
export function elementForHash(hash: string): HTMLElement | null {
  if (!hash.startsWith('#') || hash.length < 2) return null;
  try {
    return document.getElementById(decodeURIComponent(hash.slice(1)));
  } catch {
    return null;
  }
}

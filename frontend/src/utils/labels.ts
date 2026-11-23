import type {
  ConflictType,
  CorrectionChangeType,
  CorrectionStatus,
  ImportStatus,
  Role,
  TimetableStatus,
  TimetableType,
  Weekday,
} from '@/types';

/** Human-readable labels used in the UI. Keep wording identical to the designs. */
export const ROLE_LABELS: Record<Role, string> = {
  ADMINISTRATOR: 'Administrator',
  DEPARTMENT_HEAD: 'Department Head',
  TEACHER: 'Teacher',
};

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  MONDAY: 'Monday',
  TUESDAY: 'Tuesday',
  WEDNESDAY: 'Wednesday',
  THURSDAY: 'Thursday',
  FRIDAY: 'Friday',
  SATURDAY: 'Saturday',
};

export const WEEKDAY_SHORT_LABELS: Record<Weekday, string> = {
  MONDAY: 'Mon',
  TUESDAY: 'Tue',
  WEDNESDAY: 'Wed',
  THURSDAY: 'Thu',
  FRIDAY: 'Fri',
  SATURDAY: 'Sat',
};

export const TIMETABLE_TYPE_LABELS: Record<TimetableType, string> = {
  CLASS: 'Regular class',
  EXAMINATION: 'Examination',
};

export const TIMETABLE_STATUS_LABELS: Record<TimetableStatus, string> = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'Pending approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  PUBLISHED: 'Published',
};

export const CORRECTION_STATUS_LABELS: Record<CorrectionStatus, string> = {
  PENDING: 'Pending',
  ACCEPTED: 'Accepted',
  REJECTED: 'Rejected',
};

export const IMPORT_STATUS_LABELS: Record<ImportStatus, string> = {
  COMPLETED: 'Completed',
  NEEDS_FIXES: 'Needs fixes',
  REJECTED: 'Rejected',
};

export const CONFLICT_TYPE_LABELS: Record<ConflictType, string> = {
  STUDENT: 'Student',
  TEACHER: 'Teacher',
  CLASSROOM: 'Classroom',
  TIME_SLOT: 'Time-slot',
  CAPACITY: 'Capacity',
};

/** "Dr. Farhan Shaikh" -> "FS", "Admin Office" -> "AO". Honorifics are skipped. */
export function initials(name: string): string {
  const honorifics = new Set(['dr', 'mr', 'mrs', 'ms', 'miss', 'engr', 'prof']);
  const words = name
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter((w) => w.length > 0 && !honorifics.has(w.toLowerCase()));
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words.slice(0, 1);
  return letters
    .map((w) => (w ?? '').charAt(0).toUpperCase())
    .join('')
    .slice(0, 2);
}

export const CORRECTION_CHANGE_TYPE_LABELS: Record<CorrectionChangeType, string> = {
  DAY_OR_TIME: 'Day or time',
  ROOM: 'Room',
  OTHER: 'Something else',
};

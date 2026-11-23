import type { ChangeHistory, ChangeValues, Timetable, TimetableStatus } from '@/types';
import { formatDate } from '@/utils/date';
import { formatTimeRange } from '@/utils/time';
import { timetableName } from '@/utils/timetables';

/**
 * One "Recent activity" row as plain text parts. The page renders `actor` in <b> and
 * `action` after it, so nothing is ever rendered as HTML.
 */
export interface ActivitySentence {
  actor: string;
  action: string;
}

const SINGLE_EDIT = '(single entry edit)';
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIMETABLE_SUBJECT = /^(?:(class|examination) )?timetable v(\d+)$/i;

/**
 * Statuses a timetable can have now if a change history row set it to `status` earlier.
 * Used to tell "Timetable v3" (class) from "Timetable v3" (examination).
 */
const STATUS_REACHABLE: Record<string, readonly TimetableStatus[]> = {
  'pending approval': ['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'PUBLISHED'],
  approved: ['APPROVED', 'PUBLISHED'],
  rejected: ['REJECTED'],
  published: ['PUBLISHED'],
};

const text = (value: ChangeValues[string] | undefined): string => {
  if (value === null || value === undefined || value === '') return 'none';
  const s = String(value);
  return ISO_DATE.test(s) ? formatDate(s) : s;
};

const statusText = (values: ChangeValues): string =>
  String(values.status ?? '')
    .trim()
    .toLowerCase();

/**
 * Finds the timetable a timetable event ("Timetable v3") is about, using the timetable list.
 * Returns undefined when no single timetable matches.
 */
function resolveTimetable(
  description: string,
  newStatus: string,
  timetables: readonly Timetable[],
): Timetable | undefined {
  const match = TIMETABLE_SUBJECT.exec(description);
  if (!match) return undefined;
  const kind = match[1]?.toUpperCase();
  const version = Number(match[2]);
  let candidates = timetables.filter(
    (t) => t.version === version && (kind === undefined || t.timetable_type === kind),
  );
  if (candidates.length > 1) {
    const reachable = STATUS_REACHABLE[newStatus];
    if (reachable) candidates = candidates.filter((t) => reachable.includes(t.status));
  }
  return candidates.length === 1 ? candidates[0] : undefined;
}

/**
 * Turns the change history description of a timetable event ("Timetable v3") into a full name
 * ("Class timetable v3 for Semester 6") using the timetable list. Unclear cases keep the
 * description as it is.
 */
export function resolveTimetableSubject(
  description: string | undefined,
  newStatus: string,
  timetables: readonly Timetable[],
): string {
  const raw = (description ?? '').trim();
  if (!raw) return 'a timetable';
  const timetable = resolveTimetable(raw, newStatus, timetables);
  return timetable ? `${timetableName(timetable)} for Semester ${timetable.semester}` : raw;
}

/** Rejection reason stored with a "Rejected" status change, if the API sends one. */
function rejectionReason(values: ChangeValues): string | undefined {
  const reason = values.reason ?? values.rejection_reason;
  return typeof reason === 'string' && reason.trim() ? reason.trim() : undefined;
}

function describeStatusChange(change: ChangeHistory, timetables: readonly Timetable[]): string {
  const from = statusText(change.old_values);
  const to = statusText(change.new_values);
  const subject = resolveTimetableSubject(change.description, to, timetables);
  if (to === 'published') return `published ${subject}.`;
  if (to === 'approved') return `approved ${subject}.`;
  if (to === 'rejected') {
    const reason = rejectionReason(change.new_values);
    if (!reason) return `rejected ${subject}.`;
    // Design: 'rejected Examination timetable v1: "Two papers overlap for batch 2023".'
    const raw = (change.description ?? '').trim();
    const timetable = resolveTimetable(raw, to, timetables);
    return `rejected ${timetable ? timetableName(timetable) : subject}: "${reason}".`;
  }
  if (to === 'pending approval') return `sent ${subject} to review.`;
  if (to === 'draft generated' || (to === 'draft' && (from === 'none' || from === ''))) {
    return `generated ${subject}.`;
  }
  return `changed ${subject} from ${text(change.old_values.status)} to ${text(change.new_values.status)}.`;
}

interface FieldChange {
  field: 'room' | 'time' | 'date' | 'teacher' | 'other';
  label: string;
  from: string;
  to: string;
}

/** Collects the changed fields of an entry edit, merging start/end time into one time range. */
function fieldChanges(oldValues: ChangeValues, newValues: ChangeValues): FieldChange[] {
  const keys = Array.from(new Set([...Object.keys(oldValues), ...Object.keys(newValues)]));
  const has = (key: string) => keys.includes(key);
  const changes: FieldChange[] = [];

  for (const key of keys) {
    if (key === 'room' || key === 'room_name') {
      changes.push({
        field: 'room',
        label: 'room',
        from: text(oldValues[key]),
        to: text(newValues[key]),
      });
    } else if (key === 'teacher' || key === 'teacher_name') {
      changes.push({
        field: 'teacher',
        label: 'teacher',
        from: text(oldValues[key]),
        to: text(newValues[key]),
      });
    } else if (key === 'time') {
      changes.push({
        field: 'time',
        label: 'time',
        from: text(oldValues[key]),
        to: text(newValues[key]),
      });
    } else if (key === 'date') {
      changes.push({
        field: 'date',
        label: 'date',
        from: text(oldValues[key]),
        to: text(newValues[key]),
      });
    } else if (key === 'start_time' && has('end_time')) {
      changes.push({
        field: 'time',
        label: 'time',
        from: formatTimeRange(text(oldValues.start_time), text(oldValues.end_time)),
        to: formatTimeRange(text(newValues.start_time), text(newValues.end_time)),
      });
    } else if (key === 'end_time' && has('start_time')) {
      // Already merged into the time range above.
    } else {
      changes.push({
        field: 'other',
        label: key.replace(/_/g, ' '),
        from: text(oldValues[key]),
        to: text(newValues[key]),
      });
    }
  }
  return changes;
}

function describeEntryEdit(change: ChangeHistory): string {
  const subject = change.description?.trim() || 'an entry';
  const changes = fieldChanges(change.old_values, change.new_values);
  const [only] = changes;
  if (!only) return `edited ${subject} ${SINGLE_EDIT}.`;
  if (changes.length > 1) {
    const parts = changes.map((c) => `${c.label} from ${c.from} to ${c.to}`).join(', ');
    return `edited ${subject}: ${parts} ${SINGLE_EDIT}.`;
  }
  const fromTo = `from ${only.from} to ${only.to} ${SINGLE_EDIT}.`;
  switch (only.field) {
    case 'room':
    case 'date':
      return `moved ${subject} ${fromTo}`;
    case 'time':
      return `changed the time of ${subject} ${fromTo}`;
    case 'teacher':
      return `reassigned ${subject} ${fromTo}`;
    default:
      return `changed the ${only.label} of ${subject} ${fromTo}`;
  }
}

/** Readable sentence for one change history row, e.g. "Dr. Farhan Shaikh" + "published …". */
export function describeChange(
  change: ChangeHistory,
  timetables: readonly Timetable[] = [],
): ActivitySentence {
  const actor = change.changed_by_name?.trim() || 'Someone';
  const isStatusChange = change.entry_id === null && 'status' in change.new_values;
  const action = isStatusChange
    ? describeStatusChange(change, timetables)
    : describeEntryEdit(change);
  return { actor, action };
}

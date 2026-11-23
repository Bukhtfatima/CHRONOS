import type { IconName } from '@/components/Icon/Icon';
import type { ConflictReport, CorrectionRequest, ExportFormat, Timetable } from '@/types';
import { reviewPath } from '@/routes/paths';
import { formatRelativeDay, termLabel } from '@/utils/date';
import { conflictTotal, timetableName } from '@/utils/timetables';

/** A DRAFT or PENDING_APPROVAL timetable with its conflict report (undefined while loading). */
export interface OpenTimetable {
  timetable: Timetable;
  report: ConflictReport | undefined;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Newest first: by creation time, then version, then id. */
export function byNewest(a: Timetable, b: Timetable): number {
  return (
    (b.created_at ?? '').localeCompare(a.created_at ?? '') ||
    b.version - a.version ||
    b.timetable_id - a.timetable_id
  );
}

/** Timetables still being worked on, whose conflicts count as unresolved. */
export function isOpenTimetable(t: Timetable): boolean {
  return t.status === 'DRAFT' || t.status === 'PENDING_APPROVAL';
}

/** "Class" / "Examination". */
export function kindWord(t: Pick<Timetable, 'timetable_type'>): string {
  return t.timetable_type === 'CLASS' ? 'Class' : 'Examination';
}

/** Academic term of a start date: Aug – Dec "Fall 2026", Jan – May "Spring 2027", else Summer. */
export { termLabel };

/** "Software Engineering · Semester 6 · Fall 2026" (parts that are unknown are left out). */
export function headerSubtitle(
  timetable: Timetable | undefined,
  departmentName: string | undefined,
): string | undefined {
  if (!timetable) return departmentName;
  const parts = [
    departmentName,
    `Semester ${timetable.semester}`,
    timetable.start_date ? termLabel(timetable.start_date) : undefined,
  ].filter((p): p is string => Boolean(p));
  return parts.join(' · ');
}

/** Sub line of the "Published" stat card. */
export function publishedSummary(hasClass: boolean, hasExam: boolean): string {
  if (hasClass && hasExam) return 'Class and examination';
  if (hasClass) return 'Class timetable';
  if (hasExam) return 'Examination timetable';
  return 'Nothing published yet';
}

/** Value, sub line and link of the "Unresolved conflicts" stat card. */
export function conflictSummary(open: readonly OpenTimetable[]): {
  total: number;
  sub: string;
  timetableId: number | undefined;
} {
  const withConflicts = open.filter((o) => conflictTotal(o.report) > 0);
  const total = withConflicts.reduce((sum, o) => sum + conflictTotal(o.report), 0);
  const [first] = withConflicts;
  if (!first) return { total: 0, sub: 'None', timetableId: undefined };
  const t = first.timetable;
  const sub =
    withConflicts.length > 1
      ? `In ${withConflicts.length} timetables`
      : t.status === 'DRAFT'
        ? `In the ${kindWord(t).toLowerCase()} draft`
        : `In ${timetableName(t).toLowerCase()}`;
  return { total, sub, timetableId: t.timetable_id };
}

export type AttentionTone = 'amber' | 'red' | 'blue';

/** One row of "Needs your attention". */
export interface AttentionItem {
  key: string;
  icon: IconName;
  tone: AttentionTone;
  title: string;
  detail: string;
  to: string;
}

/** "Generated today" / "Generated yesterday" / "Generated on Mon" / "Generated last week". */
function generatedLabel(createdAt: string | undefined, now: Date): string | undefined {
  if (!createdAt || Number.isNaN(new Date(createdAt).getTime())) return undefined;
  const day = formatRelativeDay(createdAt, now);
  return /^[A-Z][a-z]{2}$/.test(day) ? `Generated on ${day}` : `Generated ${day}`;
}

/** Builds the "Needs your attention" list from the live data. */
export function buildAttentionItems(
  open: readonly OpenTimetable[],
  pendingRequests: readonly CorrectionRequest[],
  requestsTimetableId: number | undefined,
  now: Date = new Date(),
): AttentionItem[] {
  const items: AttentionItem[] = [];

  for (const { timetable: t, report } of open) {
    if (t.status !== 'PENDING_APPROVAL') continue;
    const parts = [
      generatedLabel(t.created_at, now),
      report ? plural(conflictTotal(report), 'hard conflict') : undefined,
    ].filter((p): p is string => Boolean(p));
    items.push({
      key: `pending-${t.timetable_id}`,
      icon: 'clock',
      tone: 'amber',
      title: `${timetableName(t)} is waiting for approval`,
      detail: parts.join(' · '),
      to: reviewPath(t.timetable_id),
    });
  }

  for (const { timetable: t, report } of open) {
    const count = conflictTotal(report);
    if (t.status !== 'DRAFT' || count === 0) continue;
    items.push({
      key: `conflicts-${t.timetable_id}`,
      icon: 'warn',
      tone: 'red',
      title: `${kindWord(t)} draft has ${plural(count, 'unresolved conflict')}`,
      detail: report?.conflicts[0]?.description ?? 'Open the draft to see the conflict report',
      to: reviewPath(t.timetable_id, 'conflict-report'),
    });
  }

  if (pendingRequests.length > 0) {
    const newest = [...pendingRequests].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    items.push({
      key: 'requests',
      icon: 'msg',
      tone: 'blue',
      title: plural(pendingRequests.length, 'teacher correction request'),
      detail: newest?.teacher_name
        ? `Newest from ${newest.teacher_name}`
        : 'Waiting for your review',
      to: reviewPath(requestsTimetableId, 'correction-requests'),
    });
  }

  return items;
}

/** Download file name, e.g. "class_timetable_semester_6_v3.xlsx". */
export function exportFileName(t: Timetable, format: ExportFormat): string {
  const kind = t.timetable_type === 'CLASS' ? 'class' : 'examination';
  return `${kind}_timetable_semester_${t.semester}_v${t.version}.${format}`;
}

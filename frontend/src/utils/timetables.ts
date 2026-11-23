import type { ConflictReport, Timetable, TimetableType } from '@/types';

const newestFirst = (a: Timetable, b: Timetable) =>
  b.version - a.version || b.timetable_id - a.timetable_id;

/** Latest published timetable of a type (what teachers and students see, FR-54). */
export function latestPublished(
  timetables: readonly Timetable[],
  type: TimetableType,
): Timetable | undefined {
  return timetables
    .filter((t) => t.status === 'PUBLISHED' && t.timetable_type === type)
    .sort(newestFirst)[0];
}

/**
 * The timetable the Review page opens by default: the newest one waiting for a decision,
 * then the newest approved-but-unpublished one, then the newest draft.
 */
export function pickReviewTimetable(timetables: readonly Timetable[]): Timetable | undefined {
  for (const status of ['PENDING_APPROVAL', 'APPROVED', 'DRAFT'] as const) {
    const found = timetables.filter((t) => t.status === status).sort(newestFirst)[0];
    if (found) return found;
  }
  return undefined;
}

/** Total number of hard conflicts in a report. */
export function conflictTotal(report: ConflictReport | undefined): number {
  return report ? report.conflicts.length : 0;
}

/** "Class timetable" / "Examination timetable". */
export function timetableKindLabel(type: TimetableType): string {
  return type === 'CLASS' ? 'Class timetable' : 'Examination timetable';
}

/** "Class timetable v4". */
export function timetableName(timetable: Pick<Timetable, 'timetable_type' | 'version'>): string {
  return `${timetableKindLabel(timetable.timetable_type)} v${timetable.version}`;
}

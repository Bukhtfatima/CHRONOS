import { useCallback, useMemo } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useTimetable, useTimetables } from '@/hooks/useTimetables';
import { WEEKDAYS, type TimetableEntry } from '@/types';
import { formatTimeRange } from '@/utils/time';
import { WEEKDAY_LABELS } from '@/utils/labels';
import { latestPublished } from '@/utils/timetables';

const PUBLISHED_CLASS = { status: 'PUBLISHED', timetable_type: 'CLASS' } as const;
const NO_ENTRIES: TimetableEntry[] = [];

/** Sorts entries Monday → Friday, then by start time. */
export function sortEntries(entries: readonly TimetableEntry[]): TimetableEntry[] {
  return [...entries].sort(
    (a, b) =>
      WEEKDAYS.indexOf(a.day) - WEEKDAYS.indexOf(b.day) || a.start_time.localeCompare(b.start_time),
  );
}

/** "SE-361 · Monday 08:30 – 10:00" – used in the correction request form. */
export function entryLabel(entry: TimetableEntry): string {
  return `${entry.course_code} · ${WEEKDAY_LABELS[entry.day]} ${formatTimeRange(entry.start_time, entry.end_time)}`;
}

/**
 * The signed-in teacher's view of the latest published CLASS timetable (FR-53, FR-54).
 * `myEntries` holds only this teacher's classes, sorted by day and time. The list is
 * memoized so the timetable grid does not re-render on unrelated changes.
 */
export function useMyTimetable() {
  const { user } = useAuth();
  const teacherId = user?.teacher_id ?? null;

  const list = useTimetables(PUBLISHED_CLASS);
  const timetable = useMemo(() => latestPublished(list.data ?? [], 'CLASS'), [list.data]);
  const detail = useTimetable(timetable?.timetable_id);

  const entries = detail.data?.entries;
  const myEntries = useMemo(
    () =>
      sortEntries((entries ?? []).filter((e) => teacherId !== null && e.teacher_id === teacherId)),
    [entries, teacherId],
  );

  const { refetch: refetchList } = list;
  const { refetch: refetchDetail } = detail;
  const hasTimetable = timetable !== undefined;
  const refetch = useCallback(() => {
    void refetchList();
    if (hasTimetable) void refetchDetail();
  }, [refetchList, refetchDetail, hasTimetable]);

  const isLoading = list.isPending || (timetable !== undefined && detail.isPending);
  // A failed background refetch keeps the cached timetable on screen; only a missing
  // timetable (or missing entries) counts as an error.
  const isError = (list.isError && !list.data) || (hasTimetable && detail.isError && !detail.data);

  return {
    teacherId,
    /** Latest published class timetable, or undefined when nothing is published yet. */
    timetable,
    /** Every entry of that timetable (all teachers). */
    entries: entries ?? NO_ENTRIES,
    /** Only this teacher's classes. */
    myEntries,
    isLoading,
    isError,
    error: list.error ?? detail.error,
    refetch,
  };
}

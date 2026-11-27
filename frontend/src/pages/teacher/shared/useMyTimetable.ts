import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { timetablesApi } from '@/api';
import { useAuth } from '@/hooks/useAuth';
import { queryKeys } from '@/hooks/queryKeys';
import { WEEKDAYS, type Timetable, type TimetableEntry } from '@/types';
import { formatTimeRange } from '@/utils/time';
import { WEEKDAY_LABELS } from '@/utils/labels';

const NO_ENTRIES: TimetableEntry[] = [];
const NO_SEMESTERS: number[] = [];

/** Most recently published first (versions are only comparable within one semester). */
const latestPublication = (a: Timetable, b: Timetable) =>
  (b.published_at ?? '').localeCompare(a.published_at ?? '') || b.timetable_id - a.timetable_id;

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
 * The signed-in teacher's published CLASS timetable (FR-53, FR-54), from GET /timetables/mine:
 * for every semester the teacher teaches in, the latest published version with only their
 * classes. A teacher of Semesters 4 and 6 therefore sees both in one week. The lists are
 * memoized so the timetable grid does not re-render on unrelated changes.
 */
export function useMyTimetable() {
  const { user } = useAuth();
  const teacherId = user?.teacher_id ?? null;

  const query = useQuery({
    queryKey: queryKeys.timetables.mine('CLASS'),
    queryFn: ({ signal }) => timetablesApi.mine('CLASS', signal),
  });
  const published = query.data;

  const { timetable, myEntries, semesters } = useMemo(() => {
    if (!published || published.length === 0) {
      return { timetable: undefined, myEntries: NO_ENTRIES, semesters: NO_SEMESTERS };
    }
    const own = published.flatMap((p) =>
      p.entries.filter((e) => teacherId !== null && e.teacher_id === teacherId),
    );
    return {
      // The newest publication drives the banner ("Published …") and the term label.
      timetable: [...published.map((p) => p.timetable)].sort(latestPublication)[0],
      myEntries: sortEntries(own),
      semesters: [...new Set(published.map((p) => p.timetable.semester))].sort((a, b) => a - b),
    };
  }, [published, teacherId]);

  return {
    teacherId,
    /** Newest published class timetable the teacher appears in, or undefined. */
    timetable,
    /** Semesters with a published timetable for this teacher, ascending. */
    semesters,
    /** Entries used for consistent course colours (the teacher's own classes). */
    entries: myEntries,
    /** Only this teacher's classes, from every semester they teach in. */
    myEntries,
    isLoading: query.isPending,
    // A failed background refetch keeps the cached timetable on screen.
    isError: query.isError && !query.data,
    error: query.error,
    refetch: query.refetch,
  };
}

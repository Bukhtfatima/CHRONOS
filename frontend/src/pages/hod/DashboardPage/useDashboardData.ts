import { useMemo } from 'react';
import { useQueries, type UseQueryResult } from '@tanstack/react-query';
import { timetablesApi } from '@/api';
import { queryKeys } from '@/hooks/queryKeys';
import { useCorrectionRequests } from '@/hooks/useRequests';
import { useTimetables } from '@/hooks/useTimetables';
import type { ConflictReport, Timetable } from '@/types';
import { latestPublished } from '@/utils/timetables';
import { byNewest, isOpenTimetable, type OpenTimetable } from './dashboardData';

const NO_TIMETABLES: Timetable[] = [];

/** Merges the per-timetable conflict queries. Defined once so TanStack can memoize the result. */
function combineConflicts(results: UseQueryResult<ConflictReport>[]) {
  return {
    reports: results.map((r) => r.data),
    isPending: results.some((r) => r.isPending),
    isError: results.some((r) => r.isError),
    refetchFailed: () => {
      results.forEach((r) => {
        if (r.isError) void r.refetch();
      });
    },
  };
}

/**
 * Data shared by the dashboard cards: the timetable list, conflict reports for every draft or
 * pending timetable (same cache keys as useTimetableConflicts) and pending correction requests.
 */
export function useDashboardData() {
  const timetablesQuery = useTimetables();
  const timetables = timetablesQuery.data ?? NO_TIMETABLES;

  const open = useMemo(() => timetables.filter(isOpenTimetable).sort(byNewest), [timetables]);

  const conflicts = useQueries({
    queries: open.map((t) => ({
      queryKey: queryKeys.timetables.conflicts(t.timetable_id),
      queryFn: () => timetablesApi.validate(t.timetable_id),
    })),
    combine: combineConflicts,
  });

  const openWithReports = useMemo<OpenTimetable[]>(
    () => open.map((timetable, i) => ({ timetable, report: conflicts.reports[i] })),
    [open, conflicts.reports],
  );

  const derived = useMemo(() => {
    const pending = open.filter((t) => t.status === 'PENDING_APPROVAL');
    return {
      pending,
      newestPending: pending[0],
      publishedClass: latestPublished(timetables, 'CLASS'),
      publishedExam: latestPublished(timetables, 'EXAMINATION'),
    };
  }, [open, timetables]);

  const requestsQuery = useCorrectionRequests({ status: 'PENDING' });

  return {
    timetablesQuery,
    timetables,
    open: openWithReports,
    conflicts,
    requestsQuery,
    ...derived,
  };
}

export type DashboardData = ReturnType<typeof useDashboardData>;

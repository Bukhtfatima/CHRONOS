import type { ReactNode } from 'react';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import { StatCard } from '@/components/StatCard/StatCard';
import { PATHS, reviewPath } from '@/routes/paths';
import { timetableName } from '@/utils/timetables';
import { conflictSummary, publishedSummary } from './dashboardData';
import type { DashboardData } from './useDashboardData';

const loadingValue = <LoadingSpinner inline size="sm" label="Loading…" />;
const FAILED_VALUE = '–';
const FAILED_SUB = 'Could not load';

/**
 * The four clickable summary cards at the top of the dashboard. When the timetable list
 * fails, only the three cards built from it show "–"; "Teacher requests" stays live. This
 * is the one place that announces the failure (the other cards show quiet text).
 */
export function DashboardStats({ data }: { data: DashboardData }) {
  const { timetablesQuery, conflicts, requestsQuery, pending, newestPending, open } = data;

  const listFailed = timetablesQuery.isError;
  const loadingTimetables = timetablesQuery.isPending;
  const publishedCount = Number(Boolean(data.publishedClass)) + Number(Boolean(data.publishedExam));
  const conflictInfo = conflictSummary(open);
  const requestCount = requestsQuery.data?.length ?? 0;

  /** Value and sub line of a card that depends on the timetable list. */
  const fromList = (value: ReactNode, sub: string | undefined) => {
    if (listFailed) return { value: FAILED_VALUE, sub: FAILED_SUB };
    if (loadingTimetables) return { value: loadingValue, sub: undefined };
    return { value, sub };
  };

  const pendingCard = fromList(
    pending.length,
    newestPending ? `${timetableName(newestPending)} draft` : 'Nothing waiting',
  );
  const publishedCard = fromList(
    publishedCount,
    publishedSummary(Boolean(data.publishedClass), Boolean(data.publishedExam)),
  );
  let conflictCard = fromList(
    conflicts.isPending ? loadingValue : conflictInfo.total,
    conflicts.isPending ? undefined : conflictInfo.sub,
  );
  if (!listFailed && conflicts.isError) {
    conflictCard = { value: FAILED_VALUE, sub: 'Could not check conflicts' };
  }

  return (
    <>
      <div className="dashboard__stats">
        <StatCard
          label="Pending approval"
          value={pendingCard.value}
          sub={pendingCard.sub}
          icon="clock"
          tone="amber"
          to={reviewPath(newestPending?.timetable_id)}
        />
        <StatCard
          label="Published"
          value={publishedCard.value}
          sub={publishedCard.sub}
          icon="check"
          tone="green"
          to={PATHS.publicTimetables}
        />
        <StatCard
          label="Unresolved conflicts"
          value={conflictCard.value}
          sub={conflictCard.sub}
          icon="warn"
          tone="red"
          to={reviewPath(conflictInfo.timetableId)}
        />
        <StatCard
          label="Teacher requests"
          value={
            requestsQuery.isPending ? loadingValue : requestsQuery.isError ? '–' : requestCount
          }
          sub={requestsQuery.isError ? 'Could not load requests' : 'Correction requests to review'}
          icon="msg"
          tone="blue"
          to={reviewPath(newestPending?.timetable_id, 'correction-requests')}
        />
      </div>
      {listFailed && (
        <ErrorState
          className="dash-card-gap"
          title="The timetable summary could not be loaded."
          error={timetablesQuery.error}
          onRetry={() => void timetablesQuery.refetch()}
        />
      )}
    </>
  );
}

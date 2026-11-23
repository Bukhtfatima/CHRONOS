import { memo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/Card/Card';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import { useChangeHistory } from '@/hooks/useRequests';
import type { Timetable } from '@/types';
import { formatRelativeDateTime } from '@/utils/date';
import { fullHistoryPath } from '../shared/historyLink';
import { describeChange } from './activity';

/** Number of rows shown on the dashboard; the full department history is on the Review page. */
const RECENT_ACTIVITY_COUNT = 4;

const HISTORY_PARAMS = { page: 1, page_size: RECENT_ACTIVITY_COUNT };

/** Latest change history rows written as sentences. */
export const RecentActivityCard = memo(function RecentActivityCard({
  timetables,
}: {
  /** Used to name timetables in the sentences ("Class timetable v3"). */
  timetables: readonly Timetable[];
}) {
  const history = useChangeHistory(HISTORY_PARAMS);

  let body: ReactNode;
  if (history.isPending) {
    body = <LoadingSpinner label="Loading recent activity…" />;
  } else if (history.isError) {
    body = (
      <ErrorState
        title="Recent activity could not be loaded."
        error={history.error}
        onRetry={() => void history.refetch()}
      />
    );
  } else if (history.data.items.length === 0) {
    body = <EmptyState compact icon="clock" title="No changes have been recorded yet." />;
  } else {
    body = (
      <ul className="dash-activity">
        {history.data.items.slice(0, RECENT_ACTIVITY_COUNT).map((change) => {
          const { actor, action } = describeChange(change, timetables);
          return (
            <li key={change.change_id} className="dash-act">
              <p>
                <b>{actor}</b> {action}
              </p>
              <time dateTime={change.changed_at}>{formatRelativeDateTime(change.changed_at)}</time>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <Card
      title="Recent activity"
      className="dashboard__activity"
      headerGap="sm"
      actions={
        <Link to={fullHistoryPath()} className="dash-link">
          View full change history
        </Link>
      }
    >
      {body}
    </Card>
  );
});

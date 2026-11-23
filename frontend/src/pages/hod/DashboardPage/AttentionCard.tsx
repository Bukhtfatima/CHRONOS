import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/Button/Button';
import { Card } from '@/components/Card/Card';
import { Icon } from '@/components/Icon/Icon';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import type { CorrectionRequest } from '@/types';
import { buildAttentionItems, type OpenTimetable } from './dashboardData';
import type { DashboardData } from './useDashboardData';

const NO_REQUESTS: CorrectionRequest[] = [];
const NO_OPEN: OpenTimetable[] = [];

interface FailedPart {
  key: string;
  text: string;
  retry: () => void;
}

/**
 * "Needs your attention": pending approvals, drafts with conflicts and teacher requests.
 * Items from the queries that loaded are always shown; each failed query gets its own
 * "could not load" row with a retry, so one failure never hides the rest.
 */
export function AttentionCard({ data }: { data: DashboardData }) {
  const { timetablesQuery, requestsQuery, conflicts, open, newestPending } = data;

  const failed: FailedPart[] = [];
  if (timetablesQuery.isError) {
    failed.push({
      key: 'timetables',
      text: 'Timetables could not be loaded.',
      retry: () => void timetablesQuery.refetch(),
    });
  } else if (conflicts.isError) {
    // Without the check, drafts with conflicts would silently drop out of the list.
    failed.push({
      key: 'conflicts',
      text: 'The conflict check failed, so drafts with conflicts may be missing.',
      retry: conflicts.refetchFailed,
    });
  }
  if (requestsQuery.isError) {
    failed.push({
      key: 'requests',
      text: 'Teacher requests could not be loaded.',
      retry: () => void requestsQuery.refetch(),
    });
  }

  const loading =
    timetablesQuery.isPending ||
    requestsQuery.isPending ||
    (timetablesQuery.isSuccess && conflicts.isPending);

  let body: ReactNode;
  if (loading) {
    body = <LoadingSpinner label="Loading items that need your attention…" />;
  } else {
    const items = buildAttentionItems(
      timetablesQuery.isSuccess ? open : NO_OPEN,
      requestsQuery.data ?? NO_REQUESTS,
      newestPending?.timetable_id,
    );
    // The timetable list failure is announced once by the summary above; others here.
    const announce = failed.some((part) => part.key !== 'timetables');
    body = (
      <>
        {items.length === 0 && failed.length === 0 && (
          <p className="dash-caught-up">You are all caught up.</p>
        )}
        {items.length > 0 && (
          <ul className="dash-list">
            {items.map((item) => (
              <li key={item.key}>
                <Link to={item.to} className="dash-list-item">
                  <Icon
                    name={item.icon}
                    size={16}
                    className={`dash-list-item__icon dash-tone--${item.tone}`}
                  />
                  <span className="dash-list-item__text">
                    <b>{item.title}</b>
                    <span>{item.detail}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {failed.length > 0 && (
          <div role={announce ? 'alert' : undefined}>
            <ul className="dash-list">
              {failed.map((part) => (
                <li key={part.key} className="dash-failed">
                  <Icon name="warn" size={16} className="dash-failed__icon" />
                  <span className="dash-failed__text">{part.text}</span>
                  <Button size="sm" onClick={part.retry}>
                    Try again
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </>
    );
  }

  return <Card title="Needs your attention">{body}</Card>;
}

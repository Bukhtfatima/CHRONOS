import { memo, useMemo, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/Button/Button';
import { Card } from '@/components/Card/Card';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Icon } from '@/components/Icon/Icon';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import { Pill } from '@/components/Pill/Pill';
import { TimetableGrid } from '@/components/TimetableGrid/TimetableGrid';
import { useTimetable } from '@/hooks/useTimetables';
import { PATHS } from '@/routes/paths';
import type { Timetable, TimetableEntry } from '@/types';

const NO_ENTRIES: TimetableEntry[] = [];

interface PublishedTimetableCardProps {
  /** Latest published class timetable, or undefined when none is published. */
  timetable: Timetable | undefined;
  /** The timetable list is still loading. */
  listLoading: boolean;
  /** The timetable list failed. */
  listError: unknown;
  onRetryList: () => void;
}

/** "Class timetable · Semester 6" card with the published weekly grid (read-only). */
export const PublishedTimetableCard = memo(function PublishedTimetableCard({
  timetable,
  listLoading,
  listError,
  onRetryList,
}: PublishedTimetableCardProps) {
  const navigate = useNavigate();
  const detail = useTimetable(timetable?.timetable_id);
  // Stable array so the memoized grid only re-renders when the entries change.
  const entries = useMemo(() => detail.data?.entries ?? NO_ENTRIES, [detail.data]);

  if (listError) {
    // The summary above announces this failure once; here it is quiet text with a retry.
    return (
      <Card title="Class timetable" headerGap="md">
        <div className="dash-failed dash-failed--block">
          <Icon name="warn" size={16} className="dash-failed__icon" />
          <span className="dash-failed__text">The published timetable could not be loaded.</span>
          <Button size="sm" onClick={onRetryList}>
            Try again
          </Button>
        </div>
      </Card>
    );
  }

  if (listLoading) {
    return (
      <Card title="Class timetable" headerGap="md">
        <LoadingSpinner label="Loading the published timetable…" />
      </Card>
    );
  }

  if (!timetable) {
    return (
      <Card title="Class timetable" headerGap="md">
        <EmptyState
          icon="cal"
          title="No class timetable is published yet."
          description="Generate a class timetable, review it and publish it to teachers and students."
          action={
            <Button
              variant="primary"
              size="sm"
              icon="bolt"
              onClick={() => navigate(`${PATHS.departmentHead.generate}?type=CLASS`)}
            >
              Generate timetable
            </Button>
          }
        />
      </Card>
    );
  }

  const title = `Class timetable · Semester ${timetable.semester}`;
  let body: ReactNode;
  if (detail.isPending) {
    body = <LoadingSpinner label="Loading the published timetable…" />;
  } else if (detail.isError) {
    body = (
      <ErrorState
        title="The published timetable could not be loaded."
        error={detail.error}
        onRetry={() => void detail.refetch()}
      />
    );
  } else if (entries.length === 0) {
    body = <EmptyState compact icon="cal" title="This timetable has no entries." />;
  } else {
    body = (
      <TimetableGrid
        entries={entries}
        caption={`Class timetable, Semester ${timetable.semester}, version ${timetable.version}`}
      />
    );
  }

  return (
    <Card
      title={title}
      subtitle={`Version ${timetable.version} · Published to teachers and students`}
      actions={<Pill tone="green">Published</Pill>}
      headerGap="md"
    >
      {body}
    </Card>
  );
});

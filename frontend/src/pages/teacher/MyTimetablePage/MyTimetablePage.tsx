import { useCallback, useState } from 'react';
import { Button } from '@/components/Button/Button';
import { Card } from '@/components/Card/Card';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { useDepartments } from '@/hooks/useAcademicData';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import type { TimetableEntry } from '@/types';
import { useMyCorrectionRequests } from '../shared/useMyCorrectionRequests';
import { useMyTimetable } from '../shared/useMyTimetable';
import { CorrectionModal } from './CorrectionModal';
import { MyClassesCard } from './MyClassesCard';
import { MyTimetableStats } from './MyTimetableStats';
import { pageSubtitle } from './myTimetableUtils';
import { PublishedBanner } from './PublishedBanner';
import { useNow } from './useNow';
import { WeekCard } from './WeekCard';
import './MyTimetablePage.css';

const DEPARTMENT_PARAMS = { page: 1, page_size: 100 };

/** Correction dialog state: closed (null) or open with an optional preselected entry. */
type CorrectionState = { entryId: number | undefined } | null;

/**
 * Teacher home: the latest published class timetable of every semester the teacher teaches
 * in, only their own classes (FR-53, FR-54).
 */
export function MyTimetablePage() {
  useDocumentTitle('My Timetable');
  const {
    teacherId,
    timetable,
    semesters,
    entries,
    myEntries,
    isLoading,
    isError,
    error,
    refetch: refetchTimetable,
  } = useMyTimetable();
  const departments = useDepartments(DEPARTMENT_PARAMS);
  const requests = useMyCorrectionRequests(teacherId);
  const now = useNow();

  const [correction, setCorrection] = useState<CorrectionState>(null);
  const openForEntry = useCallback(
    (entry: TimetableEntry) => setCorrection({ entryId: entry.entry_id }),
    [],
  );
  const closeCorrection = useCallback(() => setCorrection(null), []);

  const departmentName = departments.data?.items.find(
    (d) => d.department_id === timetable?.department_id,
  )?.department_name;

  const header = (
    <PageHeader
      title="My Timetable"
      subtitle={isError ? undefined : pageSubtitle(timetable, departmentName, semesters)}
      actions={
        teacherId ? (
          <Button
            variant="primary"
            icon="msg"
            disabled={isLoading || isError}
            onClick={() => setCorrection({ entryId: undefined })}
          >
            Request a correction
          </Button>
        ) : undefined
      }
    />
  );

  if (!teacherId) {
    return (
      <div className="my-timetable">
        {header}
        <ErrorState
          title="Your account is not linked to a teacher record."
          message="Contact your department administrator."
        />
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="my-timetable">
        {header}
        <LoadingSpinner label="Loading your timetable…" />
      </div>
    );
  }

  // When the timetable failed, nothing below may pretend that no timetable exists.
  const shown = isError ? undefined : timetable;

  return (
    <div className="my-timetable">
      {header}

      {isError ? (
        <ErrorState
          className="my-timetable__alert"
          title="Your timetable could not be loaded."
          error={error}
          onRetry={refetchTimetable}
        />
      ) : (
        shown && <PublishedBanner timetable={shown} now={now} />
      )}

      <MyTimetableStats
        semesters={semesters}
        timetable={shown}
        entries={myEntries}
        requests={requests.data}
        requestsLoading={requests.isPending}
        requestsError={requests.isError}
        now={now}
      />

      {requests.isError && (
        <ErrorState
          className="my-timetable__alert my-timetable__alert--below"
          title="Your correction requests could not be loaded."
          error={requests.error}
          onRetry={() => void requests.refetch()}
        />
      )}

      {!isError &&
        (shown ? (
          <div className="my-timetable__main">
            <WeekCard allEntries={entries} myEntries={myEntries} onSelectEntry={openForEntry} />
            <MyClassesCard entries={myEntries} onSelectEntry={openForEntry} />
          </div>
        ) : (
          <Card title="This week" headerGap="md" className="my-timetable__empty">
            <EmptyState
              icon="cal"
              title="No timetable has been published yet."
              description="Your classes appear here once the Department Head publishes the class timetable."
            />
          </Card>
        ))}

      <CorrectionModal
        open={correction !== null}
        entryId={correction?.entryId}
        entries={myEntries}
        onClose={closeCorrection}
      />
    </div>
  );
}

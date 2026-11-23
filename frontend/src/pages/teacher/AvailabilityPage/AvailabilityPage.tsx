import { Card } from '@/components/Card/Card';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { CorrectionRequestForm } from '../shared/CorrectionRequestForm';
import { useMyTimetable } from '../shared/useMyTimetable';
import { AvailabilityCard } from './AvailabilityCard';
import { MyRequestsCard } from './MyRequestsCard';
import './AvailabilityPage.css';

const PAGE_TITLE = 'Availability and Requests';
const PAGE_SUBTITLE =
  'Tell the Department Head when you can teach and ask for corrections to your timetable.';

/**
 * Availability and Requests (availability() in docs/chronos.html). The teacher marks
 * available and busy slots (FR-60), asks for corrections (FR-61) and follows the answers
 * (FR-62, FR-65). The server checks again that a teacher only changes their own data.
 */
export function AvailabilityPage() {
  useDocumentTitle(PAGE_TITLE);
  const myTimetable = useMyTimetable();
  const { teacherId } = myTimetable;

  if (teacherId === null) {
    return (
      <>
        <PageHeader title={PAGE_TITLE} subtitle={PAGE_SUBTITLE} />
        <ErrorState
          title="Your account is not linked to a teacher record."
          message="Contact your department administrator."
        />
      </>
    );
  }

  return (
    <>
      <PageHeader title={PAGE_TITLE} subtitle={PAGE_SUBTITLE} />
      <div className="avail-layout">
        <AvailabilityCard teacherId={teacherId} />
        <Card title="Request a correction" subtitle="The Department Head reviews every request.">
          <CorrectionSection timetable={myTimetable} />
        </Card>
      </div>
      <MyRequestsCard teacherId={teacherId} entries={myTimetable.myEntries} />
    </>
  );
}

function CorrectionSection({ timetable }: { timetable: ReturnType<typeof useMyTimetable> }) {
  // Once the classes are loaded, a failed background refetch must not remove the form
  // (and the reason the teacher is typing).
  const hasClasses = timetable.timetable !== undefined && timetable.entries.length > 0;
  if (!hasClasses && timetable.isLoading) {
    return <LoadingSpinner label="Loading your classes…" className="avail-state" />;
  }
  if (!hasClasses && timetable.isError) {
    return (
      <ErrorState
        className="avail-state"
        title="Your classes could not be loaded."
        error={timetable.error}
        onRetry={timetable.refetch}
      />
    );
  }
  if (!timetable.timetable) {
    return (
      <p className="avail-note">
        No published timetable is available yet, so there is nothing to correct.
      </p>
    );
  }
  return <CorrectionRequestForm entries={timetable.myEntries} />;
}

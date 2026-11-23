import { memo, useMemo, type ReactNode } from 'react';
import { Card } from '@/components/Card/Card';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import { Pill } from '@/components/Pill/Pill';
import { TimetableGrid } from '@/components/TimetableGrid/TimetableGrid';
import type { PublicTimetable } from '@/types';
import { ExamScheduleList } from './ExamScheduleList';
import {
  classGridLayout,
  examTimeSlots,
  gridDays,
  timetableTitle,
  versionLine,
} from './publicTimetableUtils';

/** Exam papers have no midday break row. */
const NO_BREAKS = [] as const;

export const NOTHING_PUBLISHED_TITLE = 'No published timetable is available yet.';
export const NOTHING_PUBLISHED_TEXT =
  'Only approved timetables appear here. Try another department, semester or timetable type.';

interface PublicTimetableCardProps {
  /** Title for the current selection, used while loading and when nothing is published. */
  selectionTitle: string;
  /** null = nothing published; undefined = still loading or failed. */
  data: PublicTimetable | null | undefined;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  /** Course colour per code, shared with the courses list. */
  colorIndex: Readonly<Record<string, number>>;
}

/** Read-only published timetable (left card of publicView()). */
export const PublicTimetableCard = memo(function PublicTimetableCard({
  selectionTitle,
  data,
  isLoading,
  error,
  onRetry,
  colorIndex,
}: PublicTimetableCardProps) {
  const entries = data?.entries;
  const isExam = data?.timetable.timetable_type === 'EXAMINATION';
  const days = useMemo(() => gridDays(entries ?? []), [entries]);
  // Exams: one row per paper time, no break. Classes: the standard periods, plus any
  // non-standard start times so no published class is silently left off the grid.
  const layout = useMemo(() => {
    if (!entries) return null;
    if (isExam) return { timeSlots: examTimeSlots(entries), breaks: NO_BREAKS };
    return classGridLayout(entries);
  }, [isExam, entries]);

  if (isLoading) {
    return (
      <Card title={selectionTitle} headerGap="md">
        <LoadingSpinner label="Loading the published timetable…" />
      </Card>
    );
  }

  if (error) {
    return (
      <Card title={selectionTitle} headerGap="md">
        <ErrorState title="The timetable could not be loaded." error={error} onRetry={onRetry} />
      </Card>
    );
  }

  if (!data || !entries) {
    return (
      <Card title={selectionTitle} headerGap="md">
        <EmptyState
          icon="cal"
          title={NOTHING_PUBLISHED_TITLE}
          description={NOTHING_PUBLISHED_TEXT}
        />
      </Card>
    );
  }

  const { timetable } = data;
  const title = timetableTitle(timetable.timetable_type, data.department_name, timetable.semester);

  let body: ReactNode;
  if (entries.length === 0) {
    body = <EmptyState compact icon="cal" title="This timetable has no entries yet." />;
  } else {
    body = (
      <>
        <TimetableGrid
          entries={entries}
          days={days}
          timeSlots={layout?.timeSlots}
          breaks={layout?.breaks}
          showTeacher
          courseColorIndex={colorIndex}
          caption={title}
        />
        {isExam && <ExamScheduleList entries={entries} colorIndex={colorIndex} />}
      </>
    );
  }

  return (
    <Card
      title={title}
      subtitle={versionLine(timetable.version, timetable.published_at)}
      actions={<Pill tone="green">Published</Pill>}
      headerGap="md"
    >
      {body}
    </Card>
  );
});

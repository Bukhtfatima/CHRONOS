import { memo, useMemo } from 'react';
import { Card } from '@/components/Card/Card';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { TimetableGrid } from '@/components/TimetableGrid/TimetableGrid';
import { deriveCourseColorIndex } from '@/components/TimetableGrid/timetableGridUtils';
import type { TimetableEntry } from '@/types';

interface WeekCardProps {
  /** Every entry of the published timetable, so course colours match the department view. */
  allEntries: readonly TimetableEntry[];
  /** Only this teacher's classes. The grid shows nothing else. */
  myEntries: readonly TimetableEntry[];
  /** Opens the correction request form for the chosen class. */
  onSelectEntry: (entry: TimetableEntry) => void;
}

/** "This week" card: weekly grid with only the teacher's classes; other slots stay blank. */
export const WeekCard = memo(function WeekCard({
  allEntries,
  myEntries,
  onSelectEntry,
}: WeekCardProps) {
  const colors = useMemo(() => deriveCourseColorIndex(allEntries), [allEntries]);

  return (
    <Card title="This week" headerGap="md" className="my-timetable__week">
      {myEntries.length === 0 ? (
        <EmptyState
          compact
          icon="cal"
          title="You have no classes in this timetable."
          description="Classes assigned to you appear here once they are published."
        />
      ) : (
        <TimetableGrid
          entries={myEntries}
          freeLabel={false}
          courseColorIndex={colors}
          onSelectEntry={onSelectEntry}
          caption="My weekly timetable"
        />
      )}
    </Card>
  );
});

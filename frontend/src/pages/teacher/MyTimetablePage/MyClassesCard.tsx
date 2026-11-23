import { memo } from 'react';
import { Card } from '@/components/Card/Card';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { Pill } from '@/components/Pill/Pill';
import type { TimetableEntry } from '@/types';
import { WEEKDAY_LABELS, WEEKDAY_SHORT_LABELS } from '@/utils/labels';
import { formatTimeRange } from '@/utils/time';

interface MyClassesCardProps {
  entries: readonly TimetableEntry[];
  /** Opens the correction request form for the chosen class. */
  onSelectEntry: (entry: TimetableEntry) => void;
}

/** "My classes" list (.list-item rows with a blue day pill). Each row opens a correction request. */
export const MyClassesCard = memo(function MyClassesCard({
  entries,
  onSelectEntry,
}: MyClassesCardProps) {
  return (
    <Card title="My classes" className="my-timetable__classes">
      {entries.length === 0 ? (
        <EmptyState compact icon="cal" title="You have no classes in this timetable." />
      ) : (
        <ul className="my-classes">
          {entries.map((entry) => {
            const time = formatTimeRange(entry.start_time, entry.end_time);
            const course = `${entry.course_code} ${entry.course_title}`;
            const label = [
              `Request a correction for ${course}`,
              `${WEEKDAY_LABELS[entry.day]} ${time}`,
              entry.room_name,
            ]
              .filter(Boolean)
              .join(', ');
            return (
              <li key={entry.entry_id}>
                <button
                  type="button"
                  className="my-class"
                  aria-label={label}
                  onClick={() => onSelectEntry(entry)}
                >
                  <Pill tone="blue" className="my-class__day">
                    {WEEKDAY_SHORT_LABELS[entry.day]}
                  </Pill>
                  <span className="my-class__text">
                    <b>{course}</b>
                    <span>{entry.room_name ? `${time} · ${entry.room_name}` : time}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
});

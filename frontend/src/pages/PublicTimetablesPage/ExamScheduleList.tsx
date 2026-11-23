import { memo, useId, useMemo } from 'react';
import { getCourseColor } from '@/components/TimetableGrid/timetableGridUtils';
import type { TimetableEntry } from '@/types';
import { formatDate } from '@/utils/date';
import { WEEKDAY_SHORT_LABELS } from '@/utils/labels';
import { formatTimeRange } from '@/utils/time';
import { isIsoDate, sortByDate } from './publicTimetableUtils';

interface ExamScheduleListProps {
  entries: readonly TimetableEntry[];
  colorIndex: Readonly<Record<string, number>>;
}

/**
 * Examination papers by date. Exams happen on specific dates (and two papers may share a
 * slot in different weeks), so the dates are listed under the weekly grid.
 */
export const ExamScheduleList = memo(function ExamScheduleList({
  entries,
  colorIndex,
}: ExamScheduleListProps) {
  const titleId = useId();
  const rows = useMemo(() => sortByDate(entries), [entries]);

  return (
    <section className="pub-exams" aria-labelledby={titleId}>
      <h3 id={titleId} className="pub-exams__title">
        Examination dates
      </h3>
      <ul className="pub-exams__list">
        {rows.map((entry) => (
          <li key={entry.entry_id} className="pub-exams__row">
            <span className="pub-exams__date">
              {WEEKDAY_SHORT_LABELS[entry.day]}
              {isIsoDate(entry.date) ? ` ${formatDate(entry.date)}` : ''}
            </span>
            <span className="pub-exams__time">
              {formatTimeRange(entry.start_time, entry.end_time)}
            </span>
            <span
              className={`pub-chip pub-chip--c${getCourseColor(entry.course_code, colorIndex)}`}
            >
              {entry.course_code}
            </span>
            <span className="pub-exams__course">
              <b>{entry.course_title}</b>
              <span className="pub-exams__meta">
                {[entry.teacher_name, entry.room_name].filter(Boolean).join(' · ')}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
});

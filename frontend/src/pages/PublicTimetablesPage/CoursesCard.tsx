import { memo } from 'react';
import { Card } from '@/components/Card/Card';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { Icon } from '@/components/Icon/Icon';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import type { CourseSummary } from './publicTimetableUtils';

interface CoursesCardProps {
  courses: readonly CourseSummary[];
  isLoading: boolean;
  /** The timetable failed to load: the list is unknown, not empty. */
  isError?: boolean;
}

export const COURSES_UNAVAILABLE = 'Courses are shown once the timetable loads.';

/** "Courses this semester": one row per course with its grid colour and teacher. */
export const CoursesCard = memo(function CoursesCard({
  courses,
  isLoading,
  isError = false,
}: CoursesCardProps) {
  let body;
  if (isLoading) {
    body = <LoadingSpinner label="Loading courses…" />;
  } else if (isError) {
    body = <EmptyState compact title={COURSES_UNAVAILABLE} />;
  } else if (courses.length === 0) {
    body = <EmptyState compact title="No courses to show." />;
  } else {
    body = (
      <ul className="pub-courses">
        {courses.map((course) => (
          <li key={course.code} className="pub-courses__row">
            <span className={`pub-chip pub-chip--c${course.color}`}>{course.code}</span>
            <div className="pub-courses__text">
              <b>{course.title}</b>
              {course.teachers && <div className="pub-courses__teacher">{course.teachers}</div>}
            </div>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <Card title="Courses this semester" headerGap="none">
      {body}
    </Card>
  );
});

const NOTES = [
  'Always shows the latest published version',
  'Drafts and rejected timetables are never shown',
  'Questions? Contact your department office',
] as const;

/** "Good to know" card with three ticked notes. */
export function GoodToKnowCard() {
  return (
    <Card title="Good to know" tone="subtle" smallTitle className="pub-notes">
      <ul className="pub-notes__list">
        {NOTES.map((note) => (
          <li key={note} className="pub-notes__item">
            <Icon name="tick" className="pub-notes__tick" />
            {note}
          </li>
        ))}
      </ul>
    </Card>
  );
}

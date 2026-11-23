import { memo } from 'react';
import type { Timetable } from '@/types';
import { publishedWhen } from './myTimetableUtils';

/** Green "Latest published version: v3." banner (.banner.b-green). */
export const PublishedBanner = memo(function PublishedBanner({
  timetable,
  now,
}: {
  timetable: Timetable;
  /** Current time, for "today" / "yesterday" / the weekday. */
  now: Date;
}) {
  const when = timetable.published_at ? publishedWhen(timetable.published_at, now) : '';
  return (
    <p className="my-timetable__banner">
      <b>Latest published version: v{timetable.version}.</b>{' '}
      <span>Approved and published by the Department Head{when ? ` on ${when}` : ''}.</span>
    </p>
  );
});

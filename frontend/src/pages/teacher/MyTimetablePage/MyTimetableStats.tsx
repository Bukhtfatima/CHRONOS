import { memo, type ReactNode } from 'react';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import { StatCard } from '@/components/StatCard/StatCard';
import type { CorrectionRequest, Timetable, TimetableEntry } from '@/types';
import {
  classesSub,
  courseAndRoom,
  nextClass,
  openRequestsSummary,
  shortDayTime,
} from './myTimetableUtils';

const loadingValue = <LoadingSpinner inline size="sm" label="Loading…" />;

interface MyTimetableStatsProps {
  /** Latest published class timetable; undefined when none is published or it failed to load. */
  timetable: Timetable | undefined;
  /** Semesters the teacher has published classes in ("All in Semesters 4 and 6"). */
  semesters?: readonly number[];
  /** The teacher's own classes in that timetable. */
  entries: readonly TimetableEntry[];
  /** The teacher's correction requests (undefined while loading or after an error). */
  requests: readonly CorrectionRequest[] | undefined;
  requestsLoading: boolean;
  requestsError: boolean;
  /** Current time; "Next class" is the first class after it. */
  now: Date;
}

/** "Next class", "Classes this week" and "Open requests" (.stat cards, no icons). */
export const MyTimetableStats = memo(function MyTimetableStats({
  timetable,
  semesters,
  entries,
  requests,
  requestsLoading,
  requestsError,
  now,
}: MyTimetableStatsProps) {
  const next = timetable ? nextClass(entries, now) : undefined;
  const open = requests ? openRequestsSummary(requests, entries) : undefined;

  let requestsValue: ReactNode = open?.count ?? '–';
  let requestsSub: string | undefined = open?.sub;
  if (requestsLoading) {
    requestsValue = loadingValue;
    requestsSub = undefined;
  } else if (requestsError) {
    requestsValue = '–';
    requestsSub = 'Could not load requests';
  }

  return (
    <div className="my-timetable__stats">
      <StatCard
        label="Next class"
        value={!timetable ? '–' : next ? shortDayTime(next) : 'No classes'}
        sub={next ? courseAndRoom(next) : undefined}
      />
      <StatCard
        label="Classes this week"
        value={timetable ? entries.length : '–'}
        sub={
          timetable
            ? classesSub(entries.length, semesters?.length ? semesters : timetable.semester)
            : undefined
        }
      />
      <StatCard label="Open requests" value={requestsValue} sub={requestsSub} />
    </div>
  );
});

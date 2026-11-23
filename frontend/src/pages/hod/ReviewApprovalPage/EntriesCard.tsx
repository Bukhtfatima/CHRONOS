import { memo, useMemo, useState } from 'react';
import { Card } from '@/components/Card/Card';
import { DataTable, type DataTableColumn } from '@/components/DataTable/DataTable';
import type { ConflictReport, Id, TimetableEntry, TimetableType } from '@/types';
import { formatDate } from '@/utils/date';
import { WEEKDAY_SHORT_LABELS } from '@/utils/labels';
import { formatTimeRange } from '@/utils/time';
import {
  conflictingEntryIds,
  sortEntries,
  sortEntriesByDate,
} from '../GenerateTimetablePage/generateUtils';

/** Rows per page of the entries list. */
export const ENTRY_LIST_PAGE_SIZE = 10;

export interface EntriesCardProps {
  timetableType: TimetableType;
  entries: readonly TimetableEntry[];
  /** Conflict report of the timetable; undefined while loading or when it failed. */
  conflicts: ConflictReport | undefined;
  selectedId: Id | null;
  onSelect: (entry: TimetableEntry) => void;
}

/**
 * Every entry of the timetable as a paginated, selectable list (FR-41). The weekly grid shows
 * one entry per weekday and time, so this is the way to reach papers in the second exam week
 * and entries that clash in the same slot. Examination timetables are listed by date (FR-28).
 */
export const EntriesCard = memo(function EntriesCard({
  timetableType,
  entries,
  conflicts,
  selectedId,
  onSelect,
}: EntriesCardProps) {
  const isExam = timetableType === 'EXAMINATION';
  const sorted = useMemo(
    () => (isExam ? sortEntriesByDate(entries) : sortEntries(entries)),
    [entries, isExam],
  );
  const conflicting = useMemo(
    () => (conflicts ? conflictingEntryIds(conflicts) : undefined),
    [conflicts],
  );

  // Show the page that holds the selected entry, also when it was chosen in the grid.
  const selectedIndex =
    selectedId === null ? -1 : sorted.findIndex((e) => e.entry_id === selectedId);
  const [page, setPage] = useState(1);
  const [followed, setFollowed] = useState<Id | null>(null);
  if (selectedId !== followed) {
    setFollowed(selectedId);
    if (selectedIndex >= 0) setPage(Math.floor(selectedIndex / ENTRY_LIST_PAGE_SIZE) + 1);
  }
  const lastPage = Math.max(1, Math.ceil(sorted.length / ENTRY_LIST_PAGE_SIZE));
  const current = Math.min(page, lastPage);
  const rows = sorted.slice((current - 1) * ENTRY_LIST_PAGE_SIZE, current * ENTRY_LIST_PAGE_SIZE);

  const columns = useMemo<Array<DataTableColumn<TimetableEntry>>>(
    () => [
      isExam
        ? {
            key: 'date',
            header: 'Date',
            nowrap: true,
            render: (e) => (
              <b>
                {WEEKDAY_SHORT_LABELS[e.day]} {formatDate(e.date)}
              </b>
            ),
          }
        : { key: 'day', header: 'Day', render: (e) => <b>{WEEKDAY_SHORT_LABELS[e.day]}</b> },
      {
        key: 'time',
        header: 'Time',
        nowrap: true,
        render: (e) => formatTimeRange(e.start_time, e.end_time),
      },
      {
        key: 'course',
        header: 'Course',
        render: (e) => `${e.course_code} ${e.course_title}`,
      },
      { key: 'teacher', header: 'Teacher', render: (e) => e.teacher_name },
      { key: 'room', header: 'Room', nowrap: true, render: (e) => e.room_name },
      {
        key: 'status',
        header: 'Status',
        render: (e) => {
          if (!conflicting) return <span className="review-note">Unknown</span>;
          return conflicting.has(e.entry_id) ? (
            <span className="review-status review-status--conflict">Conflict</span>
          ) : (
            <span className="review-status review-status--ok">OK</span>
          );
        },
      },
    ],
    [conflicting, isExam],
  );

  return (
    <Card
      id="timetable-entries"
      className="review-entries"
      title={isExam ? 'Examination schedule' : 'All entries'}
      subtitle={
        isExam
          ? 'Every paper by date. Select a row to open it in Edit entry.'
          : 'Every entry of the timetable. Select a row to open it in Edit entry.'
      }
    >
      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(e) => e.entry_id}
        caption={isExam ? 'Examination papers by date' : 'Timetable entries'}
        onRowClick={onSelect}
        selectedRowKey={selectedId}
        emptyMessage="This timetable has no entries."
        pagination={
          sorted.length > ENTRY_LIST_PAGE_SIZE
            ? {
                page: current,
                pageSize: ENTRY_LIST_PAGE_SIZE,
                total: sorted.length,
                onPageChange: setPage,
                itemLabel: 'entries',
              }
            : undefined
        }
      />
    </Card>
  );
});

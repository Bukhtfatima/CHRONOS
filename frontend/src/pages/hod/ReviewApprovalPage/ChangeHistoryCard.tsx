import { useState } from 'react';
import { Card } from '@/components/Card/Card';
import { DataTable, type DataTableColumn } from '@/components/DataTable/DataTable';
import {
  SegmentedControl,
  type SegmentedOption,
} from '@/components/SegmentedControl/SegmentedControl';
import { useChangeHistory } from '@/hooks/useRequests';
import type { ChangeHistory, Id } from '@/types';
import { formatRelativeDateTime } from '@/utils/date';
import { errorMessage } from '@/utils/errors';
import { ROLE_LABELS } from '@/utils/labels';
import type { HistoryScope } from '../shared/historyLink';
import { CHANGE_HISTORY_PAGE_SIZE, changeFieldText, changeValuesText } from './reviewUtils';

const COLUMNS: ReadonlyArray<DataTableColumn<ChangeHistory>> = [
  {
    key: 'when',
    header: 'When',
    nowrap: true,
    render: (row) => formatRelativeDateTime(row.changed_at),
  },
  { key: 'user', header: 'User', render: (row) => row.changed_by_name ?? '—' },
  {
    key: 'role',
    header: 'Role',
    render: (row) => (row.changed_by_role ? ROLE_LABELS[row.changed_by_role] : '—'),
  },
  { key: 'entry', header: 'Entry', render: (row) => row.description ?? '—' },
  { key: 'field', header: 'Field', render: (row) => changeFieldText(row) },
  { key: 'values', header: 'Old → New', render: (row) => changeValuesText(row) },
];

const SCOPE_OPTIONS: ReadonlyArray<SegmentedOption<HistoryScope>> = [
  { value: 'timetable', label: 'This timetable' },
  { value: 'all', label: 'All timetables' },
];

export interface ChangeHistoryCardProps {
  /** Timetable open on the page. Without it the card shows the whole department history. */
  timetableId?: Id;
  /** Scope shown first when a timetable is open ("all" from "View full change history"). */
  initialScope?: HistoryScope;
}

/** "Change history" card (FR-66 – FR-69): who changed what, with server-side pagination. */
export function ChangeHistoryCard({
  timetableId,
  initialScope = 'timetable',
}: ChangeHistoryCardProps) {
  const [page, setPage] = useState(1);
  const [scope, setScope] = useState<HistoryScope>(initialScope);
  const allTimetables = timetableId === undefined || scope === 'all';
  const query = useChangeHistory({
    page,
    page_size: CHANGE_HISTORY_PAGE_SIZE,
    ...(allTimetables ? {} : { timetable_id: timetableId }),
  });
  const total = query.data?.total ?? 0;

  const changeScope = (next: HistoryScope) => {
    setScope(next);
    setPage(1);
  };

  return (
    <Card
      id="change-history"
      className="review-history"
      title="Change history"
      subtitle={allTimetables ? 'All timetables of the department' : undefined}
      actions={
        timetableId === undefined ? undefined : (
          <SegmentedControl
            label="Show changes of"
            options={SCOPE_OPTIONS}
            value={scope}
            onChange={changeScope}
          />
        )
      }
    >
      <DataTable
        columns={COLUMNS}
        rows={query.data?.items ?? []}
        getRowKey={(row) => row.change_id}
        caption={
          allTimetables ? 'Change history of all timetables' : 'Change history of this timetable'
        }
        isLoading={query.isPending}
        isError={query.isError}
        errorMessage={query.isError ? errorMessage(query.error) : undefined}
        onRetry={() => void query.refetch()}
        emptyMessage="No changes recorded yet."
        pagination={
          total > 0
            ? {
                page,
                pageSize: CHANGE_HISTORY_PAGE_SIZE,
                total,
                onPageChange: setPage,
                itemLabel: 'changes',
              }
            : undefined
        }
      />
    </Card>
  );
}

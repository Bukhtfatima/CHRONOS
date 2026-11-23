import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Card } from '@/components/Card/Card';
import { DataTable, type DataTableColumn } from '@/components/DataTable/DataTable';
import { useImportHistory } from '@/hooks/useImports';
import type { ImportHistory } from '@/types';
import { cn } from '@/utils/cn';
import { formatRelativeDateTime } from '@/utils/date';
import { IMPORT_STATUS_LABELS } from '@/utils/labels';
import { HISTORY_PAGE_SIZE, IMPORT_HISTORY_ANCHOR, IMPORT_STATUS_CLASS } from './importFlow';

const HISTORY_COLUMNS: ReadonlyArray<DataTableColumn<ImportHistory>> = [
  { key: 'file', header: 'File', render: (h) => <b>{h.file_name}</b> },
  { key: 'by', header: 'Uploaded by', render: (h) => h.uploaded_by_name ?? '–' },
  {
    key: 'date',
    header: 'Date',
    nowrap: true,
    render: (h) => (h.uploaded_at ? formatRelativeDateTime(h.uploaded_at) : '–'),
  },
  {
    key: 'status',
    header: 'Status',
    nowrap: true,
    render: (h) => (
      <span className={cn('xi-status', IMPORT_STATUS_CLASS[h.status])}>
        {IMPORT_STATUS_LABELS[h.status]}
      </span>
    ),
  },
  { key: 'total', header: 'Total', render: (h) => h.total_rows },
  { key: 'saved', header: 'Saved', render: (h) => h.successful_rows },
  { key: 'failed', header: 'Failed', render: (h) => h.failed_rows },
];

const historyKey = (h: ImportHistory) => h.import_id;

/** "Import history" card (FR-22), paginated on the server. */
export function ImportHistoryCard() {
  const [page, setPage] = useState(1);
  const params = useMemo(() => ({ page, page_size: HISTORY_PAGE_SIZE }), [page]);
  const history = useImportHistory(params);
  const { hash } = useLocation();
  const data = history.data;

  // The "View import history" link on Academic Data opens /admin/import#import-history.
  useEffect(() => {
    if (hash !== `#${IMPORT_HISTORY_ANCHOR}`) return;
    const card = document.getElementById(IMPORT_HISTORY_ANCHOR);
    if (card && typeof card.scrollIntoView === 'function') {
      card.scrollIntoView({ block: 'start' });
    }
  }, [hash]);

  return (
    <Card id={IMPORT_HISTORY_ANCHOR} title="Import history" className="xi-history">
      <DataTable
        className="xi-history__table"
        caption="Import history"
        columns={HISTORY_COLUMNS}
        rows={data?.items ?? []}
        getRowKey={historyKey}
        isLoading={!data && history.isPending}
        isError={!data && history.isError}
        errorMessage="The import history could not be loaded."
        onRetry={() => void history.refetch()}
        emptyMessage="No files have been imported yet."
        pagination={
          data && data.total > 0
            ? {
                page: data.page,
                pageSize: data.page_size,
                total: data.total,
                onPageChange: setPage,
                itemLabel: 'imports',
              }
            : undefined
        }
      />
    </Card>
  );
}

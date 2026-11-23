import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/Button/Button';
import { Card } from '@/components/Card/Card';
import { DataTable, type DataTableColumn } from '@/components/DataTable/DataTable';
import { TimetableStatusPill } from '@/components/Pill/Pill';
import { useToast } from '@/components/Toast/useToast';
import { useExportTimetable, useTimetables } from '@/hooks/useTimetables';
import { reviewPath } from '@/routes/paths';
import type { ExportFormat, Id, Timetable } from '@/types';
import { formatRelativeDateTime } from '@/utils/date';
import { errorMessage } from '@/utils/errors';
import { timetableName } from '@/utils/timetables';
import { byNewest, exportFileName } from '../DashboardPage/dashboardData';

/** Rows per page of the versions list. */
export const VERSIONS_PAGE_SIZE = 8;

const FORMAT_LABELS: Record<ExportFormat, string> = { xlsx: 'Excel', pdf: 'PDF' };

export interface TimetableVersionsCardProps {
  /** The timetable open on the page, marked instead of linked. */
  currentId?: Id;
}

/**
 * Every timetable version of the department (FR-59): open any version for review, or
 * download exactly that version as Excel or PDF. Includes rejected and older published ones.
 */
export function TimetableVersionsCard({ currentId }: TimetableVersionsCardProps) {
  const list = useTimetables();
  const toast = useToast();
  const exporter = useExportTimetable();
  const [page, setPage] = useState(1);

  const sorted = useMemo(() => [...(list.data ?? [])].sort(byNewest), [list.data]);
  const rows = sorted.slice((page - 1) * VERSIONS_PAGE_SIZE, page * VERSIONS_PAGE_SIZE);
  const busy = exporter.isPending ? exporter.variables : undefined;
  const { mutate: runExport, isPending: exporting } = exporter;

  const columns = useMemo<Array<DataTableColumn<Timetable>>>(() => {
    const download = (timetable: Timetable, format: ExportFormat) => {
      const name = timetableName(timetable);
      runExport(
        { id: timetable.timetable_id, format, fileName: exportFileName(timetable, format) },
        {
          onSuccess: () =>
            toast.show({
              tone: 'success',
              title: `${FORMAT_LABELS[format]} file downloaded`,
              message: name,
            }),
          onError: (error) =>
            toast.show({
              tone: 'error',
              title: `The ${FORMAT_LABELS[format]} file could not be downloaded.`,
              message: errorMessage(error),
            }),
        },
      );
    };

    return [
      {
        key: 'name',
        header: 'Timetable',
        render: (t) => <b>{timetableName(t)}</b>,
      },
      { key: 'semester', header: 'Semester', render: (t) => t.semester },
      { key: 'status', header: 'Status', render: (t) => <TimetableStatusPill status={t.status} /> },
      {
        key: 'created',
        header: 'Created',
        nowrap: true,
        render: (t) => (t.created_at ? formatRelativeDateTime(t.created_at) : '—'),
      },
      {
        key: 'actions',
        header: 'Actions',
        srOnlyHeader: true,
        nowrap: true,
        render: (t) => {
          const name = timetableName(t);
          return (
            <span className="review-versions__actions">
              {t.timetable_id === currentId ? (
                <span className="review-note" aria-current="page">
                  Open now
                </span>
              ) : (
                <Link
                  to={reviewPath(t.timetable_id)}
                  className="review-link"
                  aria-label={`Open ${name}`}
                >
                  Open
                </Link>
              )}
              {(['xlsx', 'pdf'] as const).map((format) => (
                <Button
                  key={format}
                  size="sm"
                  icon="down"
                  aria-label={`Download ${name} as ${FORMAT_LABELS[format]}`}
                  loading={busy?.id === t.timetable_id && busy.format === format}
                  disabled={exporting}
                  onClick={() => download(t, format)}
                >
                  {FORMAT_LABELS[format]}
                </Button>
              ))}
            </span>
          );
        },
      },
    ];
  }, [busy, currentId, exporting, runExport, toast]);

  return (
    <Card
      id="timetable-versions"
      className="review-versions"
      title="All timetable versions"
      subtitle="Open any version to review it, or download that exact version."
    >
      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(t) => t.timetable_id}
        caption="All timetable versions"
        isLoading={list.isPending}
        isError={list.isError}
        errorMessage={list.isError ? errorMessage(list.error) : undefined}
        onRetry={() => void list.refetch()}
        emptyMessage="No timetables have been generated yet."
        pagination={
          sorted.length > VERSIONS_PAGE_SIZE
            ? {
                page,
                pageSize: VERSIONS_PAGE_SIZE,
                total: sorted.length,
                onPageChange: setPage,
                itemLabel: 'versions',
              }
            : undefined
        }
      />
    </Card>
  );
}

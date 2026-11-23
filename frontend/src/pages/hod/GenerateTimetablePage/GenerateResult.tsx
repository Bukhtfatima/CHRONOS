import { useId, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/Button/Button';
import { DataTable, type DataTableColumn } from '@/components/DataTable/DataTable';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Icon } from '@/components/Icon/Icon';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import { Pill } from '@/components/Pill/Pill';
import { useToast } from '@/components/Toast/useToast';
import { useExportTimetable, useSubmitForReview } from '@/hooks/useTimetables';
import { reviewPath } from '@/routes/paths';
import type {
  Conflict,
  ConflictReport,
  ExportFormat,
  Id,
  Timetable,
  TimetableEntry,
} from '@/types';
import { formatDate } from '@/utils/date';
import { errorMessage } from '@/utils/errors';
import { TIMETABLE_STATUS_LABELS, WEEKDAY_SHORT_LABELS } from '@/utils/labels';
import { formatTimeRange } from '@/utils/time';
import { ShowMoreList } from '../shared/ShowMoreList';
import {
  CONFLICT_PILLS,
  ENTRIES_PAGE_SIZE,
  conflictCount,
  conflictingEntryIds,
  exportFileName,
  pluralConflicts,
  resultSubtitle,
  resultTitle,
  sortEntries,
  sortEntriesByDate,
  versionPill,
} from './generateUtils';

const EXPORT_LABELS: Record<ExportFormat, string> = { xlsx: 'Excel', pdf: 'PDF' };

const conflictKey = (conflict: Conflict, index: number) =>
  `${conflict.conflict_type}-${conflict.entry_ids.join('-')}-${index}`;
const conflictText = (conflict: Conflict) => conflict.description;

/** State of the conflict check when the report itself is not available. */
export interface ConflictCheckState {
  isError: boolean;
  error: unknown;
  retry: () => void;
}

export interface GenerateResultProps {
  timetable: Timetable;
  entries: readonly TimetableEntry[];
  /** Conflict report; undefined while it loads or when it failed (see `conflictCheck`). */
  conflicts: ConflictReport | undefined;
  /** Loading/error state of the conflict check, used while `conflicts` is undefined. */
  conflictCheck?: ConflictCheckState;
  departmentName: string | undefined;
}

/** Right-hand card body once a draft exists: summary, downloads, conflict check and entries. */
export function GenerateResult({
  timetable,
  entries,
  conflicts,
  conflictCheck,
  departmentName,
}: GenerateResultProps) {
  const toast = useToast();
  const navigate = useNavigate();
  const exportTimetable = useExportTimetable();
  const submitForReview = useSubmitForReview();
  const [page, setPage] = useState(1);
  const sendHintId = useId();

  const id = timetable.timetable_id;
  const isDraft = timetable.status === 'DRAFT';
  const isExam = timetable.timetable_type === 'EXAMINATION';
  const pill = versionPill(timetable);

  // Examination papers are listed by date (FR-28); classes by weekday.
  const sorted = useMemo(
    () => (isExam ? sortEntriesByDate(entries) : sortEntries(entries)),
    [entries, isExam],
  );
  const pageRows = useMemo(
    () => sorted.slice((page - 1) * ENTRIES_PAGE_SIZE, page * ENTRIES_PAGE_SIZE),
    [sorted, page],
  );
  const conflicting = useMemo(
    () => (conflicts ? conflictingEntryIds(conflicts) : undefined),
    [conflicts],
  );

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
        render: (e) => (
          <b>
            {e.course_code} {e.course_title}
          </b>
        ),
      },
      { key: 'teacher', header: 'Teacher', render: (e) => e.teacher_name },
      { key: 'room', header: 'Room', nowrap: true, render: (e) => e.room_name },
      {
        key: 'status',
        header: 'Status',
        render: (e) => {
          if (!conflicting) return <span className="gen-status gen-status--unknown">Unknown</span>;
          return conflicting.has(e.entry_id) ? (
            <span className="gen-status gen-status--conflict">Conflict</span>
          ) : (
            <span className="gen-status gen-status--ok">OK</span>
          );
        },
      },
    ],
    [conflicting, isExam],
  );

  const download = (format: ExportFormat) =>
    exportTimetable.mutate(
      { id, format, fileName: exportFileName(timetable, format) },
      {
        onSuccess: () =>
          toast.show({ tone: 'success', title: `${EXPORT_LABELS[format]} file downloaded` }),
        onError: (error) =>
          toast.show({
            tone: 'error',
            title: `${EXPORT_LABELS[format]} download failed`,
            message: errorMessage(error),
          }),
      },
    );

  const sendToReview = (timetableId: Id) =>
    submitForReview.mutate(timetableId, {
      onSuccess: () => {
        toast.show({
          tone: 'success',
          title: 'Sent to review',
          message: `Draft v${timetable.version} is waiting for your decision.`,
        });
        navigate(reviewPath(timetableId));
      },
      onError: (error) =>
        toast.show({
          tone: 'error',
          title: 'Could not send to review',
          message: errorMessage(error),
        }),
    });

  const exporting = (format: ExportFormat) =>
    exportTimetable.isPending && exportTimetable.variables?.format === format;

  let conflictSection;
  if (!conflicts) {
    conflictSection = conflictCheck?.isError ? (
      <ErrorState
        className="gen-result__check-error"
        title="The conflict check could not be loaded."
        message="The entries are shown, but their conflict status is unknown. Please try again."
        error={conflictCheck.error}
        onRetry={conflictCheck.retry}
      />
    ) : (
      <LoadingSpinner label="Checking for conflicts…" />
    );
  } else {
    const total = conflicts.conflicts.length;
    conflictSection =
      total === 0 ? (
        <div className="gen-outcome gen-outcome--ok">
          <Icon name="check" className="gen-outcome__icon" />
          <div>
            <b>No conflicts found.</b> Every entry passed student, teacher, classroom, time-slot and
            capacity checks.
          </div>
        </div>
      ) : (
        <div className="gen-outcome gen-outcome--error">
          <Icon name="warn" className="gen-outcome__icon" />
          <div>
            <b>
              {total} unresolved {total === 1 ? 'conflict' : 'conflicts'}
            </b>
            <ShowMoreList
              className="gen-outcome__list"
              items={conflicts.conflicts}
              getKey={conflictKey}
              renderItem={conflictText}
              itemLabel="conflicts"
            />
            <p>
              Fix the settings or academic data and generate again, or edit entries on the review
              page.
            </p>
          </div>
        </div>
      );
  }

  return (
    <>
      <div className="gen-result__header">
        <div className="gen-result__title-row">
          <h2 className="gen-result__title">{resultTitle(timetable.timetable_type)}</h2>
          <Pill tone={pill.tone}>{pill.text}</Pill>
        </div>
        <p className="gen-result__sub">{resultSubtitle(timetable, departmentName, entries)}</p>
      </div>

      <div className="gen-result__actions">
        {(['xlsx', 'pdf'] as const).map((format) => (
          <Button
            key={format}
            icon="down"
            loading={exporting(format)}
            disabled={exportTimetable.isPending}
            onClick={() => download(format)}
          >
            {EXPORT_LABELS[format]}
          </Button>
        ))}
        <Button
          variant="primary"
          disabled={!isDraft}
          aria-describedby={isDraft ? undefined : sendHintId}
          loading={submitForReview.isPending}
          loadingText="Sending…"
          onClick={() => sendToReview(id)}
        >
          Send to review
        </Button>
      </div>
      {!isDraft && (
        <p id={sendHintId} className="gen-result__hint">
          Only a draft can be sent to review. This version is{' '}
          {TIMETABLE_STATUS_LABELS[timetable.status].toLowerCase()}.
        </p>
      )}

      {conflicts && (
        <ul className="gen-result__pills" aria-label="Conflict check">
          {CONFLICT_PILLS.map(({ type, label }) => {
            const count = conflictCount(conflicts, type);
            return (
              <li key={type}>
                <Pill tone={count === 0 ? 'green' : 'red'}>
                  {label} · {pluralConflicts(count)}
                </Pill>
              </li>
            );
          })}
        </ul>
      )}

      <DataTable
        columns={columns}
        rows={pageRows}
        getRowKey={(e) => e.entry_id}
        caption={`${resultTitle(timetable.timetable_type)} entries`}
        emptyMessage="This draft has no entries. Check the academic data and generate again."
        pagination={
          sorted.length > 0
            ? {
                page,
                pageSize: ENTRIES_PAGE_SIZE,
                total: sorted.length,
                onPageChange: setPage,
                itemLabel: 'entries',
              }
            : undefined
        }
      />

      <p className="gen-result__note">
        Select any row on the review page to edit that single entry without regenerating the
        timetable.
      </p>

      {conflictSection}
    </>
  );
}

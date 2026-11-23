import { useMemo, useState } from 'react';
import { Button } from '@/components/Button/Button';
import { Card } from '@/components/Card/Card';
import { DataTable, type DataTableColumn } from '@/components/DataTable/DataTable';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { Icon } from '@/components/Icon/Icon';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import type { ImportRowError, ImportValidationResult } from '@/types';
import {
  ROWS_TO_FIX_PAGE_SIZE,
  importButtonLabel,
  pluralRows,
  skippedRowsNote,
  validPercent,
  validShareLabel,
  type ImportPhase,
} from './importFlow';

export interface ValidationSummaryCardProps {
  phase: ImportPhase;
  result: ImportValidationResult | null;
  isImporting: boolean;
  onImport: () => void;
  onUploadCorrected: () => void;
}

const ERROR_COLUMNS: ReadonlyArray<DataTableColumn<ImportRowError>> = [
  { key: 'row', header: 'Row', width: '70px', render: (e) => e.row },
  { key: 'sheet', header: 'Sheet', render: (e) => e.sheet },
  { key: 'column', header: 'Column', nowrap: true, render: (e) => e.column },
  { key: 'problem', header: 'Problem', render: (e) => e.problem },
];

const errorKey = (e: ImportRowError) => `${e.sheet}|${e.row}|${e.column}|${e.problem}`;

/** "3 · Validation summary": counts, valid share, rows to fix and the import buttons. */
export function ValidationSummaryCard({
  phase,
  result,
  isImporting,
  onImport,
  onUploadCorrected,
}: ValidationSummaryCardProps) {
  let body;
  if (result && (phase === 'validated' || phase === 'imported')) {
    body = (
      <SummaryBody
        key={result.import_id}
        result={result}
        imported={phase === 'imported'}
        isImporting={isImporting}
        onImport={onImport}
        onUploadCorrected={onUploadCorrected}
      />
    );
  } else if (phase === 'uploading') {
    body = <LoadingSpinner label="Checking every row…" showLabel />;
  } else {
    body = (
      <EmptyState
        compact
        icon="file"
        title="Upload a file to see the validation summary."
        className="xi-summary__empty"
      />
    );
  }

  return (
    <Card
      title="3 · Validation summary"
      className="xi-summary"
      aria-busy={phase === 'uploading' || undefined}
    >
      {body}
    </Card>
  );
}

interface SummaryBodyProps {
  result: ImportValidationResult;
  imported: boolean;
  isImporting: boolean;
  onImport: () => void;
  onUploadCorrected: () => void;
}

function SummaryBody({
  result,
  imported,
  isImporting,
  onImport,
  onUploadCorrected,
}: SummaryBodyProps) {
  const [page, setPage] = useState(1);
  const { total_rows: total, valid_rows: valid, invalid_rows: invalid, errors } = result;
  const paginate = errors.length > ROWS_TO_FIX_PAGE_SIZE;
  const pageRows = useMemo(
    () =>
      paginate
        ? errors.slice((page - 1) * ROWS_TO_FIX_PAGE_SIZE, page * ROWS_TO_FIX_PAGE_SIZE)
        : errors,
    [errors, page, paginate],
  );
  const share = validPercent(valid, total);

  return (
    <>
      <div className="xi-boxes" role="group" aria-label="Row counts">
        <CountBox value={total} label="Total rows" tone="total" />
        <CountBox value={valid} label="Valid rows" tone="valid" />
        <CountBox value={invalid} label="Invalid rows" tone="invalid" />
      </div>
      <div className="xi-bar xi-bar--valid" role="img" aria-label={validShareLabel(valid, total)}>
        <div className="xi-bar__fill" style={{ width: `${share}%` }} />
      </div>

      {errors.length > 0 ? (
        <>
          <b className="xi-summary__label">Rows to fix</b>
          <DataTable
            className="xi-summary__table"
            caption="Rows to fix"
            columns={ERROR_COLUMNS}
            rows={pageRows}
            getRowKey={errorKey}
            pagination={
              paginate
                ? {
                    page,
                    pageSize: ROWS_TO_FIX_PAGE_SIZE,
                    total: errors.length,
                    onPageChange: setPage,
                    itemLabel: 'rows',
                  }
                : undefined
            }
          />
        </>
      ) : (
        invalid === 0 && (
          <p className="xi-summary__all-valid">
            <Icon name="tick" className="xi-summary__all-valid-icon" />
            All rows are valid.
          </p>
        )
      )}

      {imported && (
        <div className="xi-imported" role="status">
          <Icon name="check" className="xi-imported__icon" />
          <span>
            <b>{pluralRows(valid)} imported.</b> The data is saved and ready for timetable
            generation.
          </span>
        </div>
      )}

      <div className="xi-summary__actions">
        <Button
          variant="primary"
          loading={isImporting}
          loadingText="Importing…"
          disabled={valid === 0 || imported}
          onClick={onImport}
        >
          {imported ? 'Imported' : importButtonLabel(valid)}
        </Button>
        <Button variant="secondary" disabled={isImporting} onClick={onUploadCorrected}>
          Upload corrected file
        </Button>
      </div>
      {invalid > 0 && <p className="xi-summary__note">{skippedRowsNote(invalid)}</p>}
    </>
  );
}

interface CountBoxProps {
  value: number;
  label: string;
  tone: 'total' | 'valid' | 'invalid';
}

function CountBox({ value, label, tone }: CountBoxProps) {
  return (
    <div className={`xi-box xi-box--${tone}`}>
      <div className="xi-box__value">{value}</div>
      <div className="xi-box__label">{label}</div>
    </div>
  );
}

import {
  memo,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { cn } from '@/utils/cn';
import { Button } from '../Button/Button';
import { Pagination, type PaginationProps } from './Pagination';
import './DataTable.css';

/** Generic message for failed loads. Never show raw server errors to users. */
export const DEFAULT_TABLE_ERROR_MESSAGE = 'Something went wrong while loading this data.';
export const DEFAULT_TABLE_EMPTY_MESSAGE = 'No records found.';

type ColumnAlign = 'left' | 'right' | 'center';

/** One column of a DataTable. */
export interface DataTableColumn<T> {
  /** Unique key for the column. */
  key: string;
  /** Header content. Keep it short; it is shown in upper case. */
  header: ReactNode;
  /** Renders the cell for a row. Return plain text or elements (never HTML strings). */
  render: (row: T, index: number) => ReactNode;
  /** CSS width of the column, e.g. "120px" or "20%". */
  width?: string;
  /** Text alignment of header and cells. Defaults to left. */
  align?: ColumnAlign;
  /** Prevents wrapping, e.g. for time ranges and room names. */
  nowrap?: boolean;
  /** Keeps the header for screen readers but hides it visually (e.g. "Actions"). */
  srOnlyHeader?: boolean;
}

export interface DataTableProps<T> {
  /** Column definitions. */
  columns: ReadonlyArray<DataTableColumn<T>>;
  /** Rows of the current page only (pagination is server-side). */
  rows: readonly T[];
  /** Stable key for a row, usually its id. */
  getRowKey: (row: T) => string | number;
  /** Visually hidden caption describing the table for screen readers. */
  caption: string;
  /** Shows a single "Loading…" row. */
  isLoading?: boolean;
  /** Shows a single error row. */
  isError?: boolean;
  /** User-safe error text. Defaults to a generic message. */
  errorMessage?: string;
  /** When given, the error row shows a "Try again" button. */
  onRetry?: () => void;
  /** Content shown when there are no rows. Defaults to "No records found.". */
  emptyMessage?: ReactNode;
  /** Makes rows focusable and clickable (Enter / Space activate them). */
  onRowClick?: (row: T) => void;
  /** Key of the selected row (see getRowKey). */
  selectedRowKey?: string | number | null;
  /** Muted note in a last row spanning all columns, e.g. "Showing 8 of 18 entries". */
  footerNote?: ReactNode;
  /** Server-side pagination shown below the table. */
  pagination?: Omit<PaginationProps, 'className'>;
  /** Extra class on the outer wrapper. */
  className?: string;
}

const INTERACTIVE_SELECTOR = 'a, button, input, select, textarea, label, [role="button"]';

/** True when the event started on a control inside the row (e.g. an Edit button). */
function fromNestedControl(event: MouseEvent | KeyboardEvent): boolean {
  const row = event.currentTarget;
  if (!(event.target instanceof Element)) return false;
  const control = event.target.closest(INTERACTIVE_SELECTOR);
  // Only controls inside this row count (the table itself may sit inside a <label> or link).
  return Boolean(control && control !== row && row.contains(control));
}

function cellStyle(width: string | undefined, align: ColumnAlign | undefined) {
  if (!width && !align) return undefined;
  const style: CSSProperties = {};
  if (width) style.width = width;
  if (align) style.textAlign = align;
  return style;
}

function DataTableInner<T>({
  columns,
  rows,
  getRowKey,
  caption,
  isLoading = false,
  isError = false,
  errorMessage = DEFAULT_TABLE_ERROR_MESSAGE,
  onRetry,
  emptyMessage = DEFAULT_TABLE_EMPTY_MESSAGE,
  onRowClick,
  selectedRowKey,
  footerNote,
  pagination,
  className,
}: DataTableProps<T>) {
  const colSpan = Math.max(1, columns.length);

  let body: ReactNode;
  if (isLoading) {
    body = (
      <tr className="dt__state-row" aria-busy="true">
        <td colSpan={colSpan} className="dt__state">
          <span role="status">Loading…</span>
        </td>
      </tr>
    );
  } else if (isError) {
    body = (
      <tr className="dt__state-row">
        <td colSpan={colSpan} className="dt__state dt__state--error">
          <span role="alert">{errorMessage}</span>
          {onRetry && (
            <Button size="sm" variant="secondary" className="dt__retry" onClick={onRetry}>
              Try again
            </Button>
          )}
        </td>
      </tr>
    );
  } else if (rows.length === 0) {
    body = (
      <tr className="dt__state-row">
        <td colSpan={colSpan} className="dt__state">
          {emptyMessage}
        </td>
      </tr>
    );
  } else {
    body = rows.map((row, index) => {
      const key = getRowKey(row);
      const selected = selectedRowKey !== undefined && selectedRowKey === key;
      return (
        <tr
          key={key}
          className={
            cn(onRowClick && 'dt__row--clickable', selected && 'dt__row--selected') || undefined
          }
          tabIndex={onRowClick ? 0 : undefined}
          aria-selected={onRowClick ? selected : undefined}
          onClick={
            onRowClick
              ? (event) => {
                  if (!fromNestedControl(event)) onRowClick(row);
                }
              : undefined
          }
          onKeyDown={
            onRowClick
              ? (event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onRowClick(row);
                  }
                }
              : undefined
          }
        >
          {columns.map((column) => (
            <td
              key={column.key}
              className={column.nowrap ? 'dt__nowrap' : undefined}
              style={cellStyle(undefined, column.align)}
            >
              {column.render(row, index)}
            </td>
          ))}
        </tr>
      );
    });
  }

  // `footerNote={cond && 'text'}` may pass false or '': do not render an empty footer row.
  const hasFooterNote =
    footerNote !== undefined && footerNote !== null && footerNote !== false && footerNote !== '';
  const showFooter = hasFooterNote && !isLoading && !isError;

  return (
    <div className={cn('dt', className)}>
      <div className="dt__box">
        <div className="dt__scroll">
          <table className={cn('dt__table', showFooter && 'dt__table--footer')}>
            <caption className="sr-only">{caption}</caption>
            <thead>
              <tr>
                {columns.map((column) => (
                  <th
                    key={column.key}
                    scope="col"
                    className={column.nowrap ? 'dt__nowrap' : undefined}
                    style={cellStyle(column.width, column.align)}
                  >
                    {column.srOnlyHeader ? (
                      <span className="sr-only">{column.header}</span>
                    ) : (
                      column.header
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>{body}</tbody>
            {showFooter && (
              <tfoot>
                <tr>
                  <td colSpan={colSpan} className="dt__footer">
                    {footerNote}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
      {pagination && <Pagination {...pagination} />}
    </div>
  );
}

/**
 * Generic table matching `.tbox` + `table.t` in docs/chronos.html.
 * Renders only the rows it is given; use `pagination` for long lists (server-side paging).
 */
export const DataTable = memo(DataTableInner) as typeof DataTableInner;

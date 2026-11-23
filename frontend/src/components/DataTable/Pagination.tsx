import { memo, useEffect, useRef } from 'react';
import { cn } from '@/utils/cn';
import { Button } from '../Button/Button';
import { clampPage, getPageCount, getPageSummary } from './paginationUtils';
import './Pagination.css';

export interface PaginationProps {
  /** Current page, 1-based. */
  page: number;
  /** Rows per page. */
  pageSize: number;
  /** Total number of rows on the server. */
  total: number;
  /** Called with the new 1-based page number. */
  onPageChange: (page: number) => void;
  /** Plural noun used in the summary, e.g. "students". Defaults to "entries". */
  itemLabel?: string;
  /** Extra class on the wrapper. */
  className?: string;
}

/**
 * Pager shown below long tables: "Showing 1–5 of 120 students" on the left,
 * Previous / Next on the right (as on the Academic Data page in chronos.html).
 * Pagination is server-side: this component only reports the requested page.
 */
export const Pagination = memo(function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  itemLabel = 'entries',
  className,
}: PaginationProps) {
  const pageCount = getPageCount(total, pageSize);
  const current = clampPage(page, pageCount);
  const isFirst = current <= 1;
  const isLast = current >= pageCount;

  // A button that becomes disabled drops keyboard focus to <body>. When the user pages to the
  // first or last page with the keyboard, move focus to the other button instead.
  const prevRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const pressedRef = useRef<'prev' | 'next' | null>(null);
  useEffect(() => {
    const pressed = pressedRef.current;
    pressedRef.current = null;
    const lostFocus = (button: HTMLButtonElement | null) =>
      document.activeElement === button || document.activeElement === document.body;
    if (pressed === 'next' && isLast && lostFocus(nextRef.current)) prevRef.current?.focus();
    if (pressed === 'prev' && isFirst && lostFocus(prevRef.current)) nextRef.current?.focus();
  }, [isFirst, isLast]);

  return (
    <div className={cn('pager', className)}>
      <span className="pager__summary" aria-live="polite" aria-atomic="true">
        {getPageSummary(current, pageSize, total, itemLabel)}
      </span>
      <nav className="pager__nav" aria-label="Pagination">
        <Button
          ref={prevRef}
          variant="secondary"
          disabled={isFirst}
          onClick={() => {
            pressedRef.current = 'prev';
            onPageChange(current - 1);
          }}
        >
          Previous
        </Button>
        <Button
          ref={nextRef}
          variant="secondary"
          disabled={isLast}
          onClick={() => {
            pressedRef.current = 'next';
            onPageChange(current + 1);
          }}
        >
          Next
        </Button>
      </nav>
    </div>
  );
});

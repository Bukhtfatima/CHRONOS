/** Pure helpers for <Pagination/>. Kept outside the .tsx so Fast Refresh stays happy. */

/** Number of pages for a total (always at least 1, so "page 1 of 1" is valid for an empty list). */
export function getPageCount(total: number, pageSize: number): number {
  if (!Number.isFinite(total) || total <= 0) return 1;
  if (!Number.isFinite(pageSize) || pageSize <= 0) return 1;
  return Math.ceil(total / pageSize);
}

/** Clamps a 1-based page number into the valid range. */
export function clampPage(page: number, pageCount: number): number {
  if (!Number.isFinite(page)) return 1;
  return Math.min(Math.max(1, Math.floor(page)), Math.max(1, pageCount));
}

/**
 * Summary text shown next to the pager, with an en dash as in the designs:
 * getPageSummary(1, 5, 120, 'students') -> "Showing 1–5 of 120 students".
 */
export function getPageSummary(
  page: number,
  pageSize: number,
  total: number,
  itemLabel = 'entries',
): string {
  const safeTotal = Number.isFinite(total) && total > 0 ? Math.floor(total) : 0;
  if (safeTotal === 0) return `Showing 0 of 0 ${itemLabel}`;
  const size = Number.isFinite(pageSize) && pageSize > 0 ? Math.floor(pageSize) : safeTotal;
  const current = clampPage(page, getPageCount(safeTotal, size));
  const from = (current - 1) * size + 1;
  const to = Math.min(current * size, safeTotal);
  // "Showing 11 of 11" would read as "11 items shown", so only a 1-item list drops the range.
  const range = safeTotal === 1 ? '1' : `${from}–${to}`;
  return `Showing ${range} of ${safeTotal} ${itemLabel}`;
}

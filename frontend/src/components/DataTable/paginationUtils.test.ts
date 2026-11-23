import { describe, expect, it } from 'vitest';
import { clampPage, getPageCount, getPageSummary } from './paginationUtils';

describe('paginationUtils', () => {
  it('counts pages, with at least one page', () => {
    expect(getPageCount(120, 5)).toBe(24);
    expect(getPageCount(121, 5)).toBe(25);
    expect(getPageCount(0, 5)).toBe(1);
    expect(getPageCount(10, 0)).toBe(1);
  });

  it('clamps pages into range', () => {
    expect(clampPage(0, 5)).toBe(1);
    expect(clampPage(7, 5)).toBe(5);
    expect(clampPage(3, 5)).toBe(3);
    expect(clampPage(Number.NaN, 5)).toBe(1);
  });

  it('builds the summary with an en dash', () => {
    expect(getPageSummary(1, 5, 120, 'students')).toBe('Showing 1–5 of 120 students');
    expect(getPageSummary(24, 5, 120, 'students')).toBe('Showing 116–120 of 120 students');
    expect(getPageSummary(1, 10, 0, 'students')).toBe('Showing 0 of 0 students');
    expect(getPageSummary(2, 10, 11)).toBe('Showing 11–11 of 11 entries');
    expect(getPageSummary(1, 10, 1)).toBe('Showing 1 of 1 entries');
    // Out-of-range pages and invalid page sizes are handled safely.
    expect(getPageSummary(99, 10, 25)).toBe('Showing 21–25 of 25 entries');
    expect(getPageSummary(1, 0, 7)).toBe('Showing 1–7 of 7 entries');
    expect(getPageSummary(1, 10, -3)).toBe('Showing 0 of 0 entries');
  });
});

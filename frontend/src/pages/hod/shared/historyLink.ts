import { PATHS } from '@/routes/paths';

/** Which change history the Review page shows: the open timetable's or the department's. */
export type HistoryScope = 'timetable' | 'all';

/** Query parameter that opens the Review page with the whole department history (FR-69). */
export const HISTORY_SCOPE_PARAM = 'history';

/** Reads ?history=all. Anything else means the open timetable's history. */
export function parseHistoryScope(value: string | null): HistoryScope {
  return value === 'all' ? 'all' : 'timetable';
}

/** "View full change history": the Review page scrolled to the department-wide history. */
export function fullHistoryPath(): string {
  return `${PATHS.departmentHead.review}?${HISTORY_SCOPE_PARAM}=all#change-history`;
}

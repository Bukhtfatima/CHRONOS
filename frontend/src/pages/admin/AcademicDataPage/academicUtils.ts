import type { ResourceName } from '@/hooks/useAcademicData';
import { PATHS } from '@/routes/paths';
import type { Course, Department, Id, ImportHistory, RoomType, Teacher } from '@/types';
import { formatRelativeDateTime } from '@/utils/date';
import { actionErrorMessage } from '@/utils/errors';
import { DUPLICATE_ID_MESSAGE } from './schemas';

/** The tabs of the Academic Data page, in design order. Each one is an API resource. */
export const TAB_IDS = [
  'students',
  'teachers',
  'courses',
  'enrollments',
  'departments',
  'sessions',
  'rooms',
  'availability',
] as const satisfies readonly ResourceName[];
export type TabId = (typeof TAB_IDS)[number];

export const DEFAULT_TAB: TabId = 'students';
/** URL search parameter that keeps the open tab (?tab=teachers). */
export const TAB_PARAM = 'tab';

/** Rows per table page (the design shows 5; 10 is easier to work with). */
export const PAGE_SIZE = 10;
/** Search waits this long after the last key press before it is sent (300 ms). */
export const SEARCH_DEBOUNCE_MS = 300;
/** Only the total is needed for the tab count bubbles. */
export const COUNT_PARAMS = { page: 1, page_size: 1 } as const;
/** Small lists used for names in tables and options in forms (same key as other pages). */
export const LOOKUP_LIST_PARAMS = { page: 1, page_size: 100 } as const;
/** Banner: only the latest import is needed. */
export const LAST_IMPORT_PARAMS = { page: 1, page_size: 1 } as const;

/** id of the single tab panel, referenced by every tab (aria-controls). */
export const TAB_PANEL_ID = 'academic-data-panel';
/** id of a tab button (the panel is labelled by the active one). */
export const tabElementId = (id: TabId) => `academic-data-tab-${id}`;

/** Reads ?tab= safely: anything unknown opens the default tab. */
export function parseTab(value: string | null): TabId {
  return TAB_IDS.find((id) => id === value) ?? DEFAULT_TAB;
}

/** Index of the tab a key press moves to (Left / Right wrap around, Home / End jump). */
export function nextTabIndex(current: number, key: string, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case 'ArrowRight':
      return (current + 1) % count;
    case 'ArrowLeft':
      return (current - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

/** Lists loaded once for names in table cells and options in forms. */
export type LookupName = 'departments' | 'courses' | 'teachers';

export const ROOM_TYPE_LABELS: Record<RoomType, string> = {
  LECTURE: 'Lecture',
  LAB: 'Lab',
  EXAM_HALL: 'Exam hall',
};

export const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

/** Names looked up for table cells and form options. Missing records fall back to their id. */
export interface Lookups {
  departments: readonly Department[];
  courses: readonly Course[];
  teachers: readonly Teacher[];
  departmentName: (id: Id) => string;
  courseCode: (id: Id) => string;
  courseLabel: (id: Id) => string;
  teacherName: (id: string) => string;
}

export function buildLookups(
  departments: readonly Department[],
  courses: readonly Course[],
  teachers: readonly Teacher[],
): Lookups {
  const departmentById = new Map(departments.map((d) => [d.department_id, d]));
  const courseById = new Map(courses.map((c) => [c.course_id, c]));
  const teacherById = new Map(teachers.map((t) => [t.teacher_id, t]));
  return {
    departments,
    courses,
    teachers,
    departmentName: (id) => departmentById.get(id)?.department_name ?? `Department ${id}`,
    courseCode: (id) => courseById.get(id)?.course_code ?? `Course ${id}`,
    courseLabel: (id) => {
      const course = courseById.get(id);
      return course ? `${course.course_code} ${course.course_title}` : `Course ${id}`;
    },
    teacherName: (id) => teacherById.get(id)?.name || id,
  };
}

/** Empty-table text: a search or filter that finds nothing reads differently from no data. */
export function emptyMessage(plural: string, filtered: boolean): string {
  return filtered ? `No ${plural} match your search.` : `No ${plural} yet.`;
}

/** "View import history" goes to the history table on the Excel Import page. */
export const IMPORT_HISTORY_LINK = {
  pathname: PATHS.administrator.excelImport,
  hash: '#import-history',
} as const;

/**
 * Banner text after "Last import:", as in the design:
 * "semester6_data.xlsx · 95 of 100 rows saved · Mon 09:15" (24-hour time).
 */
export function lastImportSummary(item: ImportHistory, now: Date = new Date()): string {
  const parts = [item.file_name, `${item.successful_rows} of ${item.total_rows} rows saved`];
  const when = item.uploaded_at ? formatRelativeDateTime(item.uploaded_at, now) : '';
  // The design reads "Mon 09:15": the dot is already the separator between the parts.
  if (when) parts.push(when.replace(' · ', ' '));
  return parts.join(' · ');
}

export const PERMISSION_MESSAGE = 'You do not have permission to change academic data.';
export const SAVE_NOT_FOUND_MESSAGE = 'This record no longer exists. It may have been deleted.';

/**
 * User-safe reason a save failed: a duplicate (409, worded per tab), missing permission (403),
 * a record removed meanwhile (404), or the client's generic message (422, 5xx, network).
 */
export function saveErrorMessage(
  error: unknown,
  duplicateMessage: string = DUPLICATE_ID_MESSAGE,
): string {
  return actionErrorMessage(error, {
    409: duplicateMessage,
    403: PERMISSION_MESSAGE,
    404: SAVE_NOT_FOUND_MESSAGE,
  });
}

/** User-safe reason a delete failed. */
export function deleteErrorMessage(error: unknown): string {
  return actionErrorMessage(error, {
    403: PERMISSION_MESSAGE,
    404: 'This record was already removed.',
    409: 'This record is still used by other data, so it cannot be deleted.',
  });
}

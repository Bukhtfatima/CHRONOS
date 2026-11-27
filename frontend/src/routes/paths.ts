import type { Role } from '@/types';

/** All app URLs in one place. */
export const PATHS = {
  root: '/',
  login: '/login',
  /** First-run setup: creates the first Administrator (only while no account exists). */
  setup: '/setup',
  /** Public, read-only, no login (FR-70). */
  publicTimetables: '/timetables',

  departmentHead: {
    dashboard: '/hod/dashboard',
    generate: '/hod/generate',
    review: '/hod/review',
  },
  administrator: {
    academicData: '/admin/academic-data',
    excelImport: '/admin/import',
    users: '/admin/users',
  },
  teacher: {
    myTimetable: '/teacher/timetable',
    availability: '/teacher/availability',
  },
} as const;

/** Review page for one timetable, optionally scrolled to a section (e.g. "correction-requests"). */
export function reviewPath(timetableId?: number, section?: string): string {
  const query = timetableId !== undefined ? `?id=${encodeURIComponent(String(timetableId))}` : '';
  return `${PATHS.departmentHead.review}${query}${section ? `#${section}` : ''}`;
}

/** Where each role lands after signing in, and where a wrong-role visit is sent. */
export const HOME_BY_ROLE: Record<Role, string> = {
  DEPARTMENT_HEAD: PATHS.departmentHead.dashboard,
  ADMINISTRATOR: PATHS.administrator.academicData,
  TEACHER: PATHS.teacher.myTimetable,
};

/** Which roles may open each protected path (display only; the backend enforces access). */
export const ROLES_BY_PATH: Record<string, readonly Role[]> = {
  [PATHS.departmentHead.dashboard]: ['DEPARTMENT_HEAD'],
  [PATHS.departmentHead.generate]: ['DEPARTMENT_HEAD'],
  [PATHS.departmentHead.review]: ['DEPARTMENT_HEAD'],
  [PATHS.administrator.academicData]: ['ADMINISTRATOR'],
  [PATHS.administrator.excelImport]: ['ADMINISTRATOR'],
  [PATHS.administrator.users]: ['ADMINISTRATOR'],
  [PATHS.teacher.myTimetable]: ['TEACHER'],
  [PATHS.teacher.availability]: ['TEACHER'],
};

/**
 * Where to go after login. A "from" location is only used when it is one of our own
 * protected paths and the role may open it, so a crafted ?from= can never redirect
 * the user to another site (open-redirect protection).
 */
export function postLoginPath(role: Role, from: unknown): string {
  // Own-property lookup only: "constructor", "__proto__" etc. must not hit Object.prototype.
  if (typeof from === 'string' && Object.hasOwn(ROLES_BY_PATH, from)) {
    if (ROLES_BY_PATH[from]?.includes(role)) return from;
  }
  return HOME_BY_ROLE[role];
}

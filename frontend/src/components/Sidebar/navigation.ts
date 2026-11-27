import type { IconName } from '@/components/Icon/Icon';
import { PATHS } from '@/routes/paths';
import type { Role } from '@/types';

/** One link in the sidebar menu. */
export interface NavItem {
  /** Visible link text, identical to the design. */
  label: string;
  /** Route path from PATHS. */
  path: string;
  /** Icon shown before the label. */
  icon: IconName;
  /** Match the path exactly, so the link is not active on nested routes. */
  end?: boolean;
}

/**
 * Sidebar menu items per role (docs/chronos.html `NAV`).
 * Hiding links is cosmetic only: the FastAPI backend enforces authorization.
 */
export const NAV_ITEMS: Record<Role, NavItem[]> = {
  DEPARTMENT_HEAD: [
    { label: 'Dashboard', path: PATHS.departmentHead.dashboard, icon: 'grid', end: true },
    { label: 'Generate Timetable', path: PATHS.departmentHead.generate, icon: 'bolt' },
    { label: 'Review and Approval', path: PATHS.departmentHead.review, icon: 'check' },
  ],
  ADMINISTRATOR: [
    { label: 'Academic Data', path: PATHS.administrator.academicData, icon: 'db' },
    { label: 'Excel Import', path: PATHS.administrator.excelImport, icon: 'up' },
    { label: 'Users', path: PATHS.administrator.users, icon: 'shield' },
  ],
  TEACHER: [
    { label: 'My Timetable', path: PATHS.teacher.myTimetable, icon: 'cal' },
    { label: 'Availability and Requests', path: PATHS.teacher.availability, icon: 'msg' },
  ],
};

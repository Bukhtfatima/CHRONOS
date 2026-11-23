import type { Id } from './common';

/** Table: Teachers. A teacher is linked to a login account in Users. */
export interface Teacher {
  /** Institutional teacher ID from the Excel template, e.g. "T-001". */
  teacher_id: string;
  user_id: Id;
  department_id: Id;
  designation: string;
  /** Joined from Users.name for display. */
  name: string;
}

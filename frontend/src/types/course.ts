import type { Id } from './common';

/** Table: Courses. */
export interface Course {
  course_id: Id;
  department_id: Id;
  /** e.g. "SE-361". */
  course_code: string;
  course_title: string;
  /** Semester the course belongs to (Excel "Courses" sheet). */
  semester: number;
}

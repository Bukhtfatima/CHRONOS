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
  /** Teacher who teaches the course; the scheduler needs one for every course. */
  teacher_id: string | null;
  /** Classes per week the scheduler must place (1–10). */
  weekly_sessions: number;
  /** True when every class must be held in a lab (room type LAB). */
  requires_lab: boolean;
}

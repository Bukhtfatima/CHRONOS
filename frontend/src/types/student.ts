import type { Id } from './common';

/** Table: Students. Academic record only: students have no login account (BR-16). */
export interface Student {
  /** Institutional student ID from the Excel template, e.g. "S-0001". */
  student_id: string;
  department_id: Id;
  roll_number: string;
  /** Student name (required column in the Excel "Students" sheet). */
  name: string;
  program: string;
  semester: number;
}

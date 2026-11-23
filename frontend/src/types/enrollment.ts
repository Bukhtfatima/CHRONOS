import type { Id } from './common';

/** Table: Enrollments. Links a student to a course; used for conflict detection. */
export interface Enrollment {
  enrollment_id: Id;
  student_id: string;
  course_id: Id;
}

import type { Id, Time24, Weekday } from './common';

/** Table: TeacherAvailability. One row is one period when the teacher can teach. */
export interface Availability {
  availability_id: Id;
  teacher_id: string;
  day: Weekday;
  start_time: Time24;
  end_time: Time24;
}

/** One available period sent when a teacher submits availability (FR-60). */
export interface AvailabilitySlotInput {
  day: Weekday;
  start_time: Time24;
  end_time: Time24;
}

/** Body of PUT /availability. Replaces all availability rows of the teacher. */
export interface ReplaceAvailabilityRequest {
  teacher_id: string;
  slots: AvailabilitySlotInput[];
}

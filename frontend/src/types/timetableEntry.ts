import type { Id, IsoDate, Time24, Weekday } from './common';

/** Table: TimetableEntries. One scheduled class or examination. */
export interface TimetableEntry {
  entry_id: Id;
  timetable_id: Id;
  course_id: Id;
  teacher_id: string;
  room_id: string;
  /** Date of the activity (BR-07). For weekly class timetables this is the first occurrence. */
  date: IsoDate;
  /** Day of week derived from `date` by the API, used to place the entry on the grid. */
  day: Weekday;
  start_time: Time24;
  end_time: Time24;
  /** Joined display fields returned by the API. */
  course_code: string;
  course_title: string;
  teacher_name: string;
  room_name: string;
}

/** Body of PATCH /timetable-entries/{id}. Only room, date, time and teacher can change (FR-42). */
export interface UpdateTimetableEntryRequest {
  room_id?: string;
  date?: IsoDate;
  start_time?: Time24;
  end_time?: Time24;
  teacher_id?: string;
}

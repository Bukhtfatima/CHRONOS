export const ROOM_TYPES = ['LECTURE', 'LAB', 'EXAM_HALL'] as const;
export type RoomType = (typeof ROOM_TYPES)[number];

/** Table: Classrooms. */
export interface Classroom {
  /** Institutional room ID from the Excel template, e.g. "R-112". */
  room_id: string;
  /** e.g. "Room 112" or "Lab 2". */
  room_name: string;
  capacity: number;
  room_type: RoomType;
}

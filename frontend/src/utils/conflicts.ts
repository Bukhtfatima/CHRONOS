import type { Classroom, ConflictType, TimetableEntry } from '@/types';
import { toMinutes } from './time';

export interface EntryConflict {
  type: ConflictType;
  message: string;
}

const overlaps = (a: Pick<TimetableEntry, 'date' | 'start_time' | 'end_time'>, b: typeof a) =>
  a.date === b.date &&
  toMinutes(a.start_time) < toMinutes(b.end_time) &&
  toMinutes(b.start_time) < toMinutes(a.end_time);

/**
 * Client-side pre-check for a single-entry edit (BR-10): student group, teacher, classroom,
 * time-slot and capacity conflicts against the other entries of the same timetable.
 * It only gives fast feedback; the server validates again and has the final say (FR-43).
 *
 * All entries of one timetable belong to the same semester group, so any overlap is a
 * student conflict.
 */
export function findEntryConflicts(
  candidate: TimetableEntry,
  entries: readonly TimetableEntry[],
  options: { room?: Classroom; enrolled?: number } = {},
): EntryConflict[] {
  const conflicts: EntryConflict[] = [];
  if (!(toMinutes(candidate.end_time) > toMinutes(candidate.start_time))) {
    conflicts.push({ type: 'TIME_SLOT', message: 'The end time must be after the start time.' });
  }
  for (const other of entries) {
    if (other.entry_id === candidate.entry_id || !overlaps(candidate, other)) continue;
    conflicts.push({
      type: 'STUDENT',
      message: `Students already have ${other.course_code} at this time.`,
    });
    if (other.teacher_id === candidate.teacher_id) {
      conflicts.push({
        type: 'TEACHER',
        message: `${candidate.teacher_name} already teaches ${other.course_code} at this time.`,
      });
    }
    if (other.room_id === candidate.room_id) {
      conflicts.push({
        type: 'CLASSROOM',
        message: `${candidate.room_name} is already used by ${other.course_code}.`,
      });
    }
  }
  if (options.room && options.enrolled !== undefined && options.room.capacity < options.enrolled) {
    conflicts.push({
      type: 'CAPACITY',
      message: `${options.room.room_name} has ${options.room.capacity} seats for ${options.enrolled} students.`,
    });
  }
  return conflicts;
}

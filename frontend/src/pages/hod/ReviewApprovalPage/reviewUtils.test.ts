import { describe, expect, it } from 'vitest';
import type { Classroom, Teacher, TimetableEntry } from '@/types';
import {
  buildApprovalSteps,
  buildCandidate,
  changeFieldText,
  changeValuesText,
  changedFields,
  createEditEntrySchema,
  groupConflictsByType,
  parseTimetableId,
  rejectionSchema,
  remarkSchema,
  timeOptions,
} from './reviewUtils';

const entry: TimetableEntry = {
  entry_id: 212,
  timetable_id: 2,
  course_id: 4,
  teacher_id: 'T-004',
  room_id: 'R-204',
  date: '2026-09-01',
  day: 'TUESDAY',
  start_time: '12:00',
  end_time: '13:30',
  course_code: 'SE-362',
  course_title: 'Project Management',
  teacher_name: 'Ms. Hina Soomro',
  room_name: 'Room 204',
};
const rooms: Classroom[] = [
  { room_id: 'R-204', room_name: 'Room 204', capacity: 60, room_type: 'LECTURE' },
  { room_id: 'R-301', room_name: 'Room 301', capacity: 60, room_type: 'LECTURE' },
];
const teachers: Teacher[] = [
  { teacher_id: 'T-004', user_id: 6, department_id: 1, designation: 'Lecturer', name: 'Hina' },
];

describe('rejectionSchema (BR-13)', () => {
  it('needs at least 10 characters after trimming', () => {
    expect(rejectionSchema.safeParse({ reason: '' }).success).toBe(false);
    expect(rejectionSchema.safeParse({ reason: 'too short' }).success).toBe(false);
    expect(rejectionSchema.safeParse({ reason: '   too short   ' }).success).toBe(false);
    expect(rejectionSchema.safeParse({ reason: '0123456789' }).success).toBe(true);
  });
});

describe('remarkSchema (FR-64)', () => {
  it('needs a non-blank remark', () => {
    expect(remarkSchema.safeParse({ remark: '   ' }).success).toBe(false);
    expect(remarkSchema.safeParse({ remark: 'OK' }).success).toBe(true);
  });
});

describe('buildApprovalSteps', () => {
  it('follows the status', () => {
    expect(buildApprovalSteps('PENDING_APPROVAL', 4, 0).map((s) => s.state)).toEqual([
      'done',
      'current',
      'upcoming',
    ]);
    expect(buildApprovalSteps('PENDING_APPROVAL', 4, 0)[0]?.description).toBe(
      'Draft v4 · 0 hard conflicts',
    );
    expect(buildApprovalSteps('DRAFT', 3, 1)[0]?.description).toBe('Draft v3 · 1 hard conflict');
    expect(buildApprovalSteps('APPROVED', 4, 0)[2]).toMatchObject({
      state: 'current',
      description: 'Ready to publish',
    });
    expect(buildApprovalSteps('PUBLISHED', 4, 0)[2]).toMatchObject({
      state: 'done',
      description: 'Published to teachers and students',
    });
    expect(buildApprovalSteps('REJECTED', 1, undefined)[1]?.description).toBe('Rejected');
  });
});

describe('edit entry helpers', () => {
  it('moves the date with the day and sends only changed fields', () => {
    const candidate = buildCandidate(
      entry,
      { day: 'THURSDAY', slot: '12:00-13:30', room_id: 'R-301', teacher_id: 'T-004' },
      rooms,
      teachers,
    );
    expect(candidate).toMatchObject({ date: '2026-09-03', day: 'THURSDAY', room_name: 'Room 301' });
    expect(candidate && changedFields(entry, candidate)).toEqual({
      date: '2026-09-03',
      room_id: 'R-301',
    });
  });

  it('adds a non-standard time such as an exam paper to the options', () => {
    const exam = { ...entry, start_time: '08:30', end_time: '11:30' };
    expect(timeOptions(exam).map((o) => o.label)).toContain('08:30 – 11:30');
    expect(timeOptions(entry)).toHaveLength(4);
  });

  it('offers exam slots that keep the paper duration (FR-42)', () => {
    const exam = { ...entry, start_time: '08:30', end_time: '11:30' };
    const other = { ...exam, entry_id: 999, start_time: '14:00', end_time: '17:00' };
    expect(timeOptions(exam, [exam, other]).map((o) => o.label)).toEqual([
      '08:30 – 11:30',
      '10:00 – 13:00',
      '12:00 – 15:00',
      '13:30 – 16:30',
      '14:00 – 17:00',
    ]);
  });

  it('moves an exam paper by date, not by weekday', () => {
    const exam = { ...entry, date: '2027-01-04', day: 'MONDAY' as const };
    const values = {
      day: 'MONDAY' as const,
      date: '2027-01-13',
      slot: '12:00-13:30',
      room_id: 'R-204',
      teacher_id: 'T-004',
    };
    const candidate = buildCandidate(exam, values, rooms, teachers, true);
    expect(candidate).toMatchObject({ date: '2027-01-13', day: 'WEDNESDAY' });
    expect(candidate && changedFields(exam, candidate)).toEqual({ date: '2027-01-13' });
    // A Sunday or an invalid date is never turned into a candidate.
    expect(buildCandidate(exam, { ...values, date: '2027-01-10' }, rooms, teachers, true)).toBe(
      null,
    );
    expect(buildCandidate(exam, { ...values, date: '2027-02-31' }, rooms, teachers, true)).toBe(
      null,
    );
  });

  it('keeps exam dates inside the examination period', () => {
    const schema = createEditEntrySchema({ start: '2027-01-04', end: '2027-01-15' });
    const base = {
      day: 'MONDAY',
      slot: '08:30-11:30',
      room_id: 'R-204',
      teacher_id: 'T-004',
    };
    expect(schema.safeParse({ ...base, date: '2027-01-13' }).success).toBe(true);
    const outside = schema.safeParse({ ...base, date: '2027-01-20' });
    expect(outside.error?.issues[0]?.message).toBe(
      'Choose a date between 04 Jan 2027 and 15 Jan 2027.',
    );
    const sunday = schema.safeParse({ ...base, date: '2027-01-10' });
    expect(sunday.error?.issues[0]?.message).toBe('Exams cannot be scheduled on a Sunday.');
  });
});

describe('groupConflictsByType', () => {
  it('groups in one pass and keeps an empty list for every type', () => {
    const groups = groupConflictsByType([
      { conflict_type: 'STUDENT', description: 'a', entry_ids: [1] },
      { conflict_type: 'ROOM' as never, description: 'unknown type', entry_ids: [2] },
      { conflict_type: 'STUDENT', description: 'b', entry_ids: [3] },
    ]);
    expect(groups.STUDENT.map((c) => c.description)).toEqual(['a', 'b']);
    expect(groups.TEACHER).toEqual([]);
    expect(Object.keys(groups)).toHaveLength(5);
  });
});

describe('change history text', () => {
  it('maps fields and joins old and new values', () => {
    expect(
      changeFieldText({ old_values: { room: 'Room 112' }, new_values: { room: 'Room 204' } }),
    ).toBe('Room');
    const timeAndRoom = {
      old_values: { room_name: 'Room 112', start_time: '08:30', end_time: '10:00' },
      new_values: { room_name: 'Room 204', start_time: '10:00', end_time: '11:30' },
    };
    expect(changeFieldText(timeAndRoom)).toBe('Room, Time');
    expect(changeValuesText(timeAndRoom)).toBe(
      'Room 112 → Room 204; 08:30 – 10:00 → 10:00 – 11:30',
    );
    expect(
      changeValuesText({
        old_values: { status: 'None' },
        new_values: { status: 'Draft generated' },
      }),
    ).toBe('None → Draft generated');
    expect(
      changeValuesText({ old_values: { date: '2026-09-01' }, new_values: { date: '2026-09-03' } }),
    ).toBe('01 Sep 2026 → 03 Sep 2026');
  });
});

describe('parseTimetableId', () => {
  it('accepts positive integers only', () => {
    expect(parseTimetableId(null)).toBeUndefined();
    expect(parseTimetableId('2')).toBe(2);
    expect(parseTimetableId('abc')).toBeNull();
    expect(parseTimetableId('-1')).toBeNull();
  });
});

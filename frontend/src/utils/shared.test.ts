import { describe, expect, it } from 'vitest';
import type { Timetable, TimetableEntry } from '@/types';
import { findEntryConflicts } from './conflicts';
import { formatDate, formatRelativeDateTime, isDateAfter, moveToWeekday, weekdayOf } from './date';
import { ApiError } from '@/api/client';
import { errorMessage } from './errors';
import { latestPublished, pickReviewTimetable, timetableName } from './timetables';

describe('date utils', () => {
  const now = new Date(2026, 10, 22, 12, 0); // Sun 22 Nov 2026, local time

  it('formats dates like the design', () => {
    expect(formatDate('2026-09-01')).toBe('01 Sep 2026');
    expect(formatDate('2027-01-15')).toBe('15 Jan 2027');
  });

  it('formats relative date-times with 24-hour time', () => {
    expect(formatRelativeDateTime('2026-11-22T10:42:00', now)).toBe('Today · 10:42');
    expect(formatRelativeDateTime('2026-11-21T16:05:00', now)).toBe('Yesterday · 16:05');
    expect(formatRelativeDateTime('2026-11-16T09:15:00', now)).toBe('Mon · 09:15');
    expect(formatRelativeDateTime('2026-11-13T14:20:00', now)).toBe('Last Fri · 14:20');
    expect(formatRelativeDateTime('2026-10-05T09:00:00', now)).toBe('05 Oct 2026 · 09:00');
    expect(formatRelativeDateTime('2026-11-22T13:30:00', now)).toBe('Today · 13:30');
  });

  it('moves a date within its week', () => {
    expect(weekdayOf('2026-09-01')).toBe('TUESDAY');
    expect(moveToWeekday('2026-09-01', 'THURSDAY')).toBe('2026-09-03');
    expect(moveToWeekday('2026-09-01', 'MONDAY')).toBe('2026-08-31');
    expect(moveToWeekday('2026-09-07', 'FRIDAY')).toBe('2026-09-11');
  });

  it('compares ISO dates', () => {
    expect(isDateAfter('2027-01-15', '2026-09-01')).toBe(true);
    expect(isDateAfter('2026-09-01', '2026-09-01')).toBe(false);
  });
});

function entry(overrides: Partial<TimetableEntry>): TimetableEntry {
  return {
    entry_id: 1,
    timetable_id: 2,
    course_id: 1,
    teacher_id: 'T-001',
    room_id: 'L-002',
    date: '2026-09-07',
    day: 'MONDAY',
    start_time: '08:30',
    end_time: '10:00',
    course_code: 'SE-361',
    course_title: 'Software Construction',
    teacher_name: 'Engr. Amir Mal',
    room_name: 'Lab 2',
    ...overrides,
  };
}

describe('findEntryConflicts', () => {
  const other = entry({
    entry_id: 2,
    course_code: 'CS-363',
    teacher_id: 'T-002',
    room_id: 'R-112',
    room_name: 'Room 112',
    start_time: '10:00',
    end_time: '11:30',
  });

  it('finds no conflict in a free slot', () => {
    expect(findEntryConflicts(entry({}), [other])).toEqual([]);
  });

  it('finds student, teacher and room conflicts on overlap', () => {
    const moved = entry({
      start_time: '10:00',
      end_time: '11:30',
      room_id: 'R-112',
      room_name: 'Room 112',
      teacher_id: 'T-002',
    });
    expect(findEntryConflicts(moved, [other]).map((c) => c.type)).toEqual([
      'STUDENT',
      'TEACHER',
      'CLASSROOM',
    ]);
  });

  it('ignores the entry itself and flags capacity and invalid times', () => {
    const bad = entry({ start_time: '10:00', end_time: '09:00' });
    const types = findEntryConflicts(bad, [bad], {
      room: { room_id: 'L-002', room_name: 'Lab 2', capacity: 40, room_type: 'LAB' },
      enrolled: 60,
    }).map((c) => c.type);
    expect(types).toEqual(['TIME_SLOT', 'CAPACITY']);
  });
});

describe('timetable helpers', () => {
  const t = (
    id: number,
    status: Timetable['status'],
    version: number,
    type: Timetable['timetable_type'] = 'CLASS',
  ): Timetable => ({
    timetable_id: id,
    department_id: 1,
    semester: 6,
    timetable_type: type,
    version,
    status,
  });

  it('picks the timetable waiting for a decision first', () => {
    const list = [
      t(1, 'PUBLISHED', 3),
      t(2, 'PENDING_APPROVAL', 4),
      t(5, 'DRAFT', 3, 'EXAMINATION'),
    ];
    expect(pickReviewTimetable(list)?.timetable_id).toBe(2);
    expect(pickReviewTimetable([t(5, 'DRAFT', 3)])?.timetable_id).toBe(5);
    expect(pickReviewTimetable([t(1, 'PUBLISHED', 3)])).toBeUndefined();
  });

  it('finds the latest published version', () => {
    const list = [t(1, 'PUBLISHED', 2), t(3, 'PUBLISHED', 3), t(4, 'PUBLISHED', 5, 'EXAMINATION')];
    expect(latestPublished(list, 'CLASS')?.version).toBe(3);
    expect(timetableName(t(2, 'DRAFT', 4))).toBe('Class timetable v4');
  });
});

describe('errorMessage', () => {
  it('never exposes non-API errors', () => {
    expect(errorMessage(new ApiError(409, undefined))).toBe(
      'This change conflicts with existing data.',
    );
    expect(errorMessage(new Error('TypeError: x is undefined'))).toBe(
      'Something went wrong. Please try again.',
    );
  });
});

import { describe, expect, it } from 'vitest';
import type { TimetableEntry } from '@/types';
import {
  DEFAULT_BREAKS,
  DEFAULT_TIME_SLOTS,
  breakText,
  buildGridRows,
  buildSlotLookup,
  deriveCourseColorIndex,
  getCourseColor,
  slotAccessibleName,
  slotKey,
} from './timetableGridUtils';

function entry(overrides: Partial<TimetableEntry>): TimetableEntry {
  return {
    entry_id: 1,
    timetable_id: 1,
    course_id: 1,
    teacher_id: 'T-1',
    room_id: 'LAB-2',
    date: '2026-09-07',
    day: 'MONDAY',
    start_time: '08:30',
    end_time: '10:00',
    course_code: 'SE-361',
    course_title: 'Software Construction',
    teacher_name: 'Dr. Rabia Abro',
    room_name: 'Lab 2',
    ...overrides,
  };
}

describe('timetableGridUtils', () => {
  it('builds a lookup keyed by day and start time, first entry wins', () => {
    const a = entry({ entry_id: 1 });
    const b = entry({ entry_id: 2, day: 'TUESDAY', start_time: '10:00' });
    const duplicate = entry({ entry_id: 3 });
    const lookup = buildSlotLookup([a, b, duplicate]);
    expect(lookup.size).toBe(2);
    expect(lookup.get(slotKey('MONDAY', '08:30'))).toBe(a);
    expect(lookup.get(slotKey('TUESDAY', '10:00'))).toBe(b);
    expect(lookup.get(slotKey('FRIDAY', '08:30'))).toBeUndefined();
  });

  it('colours courses in order of first appearance, like the design', () => {
    const grid = [
      { course_code: 'SE-361', day: 'MONDAY', start_time: '08:30' },
      { course_code: 'CS-363', day: 'TUESDAY', start_time: '08:30' },
      { course_code: 'SE-361', day: 'TUESDAY', start_time: '10:00' },
      { course_code: 'HU-366', day: 'THURSDAY', start_time: '10:00' },
      { course_code: 'CS-364', day: 'MONDAY', start_time: '10:00' },
    ] as const;
    const colours = deriveCourseColorIndex(grid);
    expect(colours).toEqual({ 'SE-361': 1, 'CS-363': 2, 'CS-364': 3, 'HU-366': 4 });
    // Order of entries does not matter.
    expect(deriveCourseColorIndex([...grid].reverse())).toEqual(colours);
  });

  it('falls back to course-code order without day and time', () => {
    expect(deriveCourseColorIndex([{ course_code: 'SE-361' }, { course_code: 'CS-363' }])).toEqual({
      'CS-363': 1,
      'SE-361': 2,
    });
  });

  it('wraps colours after six courses', () => {
    const codes = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((c) => ({ course_code: c }));
    expect(deriveCourseColorIndex(codes).G).toBe(1);
  });

  it('normalises colour indexes into 1–6', () => {
    expect(getCourseColor('X', { X: 3 })).toBe(3);
    expect(getCourseColor('X', { X: 7 })).toBe(1);
    expect(getCourseColor('X', { X: 0 })).toBe(6);
    expect(getCourseColor('missing', {})).toBe(1);
  });

  it('orders slots and breaks into rows', () => {
    const rows = buildGridRows(DEFAULT_TIME_SLOTS, DEFAULT_BREAKS);
    expect(rows.map((r) => r.kind)).toEqual(['slot', 'slot', 'break', 'slot', 'slot']);
    const before = buildGridRows(DEFAULT_TIME_SLOTS.slice(0, 1), [
      { afterSlotIndex: -1, start: '08:00', end: '08:30' },
    ]);
    expect(before.map((r) => r.kind)).toEqual(['break', 'slot']);
  });

  it('formats break text with an en dash', () => {
    expect(breakText({ afterSlotIndex: 1, start: '11:30', end: '12:00', label: 'Break' })).toBe(
      '11:30 – 12:00 · Break',
    );
    expect(breakText({ afterSlotIndex: 1, start: '11:30', end: '12:00' })).toBe('11:30 – 12:00');
  });

  it('builds accessible slot names', () => {
    const slot = { start: '08:30', end: '10:00' };
    expect(slotAccessibleName('MONDAY', slot, entry({}), { showTeacher: true })).toBe(
      'Monday 08:30 – 10:00: SE-361 Software Construction, Dr. Rabia Abro, Lab 2',
    );
    expect(slotAccessibleName('MONDAY', slot, entry({}))).toBe(
      'Monday 08:30 – 10:00: SE-361 Software Construction, Lab 2',
    );
    expect(slotAccessibleName('TUESDAY', { start: '10:00', end: '11:30' }, undefined)).toBe(
      'Tuesday 10:00 – 11:30: Free',
    );
  });
});

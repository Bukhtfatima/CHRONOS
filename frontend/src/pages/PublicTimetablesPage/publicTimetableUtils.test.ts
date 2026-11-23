import { describe, expect, it } from 'vitest';
import type { PublicTimetableIndex, TimetableEntry } from '@/types';
import {
  classGridLayout,
  defaultSelection,
  entriesOf,
  examTimeSlots,
  gridDays,
  isIsoDate,
  parseCompleteSelection,
  pdfFileName,
  publishedWhen,
  resolveSelection,
  selectionToSearch,
  sortByDate,
  summarizeCourses,
  timetableTitle,
  versionLine,
} from './publicTimetableUtils';

const INDEX: PublicTimetableIndex = {
  departments: [
    { department_id: 1, department_name: 'Software Engineering' },
    { department_id: 2, department_name: 'Computer Science' },
  ],
  published: [
    {
      timetable_id: 4,
      department_id: 1,
      semester: 6,
      timetable_type: 'EXAMINATION',
      version: 2,
      published_at: '2026-11-20T16:30:00',
    },
    {
      timetable_id: 1,
      department_id: 1,
      semester: 6,
      timetable_type: 'CLASS',
      version: 3,
      published_at: '2026-11-16T10:42:00',
    },
  ],
};

function entry(overrides: Partial<TimetableEntry>): TimetableEntry {
  return {
    entry_id: 1,
    timetable_id: 1,
    course_id: 1,
    teacher_id: 'T-001',
    room_id: 'L-002',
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

describe('defaultSelection', () => {
  it('picks the first published class timetable', () => {
    expect(defaultSelection(INDEX)).toEqual({
      department_id: 1,
      semester: 6,
      timetable_type: 'CLASS',
    });
  });

  it('falls back to the first department, Semester 1, Regular class', () => {
    expect(defaultSelection({ ...INDEX, published: [] })).toEqual({
      department_id: 1,
      semester: 1,
      timetable_type: 'CLASS',
    });
  });

  it('is undefined without departments', () => {
    expect(defaultSelection({ departments: [], published: [] })).toBeUndefined();
  });
});

describe('resolveSelection', () => {
  it('uses valid values from the URL', () => {
    const search = new URLSearchParams('department=2&semester=3&type=EXAMINATION');
    expect(resolveSelection(INDEX, search)).toEqual({
      department_id: 2,
      semester: 3,
      timetable_type: 'EXAMINATION',
    });
  });

  it('ignores invalid values one by one', () => {
    const search = new URLSearchParams('department=99&semester=9&type=DRAFT');
    expect(resolveSelection(INDEX, search)).toEqual({
      department_id: 1,
      semester: 6,
      timetable_type: 'CLASS',
    });
    expect(
      resolveSelection(INDEX, new URLSearchParams('department=1.5&semester=-2&type=class')),
    ).toEqual({ department_id: 1, semester: 6, timetable_type: 'CLASS' });
    expect(resolveSelection(INDEX, new URLSearchParams('semester=4'))).toEqual({
      department_id: 1,
      semester: 4,
      timetable_type: 'CLASS',
    });
  });

  it('round-trips through the query string', () => {
    const selection = { department_id: 2, semester: 5, timetable_type: 'EXAMINATION' } as const;
    const search = new URLSearchParams(selectionToSearch(selection));
    expect(search.toString()).toBe('department=2&semester=5&type=EXAMINATION');
    expect(resolveSelection(INDEX, search)).toEqual(selection);
  });
});

describe('parseCompleteSelection', () => {
  it('reads a complete shared link without the index', () => {
    expect(
      parseCompleteSelection(new URLSearchParams('department=2&semester=3&type=EXAMINATION')),
    ).toEqual({ department_id: 2, semester: 3, timetable_type: 'EXAMINATION' });
  });

  it('returns undefined when a value is missing or invalid', () => {
    for (const query of [
      '',
      'semester=3&type=CLASS',
      'department=2&type=CLASS',
      'department=2&semester=3',
      'department=0&semester=3&type=CLASS',
      'department=1.5&semester=3&type=CLASS',
      'department=2&semester=9&type=CLASS',
      'department=2&semester=3&type=DRAFT',
    ]) {
      expect(parseCompleteSelection(new URLSearchParams(query))).toBeUndefined();
    }
  });
});

describe('texts', () => {
  it('builds the card title', () => {
    expect(timetableTitle('CLASS', 'Software Engineering', 6)).toBe(
      'Class timetable · Software Engineering · Semester 6',
    );
    expect(timetableTitle('EXAMINATION', undefined, 2)).toBe('Examination timetable · Semester 2');
  });

  it('formats when a version was published with 24-hour time', () => {
    const now = new Date(2026, 10, 22, 9, 0);
    expect(publishedWhen('2026-11-16T10:42:00', now)).toBe('Mon 10:42');
    expect(publishedWhen('2026-11-22T08:05:00', now)).toBe('Sun 08:05');
    expect(publishedWhen('2026-11-16T00:00:00', now)).toBe('Mon 00:00');
    expect(publishedWhen('2026-11-15T23:59:00', now)).toBe('15 Nov 2026 23:59');
    // A Sunday within the last week is "Sun", not "Mon" (WEEKDAYS has no Sunday).
    expect(publishedWhen('2026-11-22T10:42:00', new Date(2026, 10, 24, 9, 0))).toBe('Sun 10:42');
    // Week wrap-around across a month and year end.
    expect(publishedWhen('2026-12-30T16:30:00', new Date(2027, 0, 2, 9, 0))).toBe('Wed 16:30');
    // A time slightly in the future (clock skew) shows the date.
    expect(publishedWhen('2026-11-23T10:00:00', now)).toBe('23 Nov 2026 10:00');
    expect(publishedWhen('2026-11-02T14:00:00', now)).toBe('02 Nov 2026 14:00');
    expect(publishedWhen(null, now)).toBe('');
    expect(publishedWhen('not a date', now)).toBe('');
  });

  it('builds the version line', () => {
    const now = new Date(2026, 10, 22, 9, 0);
    expect(versionLine(3, '2026-11-16T10:42:00', now)).toBe(
      'Version 3 · Published Mon 10:42 · Read-only',
    );
    expect(versionLine(2, null, now)).toBe('Version 2 · Published · Read-only');
  });

  it('builds a safe PDF file name', () => {
    expect(pdfFileName('Software Engineering', 6, 'CLASS', 3)).toBe(
      'software-engineering_semester-6_class_v3.pdf',
    );
    expect(pdfFileName('Computer Science & IT / Evening', 2, 'EXAMINATION', 1)).toBe(
      'computer-science-it-evening_semester-2_examination_v1.pdf',
    );
  });
});

describe('summarizeCourses', () => {
  it('lists each course once, in colour order, with all its teachers', () => {
    const entries = [
      entry({
        entry_id: 1,
        course_code: 'CS-363',
        course_title: 'Database Systems',
        teacher_name: 'Engr. Imran Chandio',
      }),
      entry({ entry_id: 2 }),
      entry({ entry_id: 3, day: 'TUESDAY' }),
      entry({ entry_id: 4, day: 'WEDNESDAY', teacher_name: 'Dr. Sana Memon' }),
    ];
    const courses = summarizeCourses(entries, { 'SE-361': 1, 'CS-363': 2 });
    expect(courses).toEqual([
      {
        code: 'SE-361',
        title: 'Software Construction',
        teachers: 'Dr. Rabia Abro, Dr. Sana Memon',
        color: 1,
      },
      { code: 'CS-363', title: 'Database Systems', teachers: 'Engr. Imran Chandio', color: 2 },
    ]);
  });
});

describe('grid layout', () => {
  it('adds Saturday only when needed', () => {
    expect(gridDays([entry({})])).toHaveLength(5);
    expect(gridDays([entry({ day: 'SATURDAY' })])).toContain('SATURDAY');
  });

  it('derives exam rows from the paper times', () => {
    const entries = [
      entry({ start_time: '13:00', end_time: '16:00' }),
      entry({ start_time: '08:30:00', end_time: '11:30:00' }),
      entry({ start_time: '08:30', end_time: '11:30' }),
    ];
    expect(examTimeSlots(entries)).toEqual([
      { start: '08:30', end: '11:30' },
      { start: '13:00', end: '16:00' },
    ]);
  });

  it('uses the standard periods when every class fits them', () => {
    expect(
      classGridLayout([entry({}), entry({ start_time: '13:30:00', end_time: '15:00:00' })]),
    ).toBeNull();
  });

  it('adds rows for classes at non-standard times and keeps the break in place', () => {
    const layout = classGridLayout([
      entry({ start_time: '15:00', end_time: '16:30' }),
      entry({ start_time: '07:00', end_time: '08:30' }),
    ]);
    expect(layout?.timeSlots.map((slot) => slot.start)).toEqual([
      '07:00',
      '08:30',
      '10:00',
      '12:00',
      '13:30',
      '15:00',
    ]);
    expect(layout?.breaks).toEqual([
      { afterSlotIndex: 2, start: '11:30', end: '12:00', label: 'Break' },
    ]);
  });

  it('keeps only the entries of the shown timetable', () => {
    const own = entry({ entry_id: 1, timetable_id: 1 });
    const draft = entry({ entry_id: 2, timetable_id: 2 });
    expect(entriesOf(1, [own, draft])).toEqual([own]);
  });

  it('checks calendar dates', () => {
    expect(isIsoDate('2027-01-04')).toBe(true);
    expect(isIsoDate('2027-02-30')).toBe(false);
    expect(isIsoDate('')).toBe(false);
    expect(isIsoDate('04/01/2027')).toBe(false);
  });

  it('sorts exam papers by date and time', () => {
    const sorted = sortByDate([
      entry({ entry_id: 1, date: '2027-01-06', course_code: 'HU-366' }),
      entry({ entry_id: 2, date: '2027-01-04' }),
      entry({ entry_id: 3, date: '2027-01-06', course_code: 'SE-365' }),
    ]);
    expect(sorted.map((e) => e.entry_id)).toEqual([2, 1, 3]);
  });
});

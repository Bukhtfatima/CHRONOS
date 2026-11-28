import { describe, expect, it } from 'vitest';
import { createMockDb } from '@/mocks/data';
import type { CorrectionRequest, Timetable, TimetableEntry, Weekday } from '@/types';
import {
  classesSub,
  courseAndRoom,
  nextClass,
  openRequestsSummary,
  pageSubtitle,
  pendingRequests,
  publishedWhen,
  requestDayTime,
  shortDayTime,
  termLabel,
} from './myTimetableUtils';

const db = createMockDb();
const published = db.timetables.find((t) => t.timetable_id === 1) as Timetable;
const mine = db.entries
  .filter((e) => e.timetable_id === 1 && e.teacher_id === 'T-001')
  .sort((a, b) => a.entry_id - b.entry_id);

const entry = (id: number, day: Weekday, start: string, room = 'Lab 2'): TimetableEntry => ({
  entry_id: id,
  timetable_id: 1,
  course_id: 1,
  teacher_id: 'T-001',
  room_id: 'R-1',
  date: '2026-09-07',
  day,
  start_time: start as TimetableEntry['start_time'],
  end_time: '15:00',
  course_code: 'SE-361',
  course_title: 'Software Construction',
  teacher_name: 'Engr. Amir Mal',
  room_name: room,
});

const week = [
  entry(1, 'MONDAY', '08:30'),
  entry(2, 'TUESDAY', '10:00', 'Room 204'),
  entry(3, 'WEDNESDAY', '12:00'),
  entry(4, 'FRIDAY', '13:30'),
];

const request = (over: Partial<CorrectionRequest>): CorrectionRequest => ({
  request_id: 1,
  teacher_id: 'T-001',
  entry_id: 2,
  description: 'Please move it.',
  status: 'PENDING',
  response: null,
  reviewed_by: null,
  created_at: '2026-11-20T15:10:00',
  ...over,
});

describe('termLabel and pageSubtitle', () => {
  it.each([
    ['2026-09-01', 'Fall 2026'],
    ['2026-08-01', 'Fall 2026'],
    ['2027-01-04', 'Spring 2027'],
    ['2027-05-31', 'Spring 2027'],
    ['2027-07-01', 'Summer 2027'],
  ])('%s is %s', (date, term) => expect(termLabel(date)).toBe(term));

  it('builds the header subtitle from the published timetable', () => {
    expect(pageSubtitle(published, 'Software Engineering')).toBe(
      'Software Engineering · Semester 6 · Fall 2026',
    );
    expect(pageSubtitle(published, undefined)).toBe('Semester 6 · Fall 2026');
    expect(pageSubtitle(undefined, 'Software Engineering')).toBeUndefined();
  });
});

describe('publishedWhen', () => {
  const now = new Date(2026, 10, 22, 9, 0); // Sunday

  it('uses the short weekday within the last week', () => {
    expect(publishedWhen('2026-11-16T10:42:00', now)).toBe('Mon 10:42');
    expect(publishedWhen('2026-11-20T16:30:00', now)).toBe('Fri 16:30');
  });

  it('says today and yesterday', () => {
    expect(publishedWhen('2026-11-22T08:05:00', now)).toBe('today at 08:05');
    expect(publishedWhen('2026-11-21T23:59:00', now)).toBe('yesterday at 23:59');
  });

  it('uses the full date for older dates', () => {
    expect(publishedWhen('2026-11-15T10:42:00', now)).toBe('15 Nov 2026 at 10:42');
    expect(publishedWhen('2026-10-05T09:00:00', now)).toBe('05 Oct 2026 at 09:00');
  });

  it('returns an empty string for an invalid date', () => {
    expect(publishedWhen('not a date', now)).toBe('');
  });
});

describe('nextClass', () => {
  it('finds the first class of the week from the weekend', () => {
    const next = nextClass(week, new Date(2026, 10, 22, 9, 0)); // Sunday 09:00
    expect(next?.entry_id).toBe(1);
    expect(next && shortDayTime(next)).toBe('Mon 08:30');
    expect(next && courseAndRoom(next)).toBe('SE-361 · Lab 2');
  });

  it('prefers a later class on the same day', () => {
    expect(nextClass(week, new Date(2026, 10, 24, 9, 0))?.entry_id).toBe(2); // Tue 09:00
  });

  it('skips a class that has already started', () => {
    expect(nextClass(week, new Date(2026, 10, 24, 10, 0))?.entry_id).toBe(3); // Tue 10:00
    expect(nextClass(week, new Date(2026, 10, 23, 8, 45))?.entry_id).toBe(2); // Mon 08:45
  });

  it('wraps around to next week after the last class', () => {
    expect(nextClass(week, new Date(2026, 10, 27, 14, 0))?.entry_id).toBe(1); // Fri 14:00
    expect(nextClass([week[2] as TimetableEntry], new Date(2026, 10, 25, 13, 0))?.entry_id).toBe(3); // Wed 13:00, only class is Wed 12:00 -> next Wednesday
  });

  it('returns undefined when there are no classes', () => {
    expect(nextClass([], new Date())).toBeUndefined();
  });

  it('works with the mock teacher classes', () => {
    expect(nextClass(mine, new Date(2026, 10, 22, 9, 0))?.day).toBe('MONDAY');
  });
});

describe('classesSub', () => {
  it('names the semester', () => {
    expect(classesSub(4, 6)).toBe('All in Semester 6');
    expect(classesSub(0, 6)).toBe('None in Semester 6');
  });
});

describe('open requests', () => {
  it('counts pending requests and describes the newest one', () => {
    const requests = [
      request({ request_id: 1, entry_id: 2, created_at: '2026-11-20T15:10:00' }),
      request({ request_id: 2, entry_id: 1, status: 'ACCEPTED', created_at: '2026-11-21T09:00' }),
      request({ request_id: 3, entry_id: 4, status: 'REJECTED' }),
    ];
    expect(openRequestsSummary(requests, week)).toEqual({
      count: 1,
      sub: 'Tuesday 10:00 correction · Pending',
    });
  });

  it('orders pending requests newest first, also across date formats', () => {
    const list = pendingRequests([
      request({ request_id: 1, created_at: '2026-11-20T15:10:00' }),
      request({ request_id: 2, created_at: '2026-11-22T07:00:00.000Z' }),
    ]);
    expect(list.map((r) => r.request_id)).toEqual([2, 1]);
  });

  it('falls back to the entry label when the entry is not in the timetable', () => {
    const r = request({ entry_id: 999, entry_label: 'SE-361 · Tuesday 10:00 – 11:30' });
    expect(requestDayTime(r, week)).toBe('Tuesday 10:00');
    expect(openRequestsSummary([r], []).sub).toBe('Tuesday 10:00 correction · Pending');
    expect(openRequestsSummary([request({ entry_id: 999 })], []).sub).toBe('Correction · Pending');
  });

  it('says when nothing is open', () => {
    expect(openRequestsSummary([request({ status: 'ACCEPTED' })], week)).toEqual({
      count: 0,
      sub: 'No open requests',
    });
  });
});

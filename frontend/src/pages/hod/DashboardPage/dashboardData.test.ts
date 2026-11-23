import { describe, expect, it } from 'vitest';
import { createMockDb } from '@/mocks/data';
import type { ConflictReport, Timetable } from '@/types';
import {
  buildAttentionItems,
  conflictSummary,
  exportFileName,
  headerSubtitle,
  publishedSummary,
  termLabel,
} from './dashboardData';

const db = createMockDb();
const timetable = (id: number): Timetable => {
  const t = db.timetables.find((x) => x.timetable_id === id);
  if (!t) throw new Error(`missing timetable ${id}`);
  return t;
};

const report = (id: number, descriptions: string[]): ConflictReport => ({
  timetable_id: id,
  conflicts: descriptions.map((description) => ({
    conflict_type: 'STUDENT',
    description,
    entry_ids: [],
  })),
  counts: { STUDENT: descriptions.length, TEACHER: 0, CLASSROOM: 0, TIME_SLOT: 0, CAPACITY: 0 },
});

describe('termLabel and headerSubtitle', () => {
  it.each([
    ['2026-09-01', 'Fall 2026'],
    ['2026-12-15', 'Fall 2026'],
    ['2027-01-04', 'Spring 2027'],
    ['2027-05-31', 'Spring 2027'],
    ['2027-06-10', 'Summer 2027'],
  ])('%s is %s', (date, term) => expect(termLabel(date)).toBe(term));

  it('builds the dashboard subtitle', () => {
    expect(headerSubtitle(timetable(1), 'Software Engineering')).toBe(
      'Software Engineering · Semester 6 · Fall 2026',
    );
    expect(headerSubtitle(timetable(1), undefined)).toBe('Semester 6 · Fall 2026');
    expect(headerSubtitle(undefined, undefined)).toBeUndefined();
  });
});

describe('stat card summaries', () => {
  it('describes what is published', () => {
    expect(publishedSummary(true, true)).toBe('Class and examination');
    expect(publishedSummary(true, false)).toBe('Class timetable');
    expect(publishedSummary(false, true)).toBe('Examination timetable');
    expect(publishedSummary(false, false)).toBe('Nothing published yet');
  });

  it('counts unresolved conflicts and says where they are', () => {
    const pending = { timetable: timetable(2), report: report(2, []) };
    const draft = { timetable: timetable(5), report: report(5, ['a', 'b']) };
    const open = [pending, draft];
    expect(conflictSummary(open)).toEqual({
      total: 2,
      sub: 'In the examination draft',
      timetableId: 5,
    });
    expect(conflictSummary([pending])).toEqual({ total: 0, sub: 'None', timetableId: undefined });
    expect(
      conflictSummary([{ timetable: timetable(2), report: report(2, ['x']) }, draft]),
    ).toMatchObject({ total: 3, sub: 'In 2 timetables', timetableId: 2 });
  });
});

describe('buildAttentionItems', () => {
  const now = new Date('2026-11-21T12:00:00');

  it('lists the pending timetable, conflicting drafts and teacher requests', () => {
    const items = buildAttentionItems(
      [
        { timetable: timetable(2), report: report(2, []) },
        {
          timetable: timetable(5),
          report: report(5, ['Student overlap between CS-363 and SE-365', 'x']),
        },
      ],
      db.correctionRequests.filter((r) => r.status === 'PENDING'),
      2,
      now,
    );
    expect(items.map(({ title, detail, to }) => ({ title, detail, to }))).toEqual([
      {
        title: 'Class timetable v4 is waiting for approval',
        detail: 'Generated today · 0 hard conflicts',
        to: '/hod/review?id=2',
      },
      {
        title: 'Examination draft has 2 unresolved conflicts',
        detail: 'Student overlap between CS-363 and SE-365',
        to: '/hod/review?id=5#conflict-report',
      },
      {
        title: '3 teacher correction requests',
        detail: 'Newest from Dr. Rabia Abro',
        to: '/hod/review?id=2#correction-requests',
      },
    ]);
  });

  it('uses singular wording and older dates', () => {
    const [item] = buildAttentionItems(
      [{ timetable: timetable(2), report: report(2, ['x']) }],
      [],
      undefined,
      new Date('2026-11-24T12:00:00'),
    );
    expect(item?.detail).toBe('Generated on Sat · 1 hard conflict');
  });

  it('is empty when nothing needs attention', () => {
    expect(
      buildAttentionItems([{ timetable: timetable(5), report: report(5, []) }], [], undefined, now),
    ).toEqual([]);
  });
});

describe('exportFileName', () => {
  it('names the download after the timetable', () => {
    expect(exportFileName(timetable(1), 'xlsx')).toBe('class_timetable_semester_6_v3.xlsx');
    expect(exportFileName(timetable(4), 'pdf')).toBe('examination_timetable_semester_6_v2.pdf');
  });
});

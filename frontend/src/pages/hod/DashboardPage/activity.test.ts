import { describe, expect, it } from 'vitest';
import { createMockDb } from '@/mocks/data';
import type { ChangeHistory } from '@/types';
import { describeChange, resolveTimetableSubject } from './activity';

const db = createMockDb();
const seeded = (id: number) => {
  const change = db.changeHistory.find((c) => c.change_id === id);
  if (!change) throw new Error(`missing change ${id}`);
  return change;
};

const change = (overrides: Partial<ChangeHistory>): ChangeHistory => ({
  change_id: 99,
  entry_id: 212,
  changed_by: 1,
  changed_by_name: 'Dr. Farhan Shaikh',
  changed_by_role: 'DEPARTMENT_HEAD',
  old_values: {},
  new_values: {},
  description: 'SE-362 · Tue 12:00',
  changed_at: '2026-11-21T10:00:00',
  ...overrides,
});

describe('describeChange (seeded change history)', () => {
  it.each([
    [6, 'generated Class timetable v4 for Semester 6.'],
    [5, 'moved SE-362 · Tue 12:00 from Room 112 to Room 204 (single entry edit).'],
    [
      4,
      'changed the time of HU-366 · Mon 13:30 from 12:00 – 13:30 to 13:30 – 15:00 (single entry edit).',
    ],
    [3, 'rejected Examination timetable v1: "Two papers overlap for batch 2023".'],
    [2, 'published Class timetable v3 for Semester 6.'],
    [1, 'approved Class timetable v3 for Semester 6.'],
  ])('change %i', (id, action) => {
    expect(describeChange(seeded(id), db.timetables)).toEqual({
      actor: 'Dr. Farhan Shaikh',
      action,
    });
  });

  it('keeps the description when the timetable list is not available', () => {
    expect(describeChange(seeded(2)).action).toBe('published Timetable v3.');
  });
});

describe('describeChange (entry edits from the API)', () => {
  it('merges start and end time into one 24-hour range', () => {
    const c = change({
      old_values: { start_time: '12:00', end_time: '13:30' },
      new_values: { start_time: '13:30', end_time: '15:00' },
    });
    expect(describeChange(c).action).toBe(
      'changed the time of SE-362 · Tue 12:00 from 12:00 – 13:30 to 13:30 – 15:00 (single entry edit).',
    );
  });

  it('describes room, teacher and date changes', () => {
    expect(
      describeChange(
        change({ old_values: { room_name: 'Room 112' }, new_values: { room_name: 'Room 204' } }),
      ).action,
    ).toBe('moved SE-362 · Tue 12:00 from Room 112 to Room 204 (single entry edit).');
    expect(
      describeChange(
        change({
          old_values: { teacher_name: 'Ms. Hina Soomro' },
          new_values: { teacher_name: 'Dr. Sana Memon' },
        }),
      ).action,
    ).toBe(
      'reassigned SE-362 · Tue 12:00 from Ms. Hina Soomro to Dr. Sana Memon (single entry edit).',
    );
    expect(
      describeChange(
        change({ old_values: { date: '2026-09-01' }, new_values: { date: '2026-09-03' } }),
      ).action,
    ).toBe('moved SE-362 · Tue 12:00 from 01 Sep 2026 to 03 Sep 2026 (single entry edit).');
  });

  it('lists several changed fields in one sentence', () => {
    const c = change({
      old_values: { room_name: 'Room 112', date: '2026-09-01' },
      new_values: { room_name: 'Room 204', date: '2026-09-03' },
    });
    expect(describeChange(c).action).toBe(
      'edited SE-362 · Tue 12:00: room from Room 112 to Room 204, date from 01 Sep 2026 to 03 Sep 2026 (single entry edit).',
    );
  });

  it('falls back to a neutral actor name', () => {
    expect(describeChange(change({ changed_by_name: undefined })).actor).toBe('Someone');
  });
});

describe('describeChange (status changes)', () => {
  it('describes sending to review', () => {
    const c = change({
      entry_id: null,
      description: 'Timetable v4',
      old_values: { status: 'Draft generated' },
      new_values: { status: 'Pending approval' },
    });
    expect(describeChange(c, db.timetables).action).toBe(
      'sent Class timetable v4 for Semester 6 to review.',
    );
  });

  it('quotes the rejection reason when the API sends one', () => {
    const c = change({
      entry_id: null,
      description: 'Examination timetable v1',
      old_values: { status: 'Pending approval' },
      new_values: { status: 'Rejected', reason: 'Two papers overlap for batch 2023' },
    });
    expect(describeChange(c, db.timetables).action).toBe(
      'rejected Examination timetable v1: "Two papers overlap for batch 2023".',
    );
  });

  it('keeps the plain text of unknown status changes', () => {
    const c = change({
      entry_id: null,
      description: 'Timetable v4',
      old_values: { status: 'Approved' },
      new_values: { status: 'Archived' },
    });
    expect(describeChange(c).action).toBe('changed Timetable v4 from Approved to Archived.');
  });
});

describe('resolveTimetableSubject', () => {
  it('keeps the description when two timetables match', () => {
    // Class v3 is published and the examination v3 is a draft: both may have been generated.
    expect(resolveTimetableSubject('Timetable v3', 'draft generated', db.timetables)).toBe(
      'Timetable v3',
    );
  });

  it('uses the kind given in the description', () => {
    expect(resolveTimetableSubject('Examination timetable v3', 'published', db.timetables)).toBe(
      'Examination timetable v3 for Semester 6',
    );
  });
});

import { describe, expect, it } from 'vitest';
import {
  END_DATE_AFTER_START_MESSAGE,
  generateSchema,
  isValidIsoDate,
  toGenerateRequest,
  type GenerateFormValues,
} from './generateSchema';
import {
  defaultDatesFor,
  durationText,
  examDurationText,
  pluralConflicts,
  resultSubtitle,
  sortEntries,
} from './generateUtils';
import type { Timetable, TimetableEntry } from '@/types';

const valid: GenerateFormValues = {
  timetable_type: 'CLASS',
  department_id: '1',
  semester: '6',
  start_date: '2026-09-01',
  end_date: '2027-01-15',
  exam_duration: '180',
};

function endDateIssues(values: GenerateFormValues) {
  const result = generateSchema.safeParse(values);
  if (result.success) return [];
  return result.error.issues.filter((i) => i.path.join('.') === 'end_date').map((i) => i.message);
}

describe('generateSchema', () => {
  it('accepts valid settings and converts them for the API', () => {
    const result = generateSchema.safeParse(valid);
    expect(result.success).toBe(true);
    expect(toGenerateRequest(valid)).toEqual({
      timetable_type: 'CLASS',
      department_id: 1,
      semester: 6,
      start_date: '2026-09-01',
      end_date: '2027-01-15',
    });
    // The exam duration only belongs to examination timetables.
    expect(toGenerateRequest(valid)).not.toHaveProperty('exam_duration_minutes');
  });

  it('sends the exam duration in minutes for examination timetables (FR-25)', () => {
    const exam: GenerateFormValues = {
      ...valid,
      timetable_type: 'EXAMINATION',
      exam_duration: '120',
    };
    expect(generateSchema.safeParse(exam).success).toBe(true);
    expect(toGenerateRequest(exam)).toMatchObject({
      timetable_type: 'EXAMINATION',
      exam_duration_minutes: 120,
    });
  });

  it('rejects an exam duration that is not offered', () => {
    const result = generateSchema.safeParse({ ...valid, exam_duration: '45' });
    expect(result.success).toBe(false);
    expect(result.success ? [] : result.error.issues.map((i) => i.message)).toContain(
      'Choose an exam duration.',
    );
  });

  it('rejects an end date equal to the start date', () => {
    expect(endDateIssues({ ...valid, end_date: valid.start_date })).toEqual([
      END_DATE_AFTER_START_MESSAGE,
    ]);
  });

  it('rejects an end date before the start date', () => {
    expect(endDateIssues({ ...valid, start_date: '2027-01-15', end_date: '2026-09-01' })).toEqual([
      END_DATE_AFTER_START_MESSAGE,
    ]);
  });

  it('requires both dates and real calendar dates', () => {
    const result = generateSchema.safeParse({ ...valid, start_date: '', end_date: '2026-02-31' });
    expect(result.success).toBe(false);
    const messages = result.success ? [] : result.error.issues.map((i) => i.message);
    expect(messages).toContain('Enter a start date.');
    expect(messages).toContain('Enter a valid date.');
    expect(messages).not.toContain(END_DATE_AFTER_START_MESSAGE);
  });

  it('rejects unknown semesters and departments', () => {
    expect(generateSchema.safeParse({ ...valid, semester: '9' }).success).toBe(false);
    expect(generateSchema.safeParse({ ...valid, department_id: '' }).success).toBe(false);
  });

  it('validates ISO dates', () => {
    expect(isValidIsoDate('2026-09-01')).toBe(true);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
    expect(isValidIsoDate('01/09/2026')).toBe(false);
  });
});

describe('generate helpers', () => {
  const timetable = (over: Partial<Timetable>): Timetable => ({
    timetable_id: 1,
    department_id: 1,
    semester: 6,
    timetable_type: 'EXAMINATION',
    version: 1,
    status: 'PUBLISHED',
    ...over,
  });

  it('uses the newest timetable of the same kind for the default dates', () => {
    const list = [
      timetable({ version: 1, start_date: '2026-05-01', end_date: '2026-05-10' }),
      timetable({ timetable_id: 2, version: 2, start_date: '2027-01-04', end_date: '2027-01-15' }),
      timetable({ timetable_id: 3, semester: 4, version: 9, start_date: '2030-01-01' }),
    ];
    expect(defaultDatesFor('EXAMINATION', list, 1, 6)).toEqual({
      start_date: '2027-01-04',
      end_date: '2027-01-15',
    });
    expect(defaultDatesFor('CLASS', list, 1, 6)).toEqual({
      start_date: '2026-09-01',
      end_date: '2027-01-15',
    });
  });

  it('sorts entries by day then time', () => {
    const entry = (id: number, day: TimetableEntry['day'], start: string) =>
      ({
        entry_id: id,
        day,
        start_time: start,
        date: '2026-09-01',
        course_code: 'X',
      }) as TimetableEntry;
    const sorted = sortEntries([
      entry(1, 'TUESDAY', '08:30'),
      entry(2, 'MONDAY', '13:30'),
      entry(3, 'MONDAY', '08:30'),
    ]);
    expect(sorted.map((e) => e.entry_id)).toEqual([3, 2, 1]);
  });

  it('describes exam durations in words', () => {
    expect(durationText(90)).toBe('1 hour 30 minutes');
    expect(durationText(120)).toBe('2 hours');
    expect(durationText(45)).toBe('45 minutes');

    const paper = (start: string, end: string) =>
      ({ start_time: start, end_time: end }) as TimetableEntry;
    expect(examDurationText([paper('08:30', '11:30'), paper('13:30', '16:30')])).toBe(
      'Exam duration 3 hours',
    );
    expect(examDurationText([paper('13:30', '16:30'), paper('08:30', '10:30')])).toBe(
      'Exam durations 2 hours, 3 hours',
    );
    expect(examDurationText([])).toBeUndefined();
  });

  it('adds the paper length to the examination subtitle only', () => {
    const papers = [{ start_time: '08:30', end_time: '11:30' } as TimetableEntry];
    const exam = timetable({ start_date: '2027-01-04', end_date: '2027-01-15' });
    expect(resultSubtitle(exam, 'Software Engineering', papers)).toBe(
      'Software Engineering · Semester 6 · Examination period · 04 Jan 2027 – 15 Jan 2027 · Exam duration 3 hours',
    );
    expect(resultSubtitle({ ...exam, timetable_type: 'CLASS' }, undefined, papers)).toBe(
      'Semester 6 · Mon – Fri weekly · 04 Jan 2027 – 15 Jan 2027',
    );
  });

  it('pluralises conflicts', () => {
    expect(pluralConflicts(0)).toBe('0 conflicts');
    expect(pluralConflicts(1)).toBe('1 conflict');
    expect(pluralConflicts(2)).toBe('2 conflicts');
  });
});

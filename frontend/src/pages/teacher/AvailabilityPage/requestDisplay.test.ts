import { describe, expect, it } from 'vitest';
import type { CorrectionRequest, TimetableEntry } from '@/types';
import {
  FALLBACK_REQUEST_TITLE,
  formatSentWhen,
  parseEntryLabel,
  requestMeta,
  requestRemark,
  requestTitle,
  sortRequestsNewestFirst,
} from './requestDisplay';

// Sunday 22 November 2026, 09:00 local time. The week started on Monday 16 November.
const NOW = new Date(2026, 10, 22, 9, 0);

function request(overrides: Partial<CorrectionRequest> = {}): CorrectionRequest {
  return {
    request_id: 1,
    teacher_id: 'T-001',
    entry_id: 207,
    description: 'The 10:00 slot clashes with a faculty meeting.',
    status: 'PENDING',
    response: null,
    reviewed_by: null,
    created_at: '2026-11-20T15:10:00',
    change_type: 'DAY_OR_TIME',
    entry_label: 'SE-361 · Tuesday 10:00 – 11:30',
    ...overrides,
  };
}

describe('parseEntryLabel', () => {
  it('reads course, day and start time', () => {
    expect(parseEntryLabel('SE-361 · Tuesday 10:00 – 11:30')).toEqual({
      code: 'SE-361',
      day: 'Tuesday',
      start: '10:00',
    });
  });

  it('returns null for missing or unexpected labels', () => {
    expect(parseEntryLabel(undefined)).toBeNull();
    expect(parseEntryLabel('')).toBeNull();
    expect(parseEntryLabel('SE-361 on Tuesday')).toBeNull();
  });
});

describe('requestTitle', () => {
  it('builds the title from the change type and entry', () => {
    expect(requestTitle(request())).toBe('Move SE-361 from Tuesday 10:00');
    expect(
      requestTitle(
        request({ change_type: 'ROOM', entry_label: 'SE-361 · Wednesday 12:00 – 13:30' }),
      ),
    ).toBe('Change the room for SE-361 on Wednesday');
    expect(
      requestTitle(request({ change_type: 'OTHER', entry_label: 'SE-361 · Friday 13:30 – 15:00' })),
    ).toBe('Change SE-361 on Friday 13:30');
    expect(requestTitle(request({ change_type: undefined }))).toBe(
      'Change SE-361 on Tuesday 10:00',
    );
  });

  it('uses the entry when there is no label, then the description', () => {
    const entry = {
      entry_id: 207,
      course_code: 'SE-361',
      day: 'THURSDAY',
      start_time: '08:30',
      end_time: '10:00',
    } as TimetableEntry;
    expect(requestTitle(request({ entry_label: undefined }), entry)).toBe(
      'Move SE-361 from Thursday 08:30',
    );
    // The description is shown under the title, so it is not repeated as the title.
    expect(requestTitle(request({ entry_label: undefined }))).toBe(FALLBACK_REQUEST_TITLE);
    expect(requestTitle(request({ entry_label: 'unexpected label' }))).toBe('Correction request');
  });
});

describe('formatSentWhen', () => {
  it('shows the weekday and time within this week', () => {
    expect(formatSentWhen('2026-11-20T15:10:00', NOW)).toBe('Fri 15:10');
    expect(formatSentWhen('2026-11-16T08:00:00', NOW)).toBe('Mon 08:00');
    expect(formatSentWhen('2026-11-22T08:45:00', NOW)).toBe('today 08:45');
  });

  it('shows "last <Day>" for last week', () => {
    expect(formatSentWhen('2026-11-09T09:40:00', NOW)).toBe('last Mon 09:40');
    expect(formatSentWhen('2026-11-15T18:00:00', NOW)).toBe('last Sun 18:00');
  });

  it('counts calendar weeks for older requests', () => {
    expect(formatSentWhen('2026-11-07T11:00:00', NOW)).toBe('2 weeks ago');
    expect(formatSentWhen('2026-11-02T11:00:00', NOW)).toBe('2 weeks ago');
    expect(formatSentWhen('2026-10-26T11:00:00', NOW)).toBe('3 weeks ago');
  });

  it('treats a Monday as the start of a new week', () => {
    const monday = new Date(2026, 10, 23, 8, 0);
    expect(formatSentWhen('2026-11-22T08:45:00', monday)).toBe('last Sun 08:45');
  });

  it('returns an empty string for an invalid date', () => {
    expect(formatSentWhen('not a date', NOW)).toBe('');
  });
});

describe('requestMeta', () => {
  it('joins the change type and when it was sent', () => {
    expect(requestMeta(request(), NOW)).toBe('Day or time · Sent Fri 15:10');
    expect(
      requestMeta(request({ change_type: 'ROOM', created_at: '2026-11-09T09:40:00' }), NOW),
    ).toBe('Room · Sent last Mon 09:40');
    expect(requestMeta(request({ created_at: '2026-11-07T11:00:00' }), NOW)).toBe(
      'Day or time · Sent 2 weeks ago',
    );
    expect(requestMeta(request({ change_type: undefined }), NOW)).toBe('Sent Fri 15:10');
  });
});

describe('requestRemark', () => {
  it('returns the response of decided requests only', () => {
    expect(requestRemark(request())).toBeNull();
    expect(requestRemark(request({ status: 'PENDING', response: 'Not yet' }))).toBeNull();
    expect(
      requestRemark(request({ status: 'ACCEPTED', response: 'Applied in timetable version 3.' })),
    ).toBe('Applied in timetable version 3.');
    expect(requestRemark(request({ status: 'REJECTED', response: '   ' }))).toBeNull();
    expect(requestRemark(request({ status: 'REJECTED', response: null }))).toBeNull();
  });
});

describe('sortRequestsNewestFirst', () => {
  it('puts the newest request first, also across date formats', () => {
    const sorted = sortRequestsNewestFirst([
      request({ request_id: 5, created_at: '2026-11-07T11:00:00' }),
      request({ request_id: 1, created_at: '2026-11-20T15:10:00' }),
      request({ request_id: 6, created_at: new Date(2026, 10, 22, 8, 0).toISOString() }),
      request({ request_id: 4, created_at: '2026-11-09T09:40:00' }),
    ]);
    expect(sorted.map((r) => r.request_id)).toEqual([6, 1, 4, 5]);
  });
});

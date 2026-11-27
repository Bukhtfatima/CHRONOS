import { describe, expect, it } from 'vitest';
import { ApiError } from '@/api/client';
import type { ImportHistory } from '@/types';
import {
  DEFAULT_TAB,
  PERMISSION_MESSAGE,
  SAVE_NOT_FOUND_MESSAGE,
  TAB_IDS,
  buildLookups,
  deleteErrorMessage,
  emptyMessage,
  lastImportSummary,
  nextTabIndex,
  parseTab,
  saveErrorMessage,
} from './academicUtils';
import { DUPLICATE_ID_MESSAGE } from './schemas';
import { TABS } from './tabs';

describe('parseTab', () => {
  it('reads known tabs and falls back to Students', () => {
    expect(parseTab('teachers')).toBe('teachers');
    expect(parseTab('availability')).toBe('availability');
    expect(parseTab(null)).toBe(DEFAULT_TAB);
    expect(parseTab('passwords')).toBe('students');
    expect(parseTab('Teachers')).toBe('students');
  });

  it('has one tab config per tab id, in design order', () => {
    expect(TABS.map((tab) => tab.id)).toEqual([...TAB_IDS]);
    expect(TABS.map((tab) => tab.label)).toEqual([
      'Students',
      'Teachers',
      'Courses',
      'Enrollments',
      'Departments',
      'Sessions',
      'Rooms',
      'Availability',
    ]);
  });
});

describe('nextTabIndex', () => {
  it('moves with the arrow keys and wraps around', () => {
    expect(nextTabIndex(0, 'ArrowRight', 7)).toBe(1);
    expect(nextTabIndex(6, 'ArrowRight', 7)).toBe(0);
    expect(nextTabIndex(0, 'ArrowLeft', 7)).toBe(6);
    expect(nextTabIndex(3, 'ArrowLeft', 7)).toBe(2);
  });

  it('jumps with Home / End and ignores other keys', () => {
    expect(nextTabIndex(4, 'Home', 7)).toBe(0);
    expect(nextTabIndex(1, 'End', 7)).toBe(6);
    expect(nextTabIndex(1, 'Enter', 7)).toBeNull();
    expect(nextTabIndex(0, 'ArrowRight', 0)).toBeNull();
  });
});

describe('lastImportSummary', () => {
  const item: ImportHistory = {
    import_id: 4,
    uploaded_by: 2,
    file_name: 'semester6_data.xlsx',
    status: 'NEEDS_FIXES',
    total_rows: 100,
    successful_rows: 95,
    failed_rows: 5,
    uploaded_at: '2026-11-16T09:15:00',
  };

  it('matches the design text with a 24-hour time', () => {
    // Sunday 22 Nov 2026: the Monday of the same week shows as "Mon".
    const now = new Date(2026, 10, 22, 12, 0);
    expect(lastImportSummary(item, now)).toBe(
      'semester6_data.xlsx · 95 of 100 rows saved · Mon 09:15',
    );
    expect(lastImportSummary({ ...item, uploaded_at: '2026-11-22T16:05:00' }, now)).toBe(
      'semester6_data.xlsx · 95 of 100 rows saved · Today 16:05',
    );
  });

  it('leaves out the time when it is unknown', () => {
    expect(lastImportSummary({ ...item, uploaded_at: undefined })).toBe(
      'semester6_data.xlsx · 95 of 100 rows saved',
    );
  });
});

describe('buildLookups', () => {
  const lookups = buildLookups(
    [{ department_id: 1, department_name: 'Software Engineering' }],
    [
      {
        course_id: 1,
        department_id: 1,
        course_code: 'SE-361',
        course_title: 'Software Construction',
        semester: 6,
        teacher_id: 'T-001',
        weekly_sessions: 3,
        requires_lab: false,
      },
    ],
    [
      {
        teacher_id: 'T-001',
        user_id: 3,
        department_id: 1,
        designation: 'Lecturer',
        name: 'Dr. Rabia Abro',
      },
    ],
  );

  it('finds names by id', () => {
    expect(lookups.departmentName(1)).toBe('Software Engineering');
    expect(lookups.courseCode(1)).toBe('SE-361');
    expect(lookups.courseLabel(1)).toBe('SE-361 Software Construction');
    expect(lookups.teacherName('T-001')).toBe('Dr. Rabia Abro');
  });

  it('falls back to the id for records it does not know', () => {
    expect(lookups.departmentName(9)).toBe('Department 9');
    expect(lookups.courseLabel(9)).toBe('Course 9');
    expect(lookups.teacherName('T-099')).toBe('T-099');
  });
});

describe('messages', () => {
  it('says whether a search or filter found nothing', () => {
    expect(emptyMessage('students', true)).toBe('No students match your search.');
    expect(emptyMessage('students', false)).toBe('No students yet.');
  });

  it('maps save and delete errors to user-safe messages', () => {
    expect(saveErrorMessage(new ApiError(409, { detail: 'duplicate key value' }))).toBe(
      DUPLICATE_ID_MESSAGE,
    );
    expect(saveErrorMessage(new ApiError(409, null), 'This student is already enrolled.')).toBe(
      'This student is already enrolled.',
    );
    expect(saveErrorMessage(new ApiError(404, null))).toBe(SAVE_NOT_FOUND_MESSAGE);
    expect(saveErrorMessage(new ApiError(422, { detail: [{ loc: ['body'] }] }))).toBe(
      'Please check the information you entered and try again.',
    );
    expect(saveErrorMessage(new ApiError(403, null))).toBe(PERMISSION_MESSAGE);
    expect(saveErrorMessage(new Error('TypeError: x is undefined'))).toBe(
      'Something went wrong. Please try again.',
    );
    expect(deleteErrorMessage(new ApiError(403, null))).toBe(PERMISSION_MESSAGE);
    expect(deleteErrorMessage(new ApiError(404, null))).toBe('This record was already removed.');
  });
});

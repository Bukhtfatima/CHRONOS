import { describe, expect, it } from 'vitest';
import { buildLookups } from './academicUtils';
import {
  AVAILABILITY_TAB,
  COURSES_TAB,
  ENROLLMENTS_TAB,
  ROOMS_TAB,
  SESSIONS_TAB,
  sessionStatus,
  STUDENTS_TAB,
  TEACHERS_TAB,
} from './tabs';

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
      designation: 'Associate Professor',
      name: 'Engr. Amir Mal',
    },
  ],
);

describe('tab configs', () => {
  it('render student cells as in the design', () => {
    const row = {
      student_id: 'S-0001',
      roll_number: '2023-SE-001',
      name: 'Ayesha Siddiqui',
      department_id: 1,
      program: 'BS Software Engineering',
      semester: 6,
    };
    expect(STUDENTS_TAB.columns.map((c) => c.value(row, lookups))).toEqual([
      'S-0001',
      '2023-SE-001',
      'Ayesha Siddiqui',
      'Software Engineering',
      'Semester 6',
    ]);
    expect(STUDENTS_TAB.recordLabel(row, lookups)).toBe('Ayesha Siddiqui');
  });

  it('convert form strings to API numbers and keep ids out of updates', () => {
    const values = STUDENTS_TAB.toFormValues({
      student_id: 'S-0001',
      roll_number: '2023-SE-001',
      name: 'Ayesha Siddiqui',
      department_id: 1,
      program: 'BS Software Engineering',
      semester: 6,
    });
    expect(values.semester).toBe('6');
    expect(STUDENTS_TAB.toCreateBody({ ...values, semester: '7' })).toMatchObject({
      student_id: 'S-0001',
      department_id: 1,
      semester: 7,
    });
    expect(STUDENTS_TAB.toUpdateBody(values)).not.toHaveProperty('student_id');
    expect(
      ROOMS_TAB.toCreateBody({
        room_id: 'R-401',
        room_name: 'Room 401',
        capacity: '60',
        room_type: 'LAB',
      }),
    ).toEqual({ room_id: 'R-401', room_name: 'Room 401', capacity: 60, room_type: 'LAB' });
  });

  it('send a teacher email on edit only when one was entered', () => {
    const values = {
      teacher_id: 'T-001',
      name: 'Engr. Amir Mal',
      email: '',
      password: '',
      department_id: '1',
      designation: 'Professor',
    };
    expect(TEACHERS_TAB.toUpdateBody(values)).not.toHaveProperty('email');
    expect(TEACHERS_TAB.toUpdateBody({ ...values, email: 'rabia@usindh.edu.pk' })).toHaveProperty(
      'email',
      'rabia@usindh.edu.pk',
    );
  });

  it('send a teacher password only when one was entered, never on edit', () => {
    const values = {
      teacher_id: 'T-009',
      name: 'Ms. Aisha Khan',
      email: 'aisha@usindh.edu.pk',
      password: '',
      department_id: '1',
      designation: 'Lecturer',
    };
    expect(TEACHERS_TAB.toCreateBody(values)).not.toHaveProperty('password');
    expect(TEACHERS_TAB.toCreateBody({ ...values, password: 'Secret-2026' })).toHaveProperty(
      'password',
      'Secret-2026',
    );
    expect(TEACHERS_TAB.toUpdateBody({ ...values, password: 'Secret-2026' })).not.toHaveProperty(
      'password',
    );
  });

  it('convert course scheduling fields for the API', () => {
    const values = {
      course_code: 'SE-361',
      course_title: 'Software Construction',
      department_id: '1',
      semester: '6',
      teacher_id: '',
      weekly_sessions: '2',
      requires_lab: 'yes' as const,
    };
    expect(COURSES_TAB.toCreateBody(values)).toEqual({
      course_code: 'SE-361',
      course_title: 'Software Construction',
      department_id: 1,
      semester: 6,
      teacher_id: null,
      weekly_sessions: 2,
      requires_lab: true,
    });
    expect(COURSES_TAB.toUpdateBody({ ...values, teacher_id: 'T-001' })).toMatchObject({
      teacher_id: 'T-001',
    });
  });

  it('show names instead of ids for enrollments and availability', () => {
    const enrollment = { enrollment_id: 1, student_id: 'S-0001', course_id: 1 };
    expect(ENROLLMENTS_TAB.columns.map((c) => c.value(enrollment, lookups))).toEqual([
      'S-0001',
      'SE-361 Software Construction',
    ]);
    const period = {
      availability_id: 1,
      teacher_id: 'T-001',
      day: 'MONDAY' as const,
      start_time: '08:30',
      end_time: '10:00',
    };
    expect(AVAILABILITY_TAB.columns.map((c) => c.value(period, lookups))).toEqual([
      'Engr. Amir Mal',
      'Monday',
      '08:30 – 10:00',
    ]);
  });
});

describe('SESSIONS_TAB (FR-09)', () => {
  const fall = {
    session_id: 1,
    name: 'Fall 2026',
    start_date: '2026-09-01',
    end_date: '2027-01-15',
  };

  it('sends the name and both dates', () => {
    const values = SESSIONS_TAB.toFormValues(fall);
    expect(SESSIONS_TAB.toCreateBody(values)).toEqual({
      name: 'Fall 2026',
      start_date: '2026-09-01',
      end_date: '2027-01-15',
    });
  });

  it('shows whether a session is upcoming, current or past', () => {
    expect(sessionStatus(fall, '2026-08-31')).toBe('Upcoming');
    expect(sessionStatus(fall, '2026-09-01')).toBe('Current');
    expect(sessionStatus(fall, '2027-01-15')).toBe('Current');
    expect(sessionStatus(fall, '2027-01-16')).toBe('Past');
  });
});

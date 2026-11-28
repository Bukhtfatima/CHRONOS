import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  sessionSchema,
  SESSION_DATES_MESSAGE,
  SESSION_LENGTH_MESSAGE,
  CAPACITY_NUMBER_MESSAGE,
  CAPACITY_RANGE_MESSAGE,
  END_TIME_AFTER_START_MESSAGE,
  TIME_FORMAT_MESSAGE,
  availabilitySchema,
  courseSchema,
  departmentSchema,
  enrollmentSchema,
  roomSchema,
  studentSchema,
  teacherSchema,
  INVALID_EMAIL_MESSAGE,
  studentFormSchema,
  roomFormSchema,
} from './schemas';

/** Error messages by field for a failed parse ({} when it passes). */
function errorsOf(schema: z.ZodType, value: unknown): Record<string, string> {
  const result = schema.safeParse(value);
  if (result.success) return {};
  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.');
    errors[key] ??= issue.message;
  }
  return errors;
}

const student = {
  student_id: 'S-0001',
  roll_number: '2023-SE-001',
  name: 'Ayesha Siddiqui',
  department_id: '1',
  program: 'BS Software Engineering',
  semester: '6',
};

describe('studentSchema', () => {
  it('accepts a valid student and normalises ids to upper case', () => {
    const parsed = studentSchema.parse({
      ...student,
      student_id: ' s-0121 ',
      roll_number: '2023-se-121',
    });
    expect(parsed.student_id).toBe('S-0121');
    expect(parsed.roll_number).toBe('2023-SE-121');
  });

  it('requires every field', () => {
    const errors = errorsOf(studentSchema, {
      student_id: '',
      roll_number: '',
      name: '',
      department_id: '',
      program: '',
      semester: '',
    });
    expect(errors).toEqual({
      student_id: 'Enter the student ID.',
      roll_number: 'Enter the roll number.',
      name: 'Enter the name.',
      department_id: 'Choose a department.',
      program: 'Enter the program.',
      semester: 'Choose a semester from 1 to 8.',
    });
  });

  it('rejects badly formed ids, short names and semesters outside 1–8', () => {
    expect(errorsOf(studentSchema, { ...student, student_id: 'student 1' }).student_id).toBe(
      'Use an ID like S-0001.',
    );
    expect(errorsOf(studentSchema, { ...student, roll_number: '#1' }).roll_number).toMatch(
      /2023-SE-001/,
    );
    expect(errorsOf(studentSchema, { ...student, name: 'A' }).name).toBe(
      'Use at least 2 characters.',
    );
    expect(errorsOf(studentSchema, { ...student, name: 'x'.repeat(101) }).name).toBe(
      'Use at most 100 characters.',
    );
    expect(errorsOf(studentSchema, { ...student, semester: '9' }).semester).toBeDefined();
    expect(errorsOf(studentSchema, { ...student, semester: '0' }).semester).toBeDefined();
  });
});

describe('teacherSchema', () => {
  const teacher = {
    teacher_id: 'T-007',
    name: 'Dr. Sana Memon',
    email: 'sana@usindh.edu.pk',
    password: '',
    department_id: '1',
    designation: 'Lecturer',
  };

  it('requires a valid email when creating', () => {
    expect(errorsOf(teacherSchema('create'), teacher)).toEqual({});
    expect(errorsOf(teacherSchema('create'), { ...teacher, email: '' }).email).toBe(
      'Enter the teacher’s email address.',
    );
    expect(errorsOf(teacherSchema('create'), { ...teacher, email: 'not-an-email' }).email).toBe(
      'Enter a valid email address.',
    );
  });

  it('lets the email stay empty when editing, but checks it when given', () => {
    expect(errorsOf(teacherSchema('edit'), { ...teacher, email: '' })).toEqual({});
    expect(errorsOf(teacherSchema('edit'), { ...teacher, email: 'nope' }).email).toBe(
      INVALID_EMAIL_MESSAGE,
    );
    // A blank value means "keep the current email", not "Invalid input".
    expect(errorsOf(teacherSchema('edit'), { ...teacher, email: '   ' })).toEqual({});
    expect(teacherSchema('edit').parse({ ...teacher, email: '  ' }).email).toBe('');
  });

  it('accepts an empty first password, but checks one that is given (NFR-15)', () => {
    expect(errorsOf(teacherSchema('create'), { ...teacher, password: '' })).toEqual({});
    expect(errorsOf(teacherSchema('create'), { ...teacher, password: 'Secret-2026' })).toEqual({});
    expect(errorsOf(teacherSchema('create'), { ...teacher, password: 'short' }).password).toBe(
      'Use at least 8 characters.',
    );
    expect(
      errorsOf(teacherSchema('create'), { ...teacher, password: 'alllowercase1' }).password,
    ).toBe('Include at least one uppercase letter.');
  });

  it('requires the designation', () => {
    expect(errorsOf(teacherSchema('create'), { ...teacher, designation: ' ' }).designation).toBe(
      'Enter the designation.',
    );
  });
});

describe('courseSchema', () => {
  const course = {
    course_code: 'se-361',
    course_title: 'Software Construction',
    department_id: '1',
    semester: '6',
    teacher_id: '',
    weekly_sessions: '3',
    requires_lab: 'no',
  };

  it('accepts codes like SE-361 and upper-cases them', () => {
    expect(courseSchema.parse(course).course_code).toBe('SE-361');
  });

  it('allows no teacher yet, but checks classes per week and the lab choice', () => {
    expect(errorsOf(courseSchema, course)).toEqual({});
    const errors = errorsOf(courseSchema, { ...course, weekly_sessions: '11', requires_lab: '' });
    expect(errors.weekly_sessions).toBe('Choose 1 to 10 classes per week.');
    expect(errors.requires_lab).toBe('Choose whether the course needs a lab.');
  });

  it('accepts a lab course code with a letter, e.g. SE-361L', () => {
    expect(courseSchema.parse({ ...course, course_code: 'se-361l' }).course_code).toBe('SE-361L');
  });

  it('rejects other code formats', () => {
    for (const code of ['SE361', 'S-361', 'SE-36', 'SOFTW-361']) {
      expect(errorsOf(courseSchema, { ...course, course_code: code }).course_code).toBe(
        'Use a course code like SE-361, or SE-361L for a lab.',
      );
    }
  });
});

describe('enrollmentSchema and departmentSchema', () => {
  it('needs a student ID and a course', () => {
    expect(errorsOf(enrollmentSchema, { student_id: '', course_id: '' })).toEqual({
      student_id: 'Enter the student ID.',
      course_id: 'Choose a course.',
    });
    expect(errorsOf(enrollmentSchema, { student_id: 'S-0001', course_id: '3' })).toEqual({});
  });

  it('needs a department name of 2 to 100 characters', () => {
    expect(errorsOf(departmentSchema, { department_name: '' }).department_name).toBe(
      'Enter the department name.',
    );
    expect(errorsOf(departmentSchema, { department_name: 'X' }).department_name).toBe(
      'Use at least 2 characters.',
    );
    expect(errorsOf(departmentSchema, { department_name: 'Mathematics' })).toEqual({});
  });
});

describe('roomSchema – capacity', () => {
  const room = { room_id: 'R-401', room_name: 'Room 401', capacity: '60', room_type: 'LECTURE' };

  it('accepts whole numbers from 1 to 1000', () => {
    expect(errorsOf(roomSchema, room)).toEqual({});
    expect(errorsOf(roomSchema, { ...room, capacity: '1' })).toEqual({});
    expect(errorsOf(roomSchema, { ...room, capacity: '1000' })).toEqual({});
  });

  it('rejects text, decimals and negative numbers with the number message', () => {
    for (const capacity of ['abc', '12.5', '-5', '6 0']) {
      expect(errorsOf(roomSchema, { ...room, capacity }).capacity).toBe(CAPACITY_NUMBER_MESSAGE);
    }
  });

  it('rejects 0 and values over 1000 with the range message', () => {
    expect(errorsOf(roomSchema, { ...room, capacity: '0' }).capacity).toBe(CAPACITY_RANGE_MESSAGE);
    expect(errorsOf(roomSchema, { ...room, capacity: '1001' }).capacity).toBe(
      CAPACITY_RANGE_MESSAGE,
    );
  });

  it('requires a known room type', () => {
    expect(errorsOf(roomSchema, { ...room, room_type: 'GARDEN' }).room_type).toBe(
      'Choose a room type.',
    );
  });
});

describe('availabilitySchema', () => {
  const slot = { teacher_id: 'T-001', day: 'MONDAY', start_time: '08:30', end_time: '10:00' };

  it('accepts a valid 24-hour period', () => {
    expect(errorsOf(availabilitySchema, slot)).toEqual({});
  });

  it('needs the end time after the start time', () => {
    expect(errorsOf(availabilitySchema, { ...slot, end_time: '08:30' }).end_time).toBe(
      END_TIME_AFTER_START_MESSAGE,
    );
    expect(
      errorsOf(availabilitySchema, { ...slot, start_time: '13:30', end_time: '12:00' }).end_time,
    ).toBe(END_TIME_AFTER_START_MESSAGE);
  });

  it('rejects 12-hour and malformed times', () => {
    expect(errorsOf(availabilitySchema, { ...slot, start_time: '8:30' }).start_time).toBe(
      TIME_FORMAT_MESSAGE,
    );
    expect(errorsOf(availabilitySchema, { ...slot, end_time: '10:00 PM' }).end_time).toBe(
      TIME_FORMAT_MESSAGE,
    );
    expect(errorsOf(availabilitySchema, { ...slot, end_time: '24:00' }).end_time).toBe(
      TIME_FORMAT_MESSAGE,
    );
  });

  it('requires a teacher and a day', () => {
    const errors = errorsOf(availabilitySchema, { ...slot, teacher_id: '', day: '' });
    expect(errors.teacher_id).toBe('Choose a teacher.');
    expect(errors.day).toBe('Choose a day.');
  });
});

describe('edit-mode schemas', () => {
  it('do not re-check the read-only id, but still check it when adding', () => {
    const student = {
      student_id: 'legacy_7',
      roll_number: '2023-SE-007',
      name: 'Ayesha Siddiqui',
      department_id: '1',
      program: 'BS Software Engineering',
      semester: '6',
    };
    expect(studentFormSchema('edit').safeParse(student).success).toBe(true);
    expect(studentFormSchema('create').safeParse(student).success).toBe(false);
    const room = { room_id: 'LAB2', room_name: 'Old Lab', capacity: '30', room_type: 'LAB' };
    expect(roomFormSchema('edit').safeParse(room).success).toBe(true);
    expect(roomFormSchema('create').safeParse(room).success).toBe(false);
    const teacher = {
      teacher_id: 'teacher-1',
      name: 'Dr. Sana Memon',
      email: '',
      password: '',
      department_id: '1',
      designation: 'Lecturer',
    };
    expect(teacherSchema('edit').safeParse(teacher).success).toBe(true);
    expect(teacherSchema('create').safeParse(teacher).success).toBe(false);
  });
});

describe('sessionSchema (FR-09)', () => {
  const fall = { name: 'Fall 2026', start_date: '2026-09-01', end_date: '2027-01-15' };

  it('accepts a normal term', () => {
    expect(errorsOf(sessionSchema, fall)).toEqual({});
  });

  it('needs a name and both dates', () => {
    const errors = errorsOf(sessionSchema, { name: '', start_date: '', end_date: '' });
    expect(errors.name).toBe('Enter the session name, e.g. Fall 2026.');
    expect(errors.start_date).toBe('Enter the start date.');
    expect(errors.end_date).toBe('Enter the end date.');
  });

  it('needs the end after the start and at most one year', () => {
    expect(errorsOf(sessionSchema, { ...fall, end_date: '2026-09-01' }).end_date).toBe(
      SESSION_DATES_MESSAGE,
    );
    expect(errorsOf(sessionSchema, { ...fall, end_date: '2027-12-31' }).end_date).toBe(
      SESSION_LENGTH_MESSAGE,
    );
    expect(errorsOf(sessionSchema, { ...fall, start_date: '2026-13-40' }).start_date).toBe(
      'Enter a valid date.',
    );
  });
});

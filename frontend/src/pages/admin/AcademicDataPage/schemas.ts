import { z } from 'zod';
import { ROOM_TYPES, WEEKDAYS } from '@/types';
import { isTime24, toMinutes } from '@/utils/time';
import { emailSchema, newPasswordSchema } from '@/utils/validation';

/**
 * Zod rules for the Add / Edit record forms (FR-06 – FR-13). Form values stay strings because
 * they come from text inputs and native selects; the tab configs convert them for the API.
 * These rules only help the user: the FastAPI backend validates every record again (NFR-19).
 */

export type FormMode = 'create' | 'edit';

/** Semesters a record can belong to ("Semester 1" … "Semester 8"). */
export const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
/** Classes per week a course can have (the backend allows 1–10). */
export const WEEKLY_SESSIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export const DEFAULT_PROGRAM = 'BS Software Engineering';

export const DUPLICATE_ID_MESSAGE = 'A record with this ID already exists.';
/** 409 Conflict text per tab: what "already exists" means differs between the records. */
export const DUPLICATE_MESSAGES = {
  students: 'A student with this student ID or roll number already exists.',
  teachers: 'A teacher with this teacher ID or email already exists.',
  courses: 'A course with this course code already exists.',
  enrollments: 'This student is already enrolled in this course.',
  departments: 'A department with this name already exists.',
  rooms: 'A room with this room ID already exists.',
  sessions: 'This name is already used, or the dates overlap another session.',
  availability: 'This period overlaps another availability period of the teacher.',
} as const;
export const END_TIME_AFTER_START_MESSAGE = 'End time must be after the start time.';
export const CAPACITY_NUMBER_MESSAGE = 'Capacity must be a whole number, e.g. 60.';
export const CAPACITY_RANGE_MESSAGE = 'Capacity must be between 1 and 1000.';
export const TIME_FORMAT_MESSAGE = 'Use 24-hour HH:MM, e.g. 08:30.';

/** Institutional IDs such as S-0001, T-001, R-112, L-001 (letters, optional dash, digits). */
export const RECORD_ID_PATTERN = /^[A-Z]{1,3}-?\d{3,6}$/;
/** Roll numbers such as 2023-SE-001. */
export const ROLL_NUMBER_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,29}$/;
/** Course codes such as SE-361. */
/** Course codes such as SE-361, with an optional letter for a separate lab course: SE-361L. */
export const COURSE_CODE_PATTERN = /^[A-Z]{2,4}-\d{3}[A-Z]?$/;

const DIGITS = /^\d+$/;

const recordId = (what: string, example: string) =>
  z
    .string()
    .trim()
    .toUpperCase()
    .min(1, `Enter the ${what}.`)
    .regex(RECORD_ID_PATTERN, `Use an ID like ${example}.`);

const text = (requiredMessage: string, max: number, min = 1) =>
  z
    .string()
    .trim()
    .min(1, requiredMessage)
    .min(min, `Use at least ${min} characters.`)
    .max(max, `Use at most ${max} characters.`);

const personName = () => text('Enter the name.', 100, 2);

const department = () => z.string().regex(DIGITS, 'Choose a department.');

const semester = () =>
  z.string().refine((value) => SEMESTERS.some((s) => String(s) === value), {
    message: 'Choose a semester from 1 to 8.',
  });

const time = (requiredMessage: string) =>
  z.string().trim().min(1, requiredMessage).refine(isTime24, {
    message: TIME_FORMAT_MESSAGE,
    abort: true,
  });

/* ---- Students ---- */

export const studentSchema = z.object({
  student_id: recordId('student ID', 'S-0001'),
  roll_number: z
    .string()
    .trim()
    .toUpperCase()
    .min(1, 'Enter the roll number.')
    .regex(ROLL_NUMBER_PATTERN, 'Use letters, numbers and dashes, e.g. 2023-SE-001.'),
  name: personName(),
  department_id: department(),
  program: text('Enter the program.', 100),
  semester: semester(),
});
export type StudentFormValues = z.infer<typeof studentSchema>;

/**
 * On edit the id is read-only and never sent (toUpdateBody leaves it out), so it is not checked
 * again: a stored id in another format must not block saving the fields the user can change.
 */
const lockedId = () => z.string();

export function studentFormSchema(mode: FormMode) {
  return mode === 'edit' ? studentSchema.extend({ student_id: lockedId() }) : studentSchema;
}

/* ---- Teachers ---- */

const teacherBase = {
  name: personName(),
  department_id: department(),
  designation: text('Enter the designation.', 100),
};

export const INVALID_EMAIL_MESSAGE = 'Enter a valid email address.';

/** Same rule as the shared email schema, worded for someone entering another person's email. */
const teacherEmail = z
  .string()
  .trim()
  .min(1, 'Enter the teacher’s email address.')
  .pipe(emailSchema);

/**
 * On edit an empty (or blank) email keeps the current one. A union would report a blank value
 * as "Invalid input", so the optional email is trimmed first and then checked when given.
 */
const optionalTeacherEmail = z
  .string()
  .trim()
  .refine((value) => value === '' || emailSchema.safeParse(value).success, INVALID_EMAIL_MESSAGE);

/**
 * Optional first password, checked against NFR-15 when given. On edit the field is hidden and
 * never sent: the Administrator resets passwords on the Users page.
 */
const optionalPassword = z.string().superRefine((value, ctx) => {
  if (value === '') return;
  const result = newPasswordSchema.safeParse(value);
  if (!result.success) {
    ctx.addIssue({
      code: 'custom',
      message: result.error.issues[0]?.message ?? 'Enter a stronger password.',
    });
  }
});

/** The email is needed to create the teacher's login account; on edit it may stay empty. */
export function teacherSchema(mode: FormMode) {
  return z.object({
    teacher_id: mode === 'edit' ? lockedId() : recordId('teacher ID', 'T-001'),
    ...teacherBase,
    email: mode === 'create' ? teacherEmail : optionalTeacherEmail,
    password: mode === 'create' ? optionalPassword : z.string(),
  });
}
export type TeacherFormValues = z.infer<ReturnType<typeof teacherSchema>>;

/* ---- Courses ---- */

export const courseSchema = z.object({
  course_code: z
    .string()
    .trim()
    .toUpperCase()
    .min(1, 'Enter the course code.')
    .regex(COURSE_CODE_PATTERN, 'Use a course code like SE-361, or SE-361L for a lab.'),
  course_title: text('Enter the course title.', 150, 2),
  department_id: department(),
  semester: semester(),
  teacher_id: z.string(),
  weekly_sessions: z.string().refine((value) => WEEKLY_SESSIONS.some((n) => String(n) === value), {
    message: 'Choose 1 to 10 classes per week.',
  }),
  requires_lab: z.enum(['yes', 'no'], { message: 'Choose whether the course needs a lab.' }),
});
export type CourseFormValues = z.infer<typeof courseSchema>;

/* ---- Enrollments ---- */

export const enrollmentSchema = z.object({
  student_id: recordId('student ID', 'S-0001'),
  course_id: z.string().regex(DIGITS, 'Choose a course.'),
});
export type EnrollmentFormValues = z.infer<typeof enrollmentSchema>;

/* ---- Departments ---- */

export const departmentSchema = z.object({
  department_name: text('Enter the department name.', 100, 2),
});
export type DepartmentFormValues = z.infer<typeof departmentSchema>;

/* ---- Rooms ---- */

export const roomSchema = z.object({
  room_id: recordId('room ID', 'R-112'),
  room_name: text('Enter the room name.', 50),
  capacity: z
    .string()
    .trim()
    .min(1, 'Enter the capacity.')
    .regex(DIGITS, { message: CAPACITY_NUMBER_MESSAGE, abort: true })
    .refine((value) => Number(value) >= 1 && Number(value) <= 1000, CAPACITY_RANGE_MESSAGE),
  room_type: z.enum(ROOM_TYPES, { message: 'Choose a room type.' }),
});
export type RoomFormValues = z.infer<typeof roomSchema>;

export function roomFormSchema(mode: FormMode) {
  return mode === 'edit' ? roomSchema.extend({ room_id: lockedId() }) : roomSchema;
}

/* ---- Academic sessions (FR-09) ---- */

export const SESSION_DATES_MESSAGE = 'The end date must be after the start date.';
export const SESSION_LENGTH_MESSAGE = 'A session can be at most one year long.';
const MAX_SESSION_DAYS = 366;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;

const sessionDate = (requiredMessage: string) =>
  z
    .string()
    .trim()
    .min(1, requiredMessage)
    .refine((value) => ISO_DATE.test(value) && !Number.isNaN(dayNumber(value)), {
      message: 'Enter a valid date.',
      abort: true,
    });

export const sessionSchema = z
  .object({
    name: text('Enter the session name, e.g. Fall 2026.', 50, 2),
    start_date: sessionDate('Enter the start date.'),
    end_date: sessionDate('Enter the end date.'),
  })
  .superRefine((values, ctx) => {
    if (!ISO_DATE.test(values.start_date) || !ISO_DATE.test(values.end_date)) return;
    const days = dayNumber(values.end_date) - dayNumber(values.start_date);
    if (days <= 0) {
      ctx.addIssue({ code: 'custom', path: ['end_date'], message: SESSION_DATES_MESSAGE });
    } else if (days > MAX_SESSION_DAYS) {
      ctx.addIssue({ code: 'custom', path: ['end_date'], message: SESSION_LENGTH_MESSAGE });
    }
  });
export type SessionFormValues = z.infer<typeof sessionSchema>;

/* ---- Availability ---- */

export const availabilitySchema = z
  .object({
    teacher_id: z.string().min(1, 'Choose a teacher.'),
    day: z.enum(WEEKDAYS, { message: 'Choose a day.' }),
    start_time: time('Enter a start time.'),
    end_time: time('Enter an end time.'),
  })
  .refine(
    (values) =>
      !isTime24(values.start_time) ||
      !isTime24(values.end_time) ||
      toMinutes(values.end_time) > toMinutes(values.start_time),
    { path: ['end_time'], message: END_TIME_AFTER_START_MESSAGE },
  );
export type AvailabilityFormValues = z.infer<typeof availabilitySchema>;

import type { FieldValues, Path } from 'react-hook-form';
import type { z } from 'zod';
import type { SelectOption } from '@/components/Select/Select';
import type {
  ResourceCreate,
  ResourceEntity,
  ResourceKey,
  ResourceUpdate,
} from '@/hooks/useAcademicData';
import { ROOM_TYPES, WEEKDAYS } from '@/types';
import { WEEKDAY_LABELS } from '@/utils/labels';
import { formatDate, toIsoDate } from '@/utils/date';
import { formatTimeRange } from '@/utils/time';
import { ROOM_TYPE_LABELS, type LookupName, type Lookups, type TabId } from './academicUtils';
import {
  DEFAULT_PROGRAM,
  DUPLICATE_MESSAGES,
  SEMESTERS,
  WEEKLY_SESSIONS,
  availabilitySchema,
  courseSchema,
  departmentSchema,
  enrollmentSchema,
  roomFormSchema,
  sessionSchema,
  studentFormSchema,
  teacherSchema,
  type AvailabilityFormValues,
  type CourseFormValues,
  type DepartmentFormValues,
  type EnrollmentFormValues,
  type FormMode,
  type RoomFormValues,
  type SessionFormValues,
  type StudentFormValues,
  type TeacherFormValues,
} from './schemas';

/**
 * One config object per tab. The table, the Add / Edit form and the delete dialog are
 * built from it, so the seven tabs share the same code (AcademicDataPage + ResourcePanel).
 */

/** What every tab has, whatever its record type (tab strip, toolbar, texts). */
export interface TabMeta {
  id: TabId;
  /** Tab text, e.g. "Students". */
  label: string;
  /** Lower-case singular noun, e.g. "student" ("Add student", "Student added"). */
  singular: string;
  /** Lower-case plural noun, e.g. "students" ("Showing 1–10 of 120 students"). */
  plural: string;
  searchPlaceholder: string;
  /** Records have a department_id, so the department filter applies. */
  hasDepartment: boolean;
  /** Lookup lists the table cells and the form use (names and select options). */
  lookups: readonly LookupName[];
}

/** One table column. Cells are plain text (never HTML). */
export interface CellDef<T> {
  key: string;
  header: string;
  value: (row: T, lookups: Lookups) => string | number;
  nowrap?: boolean;
  width?: string;
}

interface BaseFieldDef<V extends FieldValues> {
  name: Path<V>;
  label: string;
  /** The record's id: shown read-only when editing (ids cannot change). */
  idField?: boolean;
  /** Not required when editing (e.g. a teacher's email). */
  optionalOnEdit?: boolean;
  /** Not required in either mode. */
  optional?: boolean;
  /** Shown only when adding a record (e.g. the first password). */
  createOnly?: boolean;
  hint?: string;
  editHint?: string;
}

export interface TextFieldDef<V extends FieldValues> extends BaseFieldDef<V> {
  kind: 'text';
  type?: 'text' | 'email' | 'password' | 'date';
  inputMode?: 'numeric' | 'text';
  placeholder?: string;
  maxLength?: number;
  autoComplete?: string;
}

export interface SelectFieldDef<V extends FieldValues> extends BaseFieldDef<V> {
  kind: 'select';
  options: (lookups: Lookups) => SelectOption[];
  placeholder: string;
}

export type FieldDef<V extends FieldValues> = TextFieldDef<V> | SelectFieldDef<V>;

/** Values a new record's form starts with. */
export interface FormContext {
  /** The department chosen in the filter, if any ('' otherwise). */
  departmentId: string;
}

export interface TabConfig<R extends TabId, V extends FieldValues> extends TabMeta {
  id: R;
  getId: (row: ResourceEntity<R>) => ResourceKey<R>;
  /** Short name of a record for buttons and dialogs, e.g. "Ayesha Siddiqui". */
  recordLabel: (row: ResourceEntity<R>, lookups: Lookups) => string;
  columns: ReadonlyArray<CellDef<ResourceEntity<R>>>;
  fields: ReadonlyArray<FieldDef<V>>;
  schema: (mode: FormMode) => z.ZodType<V, V>;
  /** Shown when the server answers 409 Conflict (the record already exists). */
  duplicateMessage: string;
  emptyValues: (context: FormContext) => V;
  toFormValues: (row: ResourceEntity<R>) => V;
  toCreateBody: (values: V) => ResourceCreate<R>;
  toUpdateBody: (values: V) => ResourceUpdate<R>;
}

/* ---- Shared option lists and fields ---- */

const departmentOptions = (lookups: Lookups): SelectOption[] =>
  lookups.departments.map((d) => ({ value: String(d.department_id), label: d.department_name }));

const semesterOptions = (): SelectOption[] =>
  SEMESTERS.map((s) => ({ value: String(s), label: `Semester ${s}` }));

const courseOptions = (lookups: Lookups): SelectOption[] =>
  lookups.courses.map((c) => ({
    value: String(c.course_id),
    label: `${c.course_code} ${c.course_title}`,
  }));

const teacherOptions = (lookups: Lookups): SelectOption[] =>
  lookups.teachers.map((t) => ({ value: t.teacher_id, label: t.name || t.teacher_id }));

const dayOptions = (): SelectOption[] =>
  WEEKDAYS.map((day) => ({ value: day, label: WEEKDAY_LABELS[day] }));

const roomTypeOptions = (): SelectOption[] =>
  ROOM_TYPES.map((type) => ({ value: type, label: ROOM_TYPE_LABELS[type] }));

function departmentField<V extends FieldValues & { department_id: string }>(): SelectFieldDef<V> {
  return {
    kind: 'select',
    name: 'department_id' as Path<V>,
    label: 'Department',
    options: departmentOptions,
    placeholder: 'Select a department',
  };
}

function semesterField<V extends FieldValues & { semester: string }>(): SelectFieldDef<V> {
  return {
    kind: 'select',
    name: 'semester' as Path<V>,
    label: 'Semester',
    options: semesterOptions,
    placeholder: 'Select a semester',
  };
}

const ID_HINT = 'IDs cannot be changed.';
const semesterText = (semester: number) => `Semester ${semester}`;

/* ---- Students ---- */

export const STUDENTS_TAB: TabConfig<'students', StudentFormValues> = {
  id: 'students',
  label: 'Students',
  singular: 'student',
  plural: 'students',
  searchPlaceholder: 'Search by name or ID',
  hasDepartment: true,
  lookups: ['departments'],
  getId: (row) => row.student_id,
  recordLabel: (row) => row.name || row.student_id,
  columns: [
    { key: 'student_id', header: 'Student ID', value: (r) => r.student_id, nowrap: true },
    { key: 'roll_number', header: 'Roll Number', value: (r) => r.roll_number, nowrap: true },
    { key: 'name', header: 'Name', value: (r) => r.name },
    { key: 'department', header: 'Department', value: (r, l) => l.departmentName(r.department_id) },
    { key: 'semester', header: 'Semester', value: (r) => semesterText(r.semester), nowrap: true },
  ],
  fields: [
    {
      kind: 'text',
      name: 'student_id',
      label: 'Student ID',
      idField: true,
      placeholder: 'S-0001',
      maxLength: 12,
      editHint: ID_HINT,
    },
    {
      kind: 'text',
      name: 'roll_number',
      label: 'Roll Number',
      placeholder: '2023-SE-001',
      maxLength: 30,
    },
    { kind: 'text', name: 'name', label: 'Name', maxLength: 100, autoComplete: 'off' },
    departmentField<StudentFormValues>(),
    { kind: 'text', name: 'program', label: 'Program', maxLength: 100 },
    semesterField<StudentFormValues>(),
  ],
  schema: studentFormSchema,
  duplicateMessage: DUPLICATE_MESSAGES.students,
  emptyValues: ({ departmentId }) => ({
    student_id: '',
    roll_number: '',
    name: '',
    department_id: departmentId,
    program: DEFAULT_PROGRAM,
    semester: '',
  }),
  toFormValues: (row) => ({
    student_id: row.student_id,
    roll_number: row.roll_number,
    name: row.name,
    department_id: String(row.department_id),
    program: row.program,
    semester: String(row.semester),
  }),
  toCreateBody: (v) => ({
    student_id: v.student_id,
    roll_number: v.roll_number,
    name: v.name,
    department_id: Number(v.department_id),
    program: v.program,
    semester: Number(v.semester),
  }),
  toUpdateBody: (v) => ({
    roll_number: v.roll_number,
    name: v.name,
    department_id: Number(v.department_id),
    program: v.program,
    semester: Number(v.semester),
  }),
};

/* ---- Teachers ---- */

export const TEACHERS_TAB: TabConfig<'teachers', TeacherFormValues> = {
  id: 'teachers',
  label: 'Teachers',
  singular: 'teacher',
  plural: 'teachers',
  searchPlaceholder: 'Search by name or ID',
  hasDepartment: true,
  lookups: ['departments'],
  getId: (row) => row.teacher_id,
  recordLabel: (row) => row.name || row.teacher_id,
  columns: [
    { key: 'teacher_id', header: 'Teacher ID', value: (r) => r.teacher_id, nowrap: true },
    { key: 'name', header: 'Name', value: (r) => r.name },
    { key: 'department', header: 'Department', value: (r, l) => l.departmentName(r.department_id) },
    { key: 'designation', header: 'Designation', value: (r) => r.designation },
  ],
  fields: [
    {
      kind: 'text',
      name: 'teacher_id',
      label: 'Teacher ID',
      idField: true,
      placeholder: 'T-001',
      maxLength: 12,
      editHint: ID_HINT,
    },
    { kind: 'text', name: 'name', label: 'Name', maxLength: 100, autoComplete: 'off' },
    {
      kind: 'text',
      name: 'email',
      label: 'Email',
      type: 'email',
      placeholder: 'name@university.edu',
      autoComplete: 'off',
      maxLength: 254,
      optionalOnEdit: true,
      hint: 'Used for the teacher’s CHRONOS sign-in.',
      editHint: 'Leave empty to keep the current email.',
    },
    {
      kind: 'text',
      name: 'password',
      label: 'Password',
      type: 'password',
      autoComplete: 'new-password',
      maxLength: 128,
      optional: true,
      createOnly: true,
      hint: 'At least 8 characters with an uppercase letter, a lowercase letter and a number. Leave empty to set it later on the Users page.',
    },
    departmentField<TeacherFormValues>(),
    {
      kind: 'text',
      name: 'designation',
      label: 'Designation',
      placeholder: 'Lecturer',
      maxLength: 100,
    },
  ],
  schema: teacherSchema,
  duplicateMessage: DUPLICATE_MESSAGES.teachers,
  emptyValues: ({ departmentId }) => ({
    teacher_id: '',
    name: '',
    email: '',
    password: '',
    department_id: departmentId,
    designation: '',
  }),
  toFormValues: (row) => ({
    teacher_id: row.teacher_id,
    name: row.name,
    email: '',
    password: '',
    department_id: String(row.department_id),
    designation: row.designation,
  }),
  toCreateBody: (v) => ({
    teacher_id: v.teacher_id,
    name: v.name,
    email: v.email,
    department_id: Number(v.department_id),
    designation: v.designation,
    ...(v.password ? { password: v.password } : {}),
  }),
  toUpdateBody: (v) => ({
    name: v.name,
    department_id: Number(v.department_id),
    designation: v.designation,
    ...(v.email ? { email: v.email } : {}),
  }),
};

/* ---- Courses ---- */

export const COURSES_TAB: TabConfig<'courses', CourseFormValues> = {
  id: 'courses',
  label: 'Courses',
  singular: 'course',
  plural: 'courses',
  searchPlaceholder: 'Search by code or title',
  hasDepartment: true,
  lookups: ['departments', 'teachers'],
  getId: (row) => row.course_id,
  recordLabel: (row) => `${row.course_code} ${row.course_title}`,
  columns: [
    { key: 'course_code', header: 'Course Code', value: (r) => r.course_code, nowrap: true },
    { key: 'course_title', header: 'Course Title', value: (r) => r.course_title },
    { key: 'department', header: 'Department', value: (r, l) => l.departmentName(r.department_id) },
    { key: 'semester', header: 'Semester', value: (r) => semesterText(r.semester), nowrap: true },
    {
      key: 'teacher',
      header: 'Teacher',
      value: (r, l) => (r.teacher_id ? l.teacherName(r.teacher_id) : 'Not assigned'),
    },
    {
      key: 'weekly_sessions',
      header: 'Classes / Week',
      value: (r) => (r.requires_lab ? `${r.weekly_sessions} (lab)` : r.weekly_sessions),
      nowrap: true,
    },
  ],
  fields: [
    {
      kind: 'text',
      name: 'course_code',
      label: 'Course Code',
      placeholder: 'SE-361',
      maxLength: 8,
    },
    { kind: 'text', name: 'course_title', label: 'Course Title', maxLength: 150 },
    departmentField<CourseFormValues>(),
    semesterField<CourseFormValues>(),
    {
      kind: 'select',
      name: 'teacher_id',
      label: 'Teacher',
      options: (lookups) => [{ value: '', label: 'Not assigned yet' }, ...teacherOptions(lookups)],
      placeholder: 'Select a teacher',
      optional: true,
      hint: 'The timetable generator needs a teacher for every course.',
    },
    {
      kind: 'select',
      name: 'weekly_sessions',
      label: 'Classes per Week',
      options: () => WEEKLY_SESSIONS.map((n) => ({ value: String(n), label: String(n) })),
      placeholder: 'Select a number',
    },
    {
      kind: 'select',
      name: 'requires_lab',
      label: 'Needs a Lab',
      options: () => [
        { value: 'no', label: 'No – any lecture room' },
        { value: 'yes', label: 'Yes – lab rooms only' },
      ],
      placeholder: 'Select',
    },
  ],
  schema: () => courseSchema,
  duplicateMessage: DUPLICATE_MESSAGES.courses,
  emptyValues: ({ departmentId }) => ({
    course_code: '',
    course_title: '',
    department_id: departmentId,
    semester: '',
    teacher_id: '',
    weekly_sessions: '3',
    requires_lab: 'no',
  }),
  toFormValues: (row) => ({
    course_code: row.course_code,
    course_title: row.course_title,
    department_id: String(row.department_id),
    semester: String(row.semester),
    teacher_id: row.teacher_id ?? '',
    weekly_sessions: String(row.weekly_sessions),
    requires_lab: row.requires_lab ? 'yes' : 'no',
  }),
  toCreateBody: (v) => courseBody(v),
  toUpdateBody: (v) => courseBody(v),
};

/** Form strings to the API body. An empty teacher means "not assigned yet" (null). */
function courseBody(v: CourseFormValues) {
  return {
    course_code: v.course_code,
    course_title: v.course_title,
    department_id: Number(v.department_id),
    semester: Number(v.semester),
    teacher_id: v.teacher_id || null,
    weekly_sessions: Number(v.weekly_sessions),
    requires_lab: v.requires_lab === 'yes',
  };
}

/* ---- Enrollments ---- */

export const ENROLLMENTS_TAB: TabConfig<'enrollments', EnrollmentFormValues> = {
  id: 'enrollments',
  label: 'Enrollments',
  singular: 'enrollment',
  plural: 'enrollments',
  searchPlaceholder: 'Search by student ID',
  hasDepartment: false,
  lookups: ['courses'],
  getId: (row) => row.enrollment_id,
  recordLabel: (row, l) => `${row.student_id} in ${l.courseCode(row.course_id)}`,
  columns: [
    { key: 'student_id', header: 'Student ID', value: (r) => r.student_id, nowrap: true },
    { key: 'course', header: 'Course', value: (r, l) => l.courseLabel(r.course_id) },
  ],
  fields: [
    {
      kind: 'text',
      name: 'student_id',
      label: 'Student ID',
      placeholder: 'S-0001',
      maxLength: 12,
    },
    {
      kind: 'select',
      name: 'course_id',
      label: 'Course',
      options: courseOptions,
      placeholder: 'Select a course',
    },
  ],
  schema: () => enrollmentSchema,
  duplicateMessage: DUPLICATE_MESSAGES.enrollments,
  emptyValues: () => ({ student_id: '', course_id: '' }),
  toFormValues: (row) => ({ student_id: row.student_id, course_id: String(row.course_id) }),
  toCreateBody: (v) => ({ student_id: v.student_id, course_id: Number(v.course_id) }),
  toUpdateBody: (v) => ({ student_id: v.student_id, course_id: Number(v.course_id) }),
};

/* ---- Departments ---- */

export const DEPARTMENTS_TAB: TabConfig<'departments', DepartmentFormValues> = {
  id: 'departments',
  label: 'Departments',
  singular: 'department',
  plural: 'departments',
  searchPlaceholder: 'Search by name',
  hasDepartment: false,
  lookups: [],
  getId: (row) => row.department_id,
  recordLabel: (row) => row.department_name,
  columns: [
    { key: 'department_id', header: 'Department ID', value: (r) => r.department_id, nowrap: true },
    { key: 'department_name', header: 'Department Name', value: (r) => r.department_name },
  ],
  fields: [
    {
      kind: 'text',
      name: 'department_name',
      label: 'Department Name',
      placeholder: 'Software Engineering',
      maxLength: 100,
    },
  ],
  schema: () => departmentSchema,
  duplicateMessage: DUPLICATE_MESSAGES.departments,
  emptyValues: () => ({ department_name: '' }),
  toFormValues: (row) => ({ department_name: row.department_name }),
  toCreateBody: (v) => ({ department_name: v.department_name }),
  toUpdateBody: (v) => ({ department_name: v.department_name }),
};

/* ---- Rooms ---- */

export const ROOMS_TAB: TabConfig<'rooms', RoomFormValues> = {
  id: 'rooms',
  label: 'Rooms',
  singular: 'room',
  plural: 'rooms',
  searchPlaceholder: 'Search by name or ID',
  hasDepartment: false,
  lookups: [],
  getId: (row) => row.room_id,
  recordLabel: (row) => row.room_name || row.room_id,
  columns: [
    { key: 'room_id', header: 'Room ID', value: (r) => r.room_id, nowrap: true },
    { key: 'room_name', header: 'Room Name', value: (r) => r.room_name },
    { key: 'capacity', header: 'Capacity', value: (r) => r.capacity },
    { key: 'room_type', header: 'Room Type', value: (r) => ROOM_TYPE_LABELS[r.room_type] },
  ],
  fields: [
    {
      kind: 'text',
      name: 'room_id',
      label: 'Room ID',
      idField: true,
      placeholder: 'R-112',
      maxLength: 12,
      editHint: ID_HINT,
    },
    {
      kind: 'text',
      name: 'room_name',
      label: 'Room Name',
      placeholder: 'Room 112',
      maxLength: 50,
    },
    {
      kind: 'text',
      name: 'capacity',
      label: 'Capacity',
      inputMode: 'numeric',
      placeholder: '60',
      maxLength: 4,
      hint: 'Number of seats, from 1 to 1000.',
    },
    {
      kind: 'select',
      name: 'room_type',
      label: 'Room Type',
      options: roomTypeOptions,
      placeholder: 'Select a room type',
    },
  ],
  schema: roomFormSchema,
  duplicateMessage: DUPLICATE_MESSAGES.rooms,
  emptyValues: () => ({ room_id: '', room_name: '', capacity: '', room_type: 'LECTURE' }),
  toFormValues: (row) => ({
    room_id: row.room_id,
    room_name: row.room_name,
    capacity: String(row.capacity),
    room_type: row.room_type,
  }),
  toCreateBody: (v) => ({
    room_id: v.room_id,
    room_name: v.room_name,
    capacity: Number(v.capacity),
    room_type: v.room_type,
  }),
  toUpdateBody: (v) => ({
    room_name: v.room_name,
    capacity: Number(v.capacity),
    room_type: v.room_type,
  }),
};

/* ---- Availability ---- */

export const AVAILABILITY_TAB: TabConfig<'availability', AvailabilityFormValues> = {
  id: 'availability',
  label: 'Availability',
  singular: 'availability period',
  plural: 'availability periods',
  searchPlaceholder: 'Search by teacher ID or day',
  hasDepartment: false,
  lookups: ['teachers'],
  getId: (row) => row.availability_id,
  recordLabel: (row, l) =>
    `${l.teacherName(row.teacher_id)} ${WEEKDAY_LABELS[row.day]} ${formatTimeRange(row.start_time, row.end_time)}`,
  columns: [
    { key: 'teacher', header: 'Teacher', value: (r, l) => l.teacherName(r.teacher_id) },
    { key: 'day', header: 'Day', value: (r) => WEEKDAY_LABELS[r.day] },
    {
      key: 'time',
      header: 'Time',
      value: (r) => formatTimeRange(r.start_time, r.end_time),
      nowrap: true,
    },
  ],
  fields: [
    {
      kind: 'select',
      name: 'teacher_id',
      label: 'Teacher',
      options: teacherOptions,
      placeholder: 'Select a teacher',
    },
    {
      kind: 'select',
      name: 'day',
      label: 'Day',
      options: dayOptions,
      placeholder: 'Select a day',
    },
    {
      kind: 'text',
      name: 'start_time',
      label: 'Start Time',
      placeholder: '08:30',
      maxLength: 5,
      hint: '24-hour HH:MM',
    },
    {
      kind: 'text',
      name: 'end_time',
      label: 'End Time',
      placeholder: '10:00',
      maxLength: 5,
      hint: '24-hour HH:MM',
    },
  ],
  schema: () => availabilitySchema,
  duplicateMessage: DUPLICATE_MESSAGES.availability,
  emptyValues: () => ({ teacher_id: '', day: 'MONDAY', start_time: '', end_time: '' }),
  toFormValues: (row) => ({
    teacher_id: row.teacher_id,
    day: row.day,
    start_time: row.start_time,
    end_time: row.end_time,
  }),
  toCreateBody: (v) => ({
    teacher_id: v.teacher_id,
    day: v.day,
    start_time: v.start_time,
    end_time: v.end_time,
  }),
  toUpdateBody: (v) => ({
    teacher_id: v.teacher_id,
    day: v.day,
    start_time: v.start_time,
    end_time: v.end_time,
  }),
};

/** The tab strip, in design order. */
/* ---- Academic sessions (FR-09) ---- */

/** "Current", "Upcoming" or "Past", compared with today's date. */
export function sessionStatus(
  row: { start_date: string; end_date: string },
  today: string,
): string {
  if (today < row.start_date) return 'Upcoming';
  if (today > row.end_date) return 'Past';
  return 'Current';
}

/** Today in the user's own time zone (not UTC), as YYYY-MM-DD. */
const todayIso = () => toIsoDate(new Date());

export const SESSIONS_TAB: TabConfig<'sessions', SessionFormValues> = {
  id: 'sessions',
  label: 'Sessions',
  singular: 'session',
  plural: 'sessions',
  searchPlaceholder: 'Search by name',
  hasDepartment: false,
  lookups: [],
  getId: (row) => row.session_id,
  recordLabel: (row) => row.name,
  columns: [
    { key: 'name', header: 'Session', value: (r) => r.name, nowrap: true },
    { key: 'start_date', header: 'Starts', value: (r) => formatDate(r.start_date), nowrap: true },
    { key: 'end_date', header: 'Ends', value: (r) => formatDate(r.end_date), nowrap: true },
    { key: 'status', header: 'Status', value: (r) => sessionStatus(r, todayIso()), nowrap: true },
  ],
  fields: [
    {
      kind: 'text',
      name: 'name',
      label: 'Session Name',
      placeholder: 'Fall 2026',
      maxLength: 50,
      hint: 'Shown when generating timetables, e.g. Fall 2026 or Spring 2027.',
    },
    { kind: 'text', name: 'start_date', label: 'Start Date', type: 'date' },
    {
      kind: 'text',
      name: 'end_date',
      label: 'End Date',
      type: 'date',
      hint: 'Sessions cannot overlap and last at most one year.',
    },
  ],
  schema: () => sessionSchema,
  duplicateMessage: DUPLICATE_MESSAGES.sessions,
  emptyValues: () => ({ name: '', start_date: '', end_date: '' }),
  toFormValues: (row) => ({ name: row.name, start_date: row.start_date, end_date: row.end_date }),
  toCreateBody: (v) => ({ name: v.name, start_date: v.start_date, end_date: v.end_date }),
  toUpdateBody: (v) => ({ name: v.name, start_date: v.start_date, end_date: v.end_date }),
};

export const TABS: readonly TabMeta[] = [
  STUDENTS_TAB,
  TEACHERS_TAB,
  COURSES_TAB,
  ENROLLMENTS_TAB,
  DEPARTMENTS_TAB,
  SESSIONS_TAB,
  ROOMS_TAB,
  AVAILABILITY_TAB,
];

export const tabMeta = (id: TabId): TabMeta => TABS.find((t) => t.id === id) ?? STUDENTS_TAB;

/**
 * Mock data for development, taken from docs/CHRONOS_Frontend_Designs.pdf / docs/chronos.html.
 * Timestamps have no timezone suffix, so they show as local time (matches the design).
 * Used ONLY by MSW in development and tests; never bundled into production.
 *
 * Mock sign-in accounts (password for all: Chronos2026):
 *   hod.cs@usindh.edu.pk     – Dr. Farhan Shaikh, Department Head
 *   admin@usindh.edu.pk      – Admin Office, Administrator
 *   rabia.abro@usindh.edu.pk – Dr. Rabia Abro, Teacher
 */
import type {
  AcademicSession,
  Approval,
  Availability,
  ChangeHistory,
  Classroom,
  Course,
  CorrectionRequest,
  Department,
  Enrollment,
  ImportHistory,
  ImportValidationResult,
  Student,
  Teacher,
  Time24,
  Timetable,
  TimetableEntry,
  User,
  Weekday,
} from '@/types';

export const MOCK_PASSWORD = 'Chronos2026';

export interface MockUser extends User {
  password: string;
  department_id: number | null;
  is_active?: boolean;
  created_at?: string;
  last_login_at?: string | null;
}

const DAYS: Weekday[] = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'];
export const SLOTS: Array<{ start: Time24; end: Time24 }> = [
  { start: '08:30', end: '10:00' },
  { start: '10:00', end: '11:30' },
  { start: '12:00', end: '13:30' },
  { start: '13:30', end: '15:00' },
];

const users: MockUser[] = [
  { user_id: 1, name: 'Dr. Farhan Shaikh', email: 'hod.cs@usindh.edu.pk', role: 'DEPARTMENT_HEAD' },
  { user_id: 2, name: 'Admin Office', email: 'admin@usindh.edu.pk', role: 'ADMINISTRATOR' },
  { user_id: 3, name: 'Dr. Rabia Abro', email: 'rabia.abro@usindh.edu.pk', role: 'TEACHER' },
  {
    user_id: 4,
    name: 'Engr. Imran Chandio',
    email: 'imran.chandio@usindh.edu.pk',
    role: 'TEACHER',
  },
  { user_id: 5, name: 'Dr. Sana Memon', email: 'sana.memon@usindh.edu.pk', role: 'TEACHER' },
  { user_id: 6, name: 'Ms. Hina Soomro', email: 'hina.soomro@usindh.edu.pk', role: 'TEACHER' },
  {
    user_id: 7,
    name: 'Mr. Zeeshan Leghari',
    email: 'zeeshan.leghari@usindh.edu.pk',
    role: 'TEACHER',
  },
  { user_id: 8, name: 'Ms. Nida Rajput', email: 'nida.rajput@usindh.edu.pk', role: 'TEACHER' },
].map((u) => ({
  ...(u as User),
  password: MOCK_PASSWORD,
  // Administrators belong to no department, like on the real backend.
  department_id: u.role === 'ADMINISTRATOR' ? null : 1,
  is_active: true,
  created_at: '2026-08-20T09:00:00Z',
  last_login_at: null,
}));

const departments: Department[] = [
  { department_id: 1, department_name: 'Software Engineering' },
  { department_id: 2, department_name: 'Computer Science' },
  { department_id: 3, department_name: 'Information Technology' },
];

const teachers: Teacher[] = [
  ['T-001', 3, 'Associate Professor'],
  ['T-002', 4, 'Lecturer'],
  ['T-003', 5, 'Assistant Professor'],
  ['T-004', 6, 'Lecturer'],
  ['T-005', 7, 'Lecturer'],
  ['T-006', 8, 'Lecturer'],
].map(([teacher_id, user_id, designation]) => ({
  teacher_id: teacher_id as string,
  user_id: user_id as number,
  department_id: 1,
  designation: designation as string,
  name: users.find((u) => u.user_id === user_id)?.name ?? '',
}));

/** course code -> [course_id, title, teacher_id] */
const COURSE_INFO: Record<string, [number, string, string]> = {
  'SE-361': [1, 'Software Construction', 'T-001'],
  'CS-363': [2, 'Database Systems', 'T-002'],
  'SE-365': [3, 'Web Engineering', 'T-003'],
  'SE-362': [4, 'Project Management', 'T-004'],
  'CS-364': [5, 'Computer Networks', 'T-005'],
  'HU-366': [6, 'Technical Writing', 'T-006'],
};

const courses: Course[] = Object.entries(COURSE_INFO).map(([code, [id, title, teacherId]]) => ({
  course_id: id,
  department_id: 1,
  course_code: code,
  course_title: title,
  semester: 6,
  teacher_id: teacherId,
  weekly_sessions: 3,
  requires_lab: code === 'SE-361',
}));

const sessions: AcademicSession[] = [
  { session_id: 1, name: 'Fall 2026', start_date: '2026-09-01', end_date: '2027-01-15' },
  { session_id: 2, name: 'Spring 2027', start_date: '2027-02-01', end_date: '2027-06-15' },
];

const rooms: Classroom[] = [
  { room_id: 'R-112', room_name: 'Room 112', capacity: 120, room_type: 'LECTURE' },
  { room_id: 'R-204', room_name: 'Room 204', capacity: 60, room_type: 'LECTURE' },
  { room_id: 'R-301', room_name: 'Room 301', capacity: 60, room_type: 'LECTURE' },
  { room_id: 'L-001', room_name: 'Lab 1', capacity: 40, room_type: 'LAB' },
  { room_id: 'L-002', room_name: 'Lab 2', capacity: 60, room_type: 'LAB' },
  { room_id: 'H-001', room_name: 'Exam Hall A', capacity: 150, room_type: 'EXAM_HALL' },
];

const FIRST = [
  'Ayesha',
  'Hamza',
  'Mehwish',
  'Bilal',
  'Zainab',
  'Ali',
  'Sara',
  'Usman',
  'Fatima',
  'Ahmed',
  'Hira',
  'Saad',
];
const LAST = [
  'Siddiqui',
  'Khoso',
  'Jatoi',
  'Panhwar',
  'Mangi',
  'Memon',
  'Shaikh',
  'Abbasi',
  'Laghari',
  'Qureshi',
];

const students: Student[] = Array.from({ length: 120 }, (_, i) => {
  const n = i + 1;
  // The first five match the Academic Data screen exactly.
  const name =
    i < 5 ? `${FIRST[i]} ${LAST[i]}` : `${FIRST[i % FIRST.length]} ${LAST[(i * 7) % LAST.length]}`;
  return {
    student_id: `S-${String(n).padStart(4, '0')}`,
    roll_number: `2023-SE-${String(n).padStart(3, '0')}`,
    name,
    department_id: 1,
    program: 'BS Software Engineering',
    semester: 6,
  };
});

const enrollments: Enrollment[] = students.flatMap((s, si) =>
  courses.map((c, ci) => ({
    enrollment_id: si * courses.length + ci + 1,
    student_id: s.student_id,
    course_id: c.course_id,
  })),
);

/** Dr. Rabia Abro is busy on Thursday 12:00 and 13:30 (18 of 20 slots available). */
const RABIA_BUSY = new Set(['THURSDAY-12:00', 'THURSDAY-13:30']);
const availability: Availability[] = teachers
  .flatMap((t) =>
    DAYS.flatMap((day) =>
      SLOTS.filter((s) => !(t.teacher_id === 'T-001' && RABIA_BUSY.has(`${day}-${s.start}`))).map(
        (s) => ({ day, start_time: s.start, end_time: s.end }),
      ),
    ).map((slot) => ({ ...slot, teacher_id: t.teacher_id, availability_id: 0 })),
  )
  .map((a, i) => ({ ...a, availability_id: i + 1 }));

/** Semester 6 class grid from the design: rows are time slots, columns Monday – Friday. */
const CLASS_GRID: Array<Array<[string, string] | null>> = [
  [
    ['SE-361', 'Lab 2'],
    ['CS-363', 'Room 112'],
    ['SE-365', 'Room 204'],
    ['SE-362', 'Room 204'],
    ['CS-364', 'Room 112'],
  ],
  [
    ['CS-364', 'Room 112'],
    ['SE-361', 'Lab 2'],
    ['CS-363', 'Room 112'],
    ['HU-366', 'Room 301'],
    ['SE-365', 'Room 204'],
  ],
  [
    ['SE-365', 'Room 204'],
    ['SE-362', 'Room 204'],
    ['SE-361', 'Lab 2'],
    ['CS-364', 'Room 112'],
    null,
  ],
  [
    ['HU-366', 'Room 301'],
    null,
    ['SE-362', 'Room 204'],
    ['CS-363', 'Room 112'],
    ['SE-361', 'Lab 2'],
  ],
];

/** First class dates of the term (term starts Tue 01 Sep 2026). */
const FIRST_DATE: Record<Weekday, string> = {
  MONDAY: '2026-09-07',
  TUESDAY: '2026-09-01',
  WEDNESDAY: '2026-09-02',
  THURSDAY: '2026-09-03',
  FRIDAY: '2026-09-04',
  SATURDAY: '2026-09-05',
};

function makeEntry(
  timetableId: number,
  index: number,
  code: string,
  roomName: string,
  day: Weekday,
  date: string,
  start: Time24,
  end: Time24,
): TimetableEntry {
  const [courseId, title, teacherId] = COURSE_INFO[code] ?? [0, code, ''];
  const room = rooms.find((r) => r.room_name === roomName);
  return {
    entry_id: timetableId * 100 + index,
    timetable_id: timetableId,
    course_id: courseId,
    teacher_id: teacherId,
    room_id: room?.room_id ?? '',
    date,
    day,
    start_time: start,
    end_time: end,
    course_code: code,
    course_title: title,
    teacher_name: teachers.find((t) => t.teacher_id === teacherId)?.name ?? '',
    room_name: roomName,
  };
}

function classEntries(timetableId: number): TimetableEntry[] {
  const entries: TimetableEntry[] = [];
  CLASS_GRID.forEach((row, si) =>
    row.forEach((cell, di) => {
      const day = DAYS[di];
      const slot = SLOTS[si];
      if (!cell || !day || !slot) return;
      entries.push(
        makeEntry(
          timetableId,
          entries.length + 1,
          cell[0],
          cell[1],
          day,
          FIRST_DATE[day],
          slot.start,
          slot.end,
        ),
      );
    }),
  );
  return entries;
}

/** Examination entries: one paper per course, 08:30 – 11:30, first week of January 2027. */
function examEntries(timetableId: number, withConflict: boolean): TimetableEntry[] {
  const plan: Array<[string, Weekday, string]> = [
    ['SE-361', 'MONDAY', '2027-01-04'],
    ['CS-363', 'TUESDAY', '2027-01-05'],
    ['SE-365', withConflict ? 'TUESDAY' : 'WEDNESDAY', withConflict ? '2027-01-05' : '2027-01-06'],
    ['SE-362', 'THURSDAY', '2027-01-07'],
    ['CS-364', 'FRIDAY', '2027-01-08'],
    ['HU-366', withConflict ? 'FRIDAY' : 'WEDNESDAY', withConflict ? '2027-01-08' : '2027-01-06'],
  ];
  // In the conflict-free version HU-366 is the afternoon paper on Wednesday, so no two papers
  // share a time (the published exam timetable must have zero conflicts).
  const timeFor = (code: string): [Time24, Time24] =>
    !withConflict && code === 'HU-366' ? ['12:00', '15:00'] : ['08:30', '11:30'];
  // In the conflicting draft the overlapping papers sit in different rooms, so the only
  // conflicts are the 2 student overlaps shown on the dashboard.
  const roomFor = (code: string) =>
    withConflict && (code === 'SE-365' || code === 'HU-366') ? 'Room 112' : 'Exam Hall A';
  return plan.map(([code, day, date], i) =>
    makeEntry(timetableId, i + 1, code, roomFor(code), day, date, ...timeFor(code)),
  );
}

const timetables: Timetable[] = [
  {
    timetable_id: 1,
    department_id: 1,
    semester: 6,
    timetable_type: 'CLASS',
    version: 3,
    status: 'PUBLISHED',
    start_date: '2026-09-01',
    end_date: '2027-01-15',
    created_at: '2026-11-14T09:00:00',
    published_at: '2026-11-16T10:42:00',
  },
  {
    timetable_id: 2,
    department_id: 1,
    semester: 6,
    timetable_type: 'CLASS',
    version: 4,
    status: 'PENDING_APPROVAL',
    start_date: '2026-09-01',
    end_date: '2027-01-15',
    created_at: '2026-11-21T09:30:00',
    published_at: null,
  },
  {
    timetable_id: 3,
    department_id: 1,
    semester: 6,
    timetable_type: 'EXAMINATION',
    version: 1,
    status: 'REJECTED',
    start_date: '2027-01-04',
    end_date: '2027-01-15',
    created_at: '2026-11-19T14:00:00',
    published_at: null,
  },
  {
    timetable_id: 4,
    department_id: 1,
    semester: 6,
    timetable_type: 'EXAMINATION',
    version: 2,
    status: 'PUBLISHED',
    start_date: '2027-01-04',
    end_date: '2027-01-15',
    created_at: '2026-11-20T09:00:00',
    published_at: '2026-11-20T16:30:00',
  },
  {
    timetable_id: 5,
    department_id: 1,
    semester: 6,
    timetable_type: 'EXAMINATION',
    version: 3,
    status: 'DRAFT',
    start_date: '2027-01-04',
    end_date: '2027-01-15',
    created_at: '2026-11-21T08:45:00',
    published_at: null,
  },
];

const entries: TimetableEntry[] = [
  ...classEntries(1),
  ...classEntries(2),
  ...examEntries(3, true),
  ...examEntries(4, false),
  ...examEntries(5, true),
];

const approvals: Approval[] = [
  {
    approval_id: 1,
    timetable_id: 1,
    reviewer_id: 1,
    decision: 'APPROVED',
    reason: null,
    decided_at: '2026-11-16T10:30:00',
  },
  {
    approval_id: 2,
    timetable_id: 3,
    reviewer_id: 1,
    decision: 'REJECTED',
    reason: 'Two papers overlap for batch 2023',
    decided_at: '2026-11-20T11:20:00',
  },
  {
    approval_id: 3,
    timetable_id: 4,
    reviewer_id: 1,
    decision: 'APPROVED',
    reason: null,
    decided_at: '2026-11-20T16:20:00',
  },
];

const correctionRequests: CorrectionRequest[] = [
  {
    request_id: 1,
    teacher_id: 'T-001',
    teacher_name: 'Dr. Rabia Abro',
    entry_id: 207,
    change_type: 'DAY_OR_TIME',
    entry_label: 'SE-361 · Tuesday 10:00 – 11:30',
    description:
      'Please move SE-361 on Tuesday to another day; the Tuesday 10:00 slot clashes with a faculty meeting.',
    status: 'PENDING',
    response: null,
    reviewed_by: null,
    created_at: '2026-11-20T15:10:00',
  },
  {
    request_id: 2,
    teacher_id: 'T-005',
    teacher_name: 'Mr. Zeeshan Leghari',
    entry_id: 205,
    change_type: 'ROOM',
    entry_label: 'CS-364 · Friday 08:30 – 10:00',
    description: 'CS-364 on Friday needs a lab room for the practical session.',
    status: 'PENDING',
    response: null,
    reviewed_by: null,
    created_at: '2026-11-20T12:05:00',
  },
  {
    request_id: 3,
    teacher_id: 'T-004',
    teacher_name: 'Ms. Hina Soomro',
    entry_id: 216,
    change_type: 'DAY_OR_TIME',
    entry_label: 'SE-362 · Wednesday 13:30 – 15:00',
    description: 'Thursday afternoon is no longer available; availability was updated.',
    status: 'PENDING',
    response: null,
    reviewed_by: null,
    created_at: '2026-11-19T10:15:00',
  },
  {
    request_id: 4,
    teacher_id: 'T-001',
    teacher_name: 'Dr. Rabia Abro',
    entry_id: 113,
    change_type: 'ROOM',
    entry_label: 'SE-361 · Wednesday 12:00 – 13:30',
    description: 'Use Lab 2 for SE-361 on Wednesday.',
    status: 'ACCEPTED',
    response: 'Applied in timetable version 3.',
    reviewed_by: 1,
    created_at: '2026-11-09T09:40:00',
  },
  {
    request_id: 5,
    teacher_id: 'T-001',
    teacher_name: 'Dr. Rabia Abro',
    entry_id: 118,
    change_type: 'DAY_OR_TIME',
    entry_label: 'SE-361 · Friday 13:30 – 15:00',
    description: 'Swap SE-361 Friday with Thursday.',
    status: 'REJECTED',
    response: 'No free Thursday slot for this student group.',
    reviewed_by: 1,
    created_at: '2026-11-07T11:00:00',
  },
];

const changeHistory: ChangeHistory[] = [
  {
    change_id: 6,
    entry_id: null,
    changed_by: 1,
    changed_by_name: 'Dr. Farhan Shaikh',
    changed_by_role: 'DEPARTMENT_HEAD',
    old_values: { status: 'None' },
    new_values: { status: 'Draft generated' },
    description: 'Timetable v4',
    changed_at: '2026-11-21T09:30:00',
  },
  {
    change_id: 5,
    entry_id: 212,
    changed_by: 1,
    changed_by_name: 'Dr. Farhan Shaikh',
    changed_by_role: 'DEPARTMENT_HEAD',
    old_values: { room: 'Room 112' },
    new_values: { room: 'Room 204' },
    description: 'SE-362 · Tue 12:00',
    changed_at: '2026-11-20T16:05:00',
  },
  {
    change_id: 4,
    entry_id: 215,
    changed_by: 1,
    changed_by_name: 'Dr. Farhan Shaikh',
    changed_by_role: 'DEPARTMENT_HEAD',
    old_values: { time: '12:00 – 13:30' },
    new_values: { time: '13:30 – 15:00' },
    description: 'HU-366 · Mon 13:30',
    changed_at: '2026-11-20T15:40:00',
  },
  {
    change_id: 3,
    entry_id: null,
    changed_by: 1,
    changed_by_name: 'Dr. Farhan Shaikh',
    changed_by_role: 'DEPARTMENT_HEAD',
    old_values: { status: 'Pending approval' },
    new_values: { status: 'Rejected', reason: 'Two papers overlap for batch 2023' },
    description: 'Examination timetable v1',
    changed_at: '2026-11-20T11:20:00',
  },
  {
    change_id: 2,
    entry_id: null,
    changed_by: 1,
    changed_by_name: 'Dr. Farhan Shaikh',
    changed_by_role: 'DEPARTMENT_HEAD',
    old_values: { status: 'Approved' },
    new_values: { status: 'Published' },
    description: 'Timetable v3',
    changed_at: '2026-11-16T10:42:00',
  },
  {
    change_id: 1,
    entry_id: null,
    changed_by: 1,
    changed_by_name: 'Dr. Farhan Shaikh',
    changed_by_role: 'DEPARTMENT_HEAD',
    old_values: { status: 'Pending approval' },
    new_values: { status: 'Approved' },
    description: 'Timetable v3',
    changed_at: '2026-11-16T10:30:00',
  },
];

const importHistory: ImportHistory[] = [
  {
    import_id: 4,
    uploaded_by: 2,
    uploaded_by_name: 'Admin Office',
    file_name: 'semester6_data.xlsx',
    status: 'NEEDS_FIXES',
    total_rows: 100,
    successful_rows: 95,
    failed_rows: 5,
    uploaded_at: '2026-11-16T09:15:00',
  },
  {
    import_id: 3,
    uploaded_by: 2,
    uploaded_by_name: 'Admin Office',
    file_name: 'teachers_update.xlsx',
    status: 'COMPLETED',
    total_rows: 6,
    successful_rows: 6,
    failed_rows: 0,
    uploaded_at: '2026-11-13T14:20:00',
  },
  {
    import_id: 2,
    uploaded_by: 2,
    uploaded_by_name: 'Admin Office',
    file_name: 'rooms_2026.xlsx',
    status: 'COMPLETED',
    total_rows: 6,
    successful_rows: 6,
    failed_rows: 0,
    uploaded_at: '2026-11-12T11:05:00',
  },
  {
    import_id: 1,
    uploaded_by: 2,
    uploaded_by_name: 'Admin Office',
    file_name: 'students_batch2.xlsx',
    status: 'REJECTED',
    total_rows: 0,
    successful_rows: 0,
    failed_rows: 0,
    uploaded_at: '2026-11-11T10:30:00',
  },
];

/** Validation result shown on the Excel Import screen. */
export function mockValidationResult(importId: number, fileName: string): ImportValidationResult {
  return {
    import_id: importId,
    file_name: fileName,
    total_rows: 100,
    valid_rows: 95,
    invalid_rows: 5,
    errors: [
      { row: 14, sheet: 'Students', column: 'Roll Number', problem: 'Required field is empty' },
      {
        row: 27,
        sheet: 'Enrollments',
        column: 'Course Code',
        problem: 'CS-399 does not exist in Courses',
      },
      {
        row: 41,
        sheet: 'Classrooms',
        column: 'Capacity',
        problem: '"forty" is not a valid number',
      },
      {
        row: 58,
        sheet: 'Availability',
        column: 'Start Time',
        problem: 'Use HH:MM format (found 8.30)',
      },
      { row: 73, sheet: 'Students', column: 'Student ID', problem: 'Duplicate of row 12' },
    ],
  };
}

const SEED = {
  users,
  departments,
  teachers,
  courses,
  rooms,
  sessions,
  students,
  enrollments,
  availability,
  timetables,
  entries,
  approvals,
  correctionRequests,
  changeHistory,
  importHistory,
};

export type MockDb = typeof SEED;

/** Fresh, mutable copy of the seed data. */
export function createMockDb(): MockDb {
  return structuredClone(SEED);
}

export { COURSE_INFO, DAYS };

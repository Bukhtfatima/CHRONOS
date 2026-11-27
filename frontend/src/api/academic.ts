import type {
  AcademicSession,
  Availability,
  Classroom,
  Course,
  Department,
  Enrollment,
  Id,
  PageParams,
  Paginated,
  ReplaceAvailabilityRequest,
  Student,
  Teacher,
} from '@/types';
import { api } from './client';

type Key = string | number;

/** Typed CRUD functions for one academic-data resource (FR-06 – FR-13). */
export interface ResourceApi<T, K extends Key, C, U = Partial<C>, P extends object = PageParams> {
  list(params?: Partial<P>, signal?: AbortSignal): Promise<Paginated<T>>;
  get(id: K, signal?: AbortSignal): Promise<T>;
  create(body: C): Promise<T>;
  update(id: K, body: U): Promise<T>;
  remove(id: K): Promise<void>;
}

function createResourceApi<T, K extends Key, C, U = Partial<C>, P extends object = PageParams>(
  basePath: string,
): ResourceApi<T, K, C, U, P> {
  // IDs are encoded so values like "S-0001" can never change the URL path.
  const item = (id: K) => `${basePath}/${encodeURIComponent(String(id))}`;
  return {
    list: (params, signal) => api.get<Paginated<T>>(basePath, { query: params, signal }),
    get: (id, signal) => api.get<T>(item(id), { signal }),
    create: (body) => api.post<T>(basePath, body),
    update: (id, body) => api.patch<T>(item(id), body),
    remove: (id) => api.delete<undefined>(item(id)),
  };
}

export type CreateStudent = Student;
/** The password is optional: without one the Administrator sets it later on the Users page. */
export type CreateTeacher = Omit<Teacher, 'user_id'> & { email: string; password?: string };
export type CreateCourse = Omit<Course, 'course_id'>;
export type CreateDepartment = Omit<Department, 'department_id'>;
export type CreateClassroom = Classroom;
export type CreateEnrollment = Omit<Enrollment, 'enrollment_id'>;
export type CreateAvailability = Omit<Availability, 'availability_id'>;
export type CreateAcademicSession = Omit<AcademicSession, 'session_id'>;

export interface EnrollmentListParams extends PageParams {
  student_id?: string;
  course_id?: Id;
}

export interface AvailabilityListParams extends PageParams {
  teacher_id?: string;
}

/** /students – academic records only, students never log in (BR-16). */
export const studentsApi = createResourceApi<Student, string, CreateStudent>('/students');
/** /teachers */
export const teachersApi = createResourceApi<Teacher, string, CreateTeacher>('/teachers');
/** /courses */
export const coursesApi = createResourceApi<Course, Id, CreateCourse>('/courses');
/** /departments */
export const departmentsApi = createResourceApi<Department, Id, CreateDepartment>('/departments');
/** /sessions – academic sessions such as "Fall 2026" (FR-09). */
export const sessionsApi = createResourceApi<AcademicSession, Id, CreateAcademicSession>(
  '/sessions',
);
/** /rooms */
export const roomsApi = createResourceApi<Classroom, string, CreateClassroom>('/rooms');
/** /enrollments */
export const enrollmentsApi = createResourceApi<
  Enrollment,
  Id,
  CreateEnrollment,
  Partial<CreateEnrollment>,
  EnrollmentListParams
>('/enrollments');

/** /availability – teacher availability (FR-12, FR-60). */
export const availabilityApi = {
  ...createResourceApi<
    Availability,
    Id,
    CreateAvailability,
    Partial<CreateAvailability>,
    AvailabilityListParams
  >('/availability'),
  /** PUT /availability – replaces all periods of one teacher (the "Submit availability" button). */
  replace: (body: ReplaceAvailabilityRequest) => api.put<Availability[]>('/availability', body),
};

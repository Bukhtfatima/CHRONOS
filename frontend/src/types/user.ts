import type { Id, IsoDateTime } from './common';

/** The three authenticated roles (SRS 4.2.3). Students are NOT users (BR-16). */
export const ROLES = ['ADMINISTRATOR', 'DEPARTMENT_HEAD', 'TEACHER'] as const;
export type Role = (typeof ROLES)[number];

/**
 * Table: Users. The password hash never leaves the backend, so it is not part of this type.
 */
export interface User {
  user_id: Id;
  name: string;
  email: string;
  role: Role;
  /**
   * For TEACHER users: their Teachers.teacher_id (joined by the API from Teachers.user_id),
   * so teacher pages can find their own classes. Null/absent for other roles.
   */
  teacher_id?: string | null;
  /** Department of a Department Head or Teacher; null for Administrators. */
  department_id?: Id | null;
}

/** Body of POST /auth/login. The server responds by setting an httpOnly session cookie. */
export interface LoginRequest {
  email: string;
  password: string;
  remember_me?: boolean;
}

/** One demo login offered on the sign-in page (public showcase only). */
export interface DemoAccount {
  role: Role;
  name: string;
  email: string;
}

/** Present only when the server runs in demo mode (DEMO_MODE); never for real data. */
export interface DemoInfo {
  password: string;
  accounts: DemoAccount[];
}

/** GET /auth/setup: true until the first Administrator exists (first-run setup). */
export interface SetupStatus {
  needs_setup: boolean;
  demo?: DemoInfo | null;
}

/** POST /auth/setup: creates the first Administrator and signs them in. */
export interface SetupRequest {
  name: string;
  email: string;
  password: string;
}

/** A sign-in account as the Administrator sees it on the Users page (GET /users). */
export interface UserAccount {
  user_id: Id;
  name: string;
  email: string;
  role: Role;
  department_id: Id | null;
  teacher_id: string | null;
  is_active: boolean;
  created_at: IsoDateTime;
  last_login_at: IsoDateTime | null;
}

/** POST /users. Teacher accounts are created with their teacher record (Teachers tab). */
export interface CreateUserRequest {
  name: string;
  email: string;
  role: Exclude<Role, 'TEACHER'>;
  department_id?: Id | null;
  password: string;
}

/** PATCH /users/{id} */
export interface UpdateUserRequest {
  name?: string;
  email?: string;
  department_id?: Id | null;
  is_active?: boolean;
}

/** GET /users filters. */
export interface UserListParams {
  page: number;
  page_size: number;
  search?: string;
  role?: Role;
}

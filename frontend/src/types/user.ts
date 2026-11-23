import type { Id } from './common';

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
}

/** Body of POST /auth/login. The server responds by setting an httpOnly session cookie. */
export interface LoginRequest {
  email: string;
  password: string;
  remember_me?: boolean;
}

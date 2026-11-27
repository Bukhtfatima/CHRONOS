/**
 * Shared state and helpers for the MSW mock API (development and tests only).
 * The mock enforces roles like the real backend will, so the frontend's role checks
 * can be exercised, but the real security check is always FastAPI.
 */
import { HttpResponse, delay } from 'msw';
import type { Role, User } from '@/types';
import { createMockDb, type MockDb, type MockUser } from './data';

const API = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

/** Builds a full mock URL for a backend path. */
export const apiUrl = (path: string) => `${API}${path}`;

/** Mock session cookie name (dev only; the real backend uses an httpOnly cookie). */
export const MOCK_SESSION_COOKIE = 'chronos_mock_session';

interface MockState {
  db: MockDb;
  sessionUserId: number | null;
}

const state: MockState = { db: createMockDb(), sessionUserId: null };

export const getDb = () => state.db;

/** Restores the seed data and signs everybody out. Called after every test. */
export function resetMockDb(): void {
  state.db = createMockDb();
  state.sessionUserId = null;
}

/** Test helper: start a test already signed in as this user. */
export function setMockSession(userId: number | null): void {
  state.sessionUserId = userId;
}

/** Public part of a user: never send the password back. */
export function toPublicUser(user: MockUser): User {
  const base: User = {
    user_id: user.user_id,
    name: user.name,
    email: user.email,
    role: user.role,
    department_id: user.department_id,
  };
  if (user.role !== 'TEACHER') return base;
  const teacher = state.db.teachers.find((t) => t.user_id === user.user_id);
  return { ...base, teacher_id: teacher?.teacher_id ?? null };
}

/** Resolves the signed-in user from the session cookie or the in-memory session. */
export function currentUser(cookies: Record<string, string>): MockUser | null {
  const fromCookie = Number(cookies[MOCK_SESSION_COOKIE]);
  const id = Number.isInteger(fromCookie) && fromCookie > 0 ? fromCookie : state.sessionUserId;
  if (id === null) return null;
  return state.db.users.find((u) => u.user_id === id) ?? null;
}

export const errorResponse = (status: number, detail: string) =>
  HttpResponse.json({ detail }, { status });

/**
 * Role check used by every protected mock route.
 * Returns the user, or a 401/403 response to return immediately.
 */
export function requireRole(
  cookies: Record<string, string>,
  roles?: readonly Role[],
): MockUser | Response {
  const user = currentUser(cookies);
  if (!user) return errorResponse(401, 'Not authenticated');
  if (roles && !roles.includes(user.role)) return errorResponse(403, 'Forbidden');
  return user;
}

export const isResponse = (value: unknown): value is Response => value instanceof Response;

/** Small realistic delay in the browser; none in tests. */
export async function latency(ms = 250): Promise<void> {
  if (import.meta.env.MODE === 'test') return;
  await delay(ms);
}

/** Server-style pagination and search for list endpoints. */
export function paginate<T extends object>(
  items: T[],
  url: URL,
  searchFields: Array<keyof T> = [],
): { items: T[]; total: number; page: number; page_size: number } {
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get('page_size')) || 10));
  const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();
  const departmentId = url.searchParams.get('department_id');

  let filtered = items;
  if (departmentId && filtered.length > 0 && 'department_id' in (filtered[0] as object)) {
    filtered = filtered.filter(
      (item) => String((item as { department_id?: unknown }).department_id) === departmentId,
    );
  }
  if (search && searchFields.length > 0) {
    filtered = filtered.filter((item) =>
      searchFields.some((field) => String(item[field]).toLowerCase().includes(search)),
    );
  }
  const start = (page - 1) * pageSize;
  return {
    items: filtered.slice(start, start + pageSize),
    total: filtered.length,
    page,
    page_size: pageSize,
  };
}

/** Next numeric id for a list of records. */
export function nextId<T>(items: T[], key: keyof T): number {
  return items.reduce((max, item) => Math.max(max, Number(item[key]) || 0), 0) + 1;
}

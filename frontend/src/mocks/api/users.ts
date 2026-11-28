import { HttpResponse, http } from 'msw';
import type { CreateUserRequest, UpdateUserRequest, UserAccount } from '@/types';
import type { MockUser } from '../data';
import {
  apiUrl,
  errorResponse,
  getDb,
  isResponse,
  latency,
  nextId,
  paginate,
  requireRole,
} from '../mockServer';

/** Never send the password back. */
function toAccount(user: MockUser): UserAccount {
  const teacher = getDb().teachers.find((t) => t.user_id === user.user_id);
  return {
    user_id: user.user_id,
    name: user.name,
    email: user.email,
    role: user.role,
    department_id: user.department_id ?? null,
    teacher_id: teacher?.teacher_id ?? null,
    is_active: user.is_active !== false,
    created_at: user.created_at ?? '2026-08-20T09:00:00Z',
    last_login_at: user.last_login_at ?? null,
  };
}

const ADMIN = ['ADMINISTRATOR'] as const;

/** /users – sign-in accounts (Administrator only), like the FastAPI backend. */
export const userHandlers = [
  http.get(apiUrl('/users'), async ({ request, cookies }) => {
    const user = requireRole(cookies, ADMIN);
    if (isResponse(user)) return user;
    await latency();
    const url = new URL(request.url);
    const role = url.searchParams.get('role');
    const accounts = getDb()
      .users.filter((u) => !role || u.role === role)
      .map(toAccount)
      .sort((a, b) => a.name.localeCompare(b.name));
    return HttpResponse.json(paginate(accounts, url, ['name', 'email']));
  }),

  http.post(apiUrl('/users'), async ({ request, cookies }) => {
    const user = requireRole(cookies, ADMIN);
    if (isResponse(user)) return user;
    const body = (await request.json().catch(() => null)) as CreateUserRequest | null;
    if (!body?.name || !body.email || !body.password || !body.role) {
      return errorResponse(422, 'Invalid body');
    }
    if (body.role === 'DEPARTMENT_HEAD' && !body.department_id) {
      return errorResponse(422, 'A Department Head needs a department.');
    }
    const db = getDb();
    const email = body.email.trim().toLowerCase();
    if (db.users.some((u) => u.email === email)) return errorResponse(409, 'Email taken');
    const created: MockUser = {
      user_id: nextId(db.users, 'user_id'),
      name: body.name.trim(),
      email,
      role: body.role,
      password: body.password,
      department_id: body.role === 'ADMINISTRATOR' ? null : (body.department_id ?? null),
      is_active: true,
      created_at: new Date().toISOString(),
      last_login_at: null,
    };
    db.users.push(created);
    return HttpResponse.json(toAccount(created), { status: 201 });
  }),

  http.patch(apiUrl('/users/:id'), async ({ request, params, cookies }) => {
    const admin = requireRole(cookies, ADMIN);
    if (isResponse(admin)) return admin;
    const target = getDb().users.find((u) => String(u.user_id) === String(params.id));
    if (!target) return errorResponse(404, 'Not found');
    const body = (await request.json().catch(() => ({}))) as UpdateUserRequest;
    if (body.is_active === false && target.user_id === admin.user_id) {
      return errorResponse(409, 'You cannot deactivate your own account.');
    }
    if (body.email !== undefined) {
      body.email = body.email.trim().toLowerCase();
      const taken = getDb().users.some(
        (u) => u.email === body.email && u.user_id !== target.user_id,
      );
      if (taken) return errorResponse(409, 'An account with this email already exists.');
    }
    Object.assign(target, body);
    // Like the backend: a teacher's department also changes on their teacher record.
    const teacher = getDb().teachers.find((t) => t.user_id === target.user_id);
    if (teacher && body.department_id) teacher.department_id = body.department_id;
    return HttpResponse.json(toAccount(target));
  }),

  http.post(apiUrl('/users/:id/password'), async ({ request, params, cookies }) => {
    const admin = requireRole(cookies, ADMIN);
    if (isResponse(admin)) return admin;
    const target = getDb().users.find((u) => String(u.user_id) === String(params.id));
    if (!target) return errorResponse(404, 'Not found');
    const body = (await request.json().catch(() => null)) as { password?: string } | null;
    if (!body?.password) return errorResponse(422, 'Invalid body');
    target.password = body.password;
    return new HttpResponse(null, { status: 204 });
  }),
];

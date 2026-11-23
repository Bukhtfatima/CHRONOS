import { HttpResponse, http } from 'msw';
import type { LoginRequest } from '@/types';
import {
  MOCK_SESSION_COOKIE,
  apiUrl,
  currentUser,
  errorResponse,
  getDb,
  latency,
  setMockSession,
  toPublicUser,
} from '../mockServer';

const CSRF_COOKIE = 'csrf_token';

export const authHandlers = [
  http.post(apiUrl('/auth/login'), async ({ request }) => {
    await latency(700); // Long enough to see the "Signing in…" state.
    const body = (await request.json().catch(() => null)) as Partial<LoginRequest> | null;
    const email = String(body?.email ?? '')
      .trim()
      .toLowerCase();
    const password = String(body?.password ?? '');
    const user = getDb().users.find((u) => u.email === email && u.password === password);
    // Same answer for unknown email and wrong password (no account probing).
    if (!user) return errorResponse(401, 'Invalid credentials');

    setMockSession(user.user_id);
    const csrf = `mock-${user.user_id}-${Math.random().toString(36).slice(2)}`;
    return HttpResponse.json(toPublicUser(user), {
      headers: [
        ['Set-Cookie', `${MOCK_SESSION_COOKIE}=${user.user_id}; Path=/; SameSite=Strict`],
        ['Set-Cookie', `${CSRF_COOKIE}=${csrf}; Path=/; SameSite=Strict`],
      ],
    });
  }),

  http.post(apiUrl('/auth/logout'), () => {
    setMockSession(null);
    return new HttpResponse(null, {
      status: 204,
      headers: [
        ['Set-Cookie', `${MOCK_SESSION_COOKIE}=; Path=/; Max-Age=0`],
        ['Set-Cookie', `${CSRF_COOKIE}=; Path=/; Max-Age=0`],
      ],
    });
  }),

  http.get(apiUrl('/auth/me'), async ({ cookies }) => {
    await latency(150);
    const user = currentUser(cookies);
    return user ? HttpResponse.json(toPublicUser(user)) : errorResponse(401, 'Not authenticated');
  }),
];

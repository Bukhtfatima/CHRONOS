import { delay, http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '@/mocks/server';
import { apiUrl } from '@/mocks/handlers';
import { ApiError, TIMEOUT_ERROR_MESSAGE, api, apiRequest, onUnauthorized } from './client';

describe('api client', () => {
  it('sends credentials and parses JSON', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    server.use(http.get(apiUrl('/teachers'), () => HttpResponse.json([{ teacher_id: 'T-001' }])));
    const data = await api.get<Array<{ teacher_id: string }>>('/teachers');
    expect(data).toEqual([{ teacher_id: 'T-001' }]);
    expect(fetchSpy.mock.calls[0]?.[1]?.credentials).toBe('include');
  });

  it('adds the CSRF header from the csrf cookie on unsafe methods only', async () => {
    document.cookie = 'csrf_token=abc123; path=/';
    const seen: Record<string, string | null> = {};
    server.use(
      http.get(apiUrl('/rooms'), ({ request }) => {
        seen.get = request.headers.get('X-CSRF-Token');
        return HttpResponse.json([]);
      }),
      http.post(apiUrl('/rooms'), ({ request }) => {
        seen.post = request.headers.get('X-CSRF-Token');
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    await api.get('/rooms');
    await api.post('/rooms', { room_name: 'Room 112' });
    expect(seen.get).toBeNull();
    expect(seen.post).toBe('abc123');
    document.cookie = 'csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  });

  it('still sends a write when the csrf cookie is not valid URI encoding', async () => {
    document.cookie = 'csrf_token=%E0; path=/';
    let header: string | null = null;
    server.use(
      http.post(apiUrl('/rooms'), ({ request }) => {
        header = request.headers.get('X-CSRF-Token');
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    try {
      await expect(api.post('/rooms', { room_name: 'Room 112' })).resolves.toEqual({});
      expect(header).toBe('%E0');
    } finally {
      document.cookie = 'csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    }
  });

  it('notifies listeners on 401 and throws a generic message', async () => {
    server.use(
      http.get(apiUrl('/timetables'), () =>
        HttpResponse.json({ detail: 'Token expired at line 42' }, { status: 401 }),
      ),
    );
    const listener = vi.fn();
    const unsubscribe = onUnauthorized(listener);
    const error = await api.get('/timetables').catch((e: unknown) => e);
    unsubscribe();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe('Your session has ended. Please sign in again.');
    expect((error as ApiError).message).not.toContain('line 42');
  });

  it('never exposes raw server errors', async () => {
    server.use(
      http.get(apiUrl('/students'), () =>
        HttpResponse.json({ detail: 'Traceback: psycopg2.OperationalError' }, { status: 500 }),
      ),
    );
    const error = (await api.get('/students').catch((e: unknown) => e)) as ApiError;
    expect(error.status).toBe(500);
    expect(error.message).toBe('Something went wrong. Please try again.');
  });
});

describe('api client timeout and cancellation', () => {
  it('fails with a timeout error when the server does not answer in time', async () => {
    server.use(
      http.get(apiUrl('/slow'), async () => {
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    const error = (await apiRequest('/slow', { timeoutMs: 50 }).catch(
      (e: unknown) => e,
    )) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe('TIMEOUT');
    expect(error.message).toBe(TIMEOUT_ERROR_MESSAGE);
  });

  it('does not log the user out when a request opts out of the 401 handler', async () => {
    server.use(http.post(apiUrl('/auth/login'), () => HttpResponse.json({}, { status: 401 })));
    const listener = vi.fn();
    const unsubscribe = onUnauthorized(listener);
    await api.post('/auth/login', {}, { skipUnauthorizedHandler: true }).catch(() => undefined);
    unsubscribe();
    expect(listener).not.toHaveBeenCalled();
  });

  it('encodes query parameters and skips empty values', async () => {
    let url = '';
    server.use(
      http.get(apiUrl('/students'), ({ request }) => {
        url = request.url;
        return HttpResponse.json({ items: [], total: 0, page: 1, page_size: 10 });
      }),
    );
    await api.get('/students', { query: { search: 'a&b', page: 2, department_id: undefined } });
    expect(url).toContain('search=a%26b');
    expect(url).toContain('page=2');
    expect(url).not.toContain('department_id');
  });
});

import { HttpResponse, http } from 'msw';
import { academicHandlers } from './api/academic';
import { authHandlers } from './api/auth';
import { importHandlers, resetPendingImports } from './api/imports';
import { publicHandlers } from './api/public';
import { requestHandlers } from './api/requests';
import { timetableHandlers } from './api/timetables';
import { userHandlers } from './api/users';
import { apiUrl, resetMockDb } from './mockServer';

export { apiUrl };

/**
 * Mock API handlers used until the FastAPI backend is ready (development and tests only).
 * Order matters: specific routes (e.g. /timetables/generate) come before /timetables/:id.
 */
export const handlers = [
  http.get(apiUrl('/health'), () => HttpResponse.json({ status: 'ok' })),
  ...authHandlers,
  ...publicHandlers,
  ...importHandlers,
  ...academicHandlers,
  ...timetableHandlers,
  ...requestHandlers,
  ...userHandlers,
];

/** Restores all mock state. Called after every test. */
export function resetMocks(): void {
  resetMockDb();
  resetPendingImports();
}

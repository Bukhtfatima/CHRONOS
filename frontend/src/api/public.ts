import type { PublicTimetable, PublicTimetableIndex, PublicTimetableParams } from '@/types';
import { api, isApiError } from './client';

/**
 * Public, no-login, read-only API for the student viewer (FR-70 – FR-72).
 * Everything lives under /public/timetables, and a 401 here never logs anybody out.
 */
export const publicApi = {
  /** GET /public/timetables – departments for the filters and the list of published versions. */
  index: (signal?: AbortSignal) =>
    api.get<PublicTimetableIndex>('/public/timetables', { signal, skipUnauthorizedHandler: true }),

  /**
   * GET /public/timetables?department_id&semester&timetable_type – latest published version.
   * Returns null when nothing is published (404), so the page can show
   * "No published timetable is available yet." As a second safety net, anything that is not
   * marked PUBLISHED is treated as "nothing published" and never shown (FR-72).
   */
  async getTimetable(
    params: PublicTimetableParams,
    signal?: AbortSignal,
  ): Promise<PublicTimetable | null> {
    try {
      const result = await api.get<PublicTimetable>('/public/timetables', {
        query: params,
        signal,
        skipUnauthorizedHandler: true,
      });
      return result?.timetable?.status === 'PUBLISHED' ? result : null;
    } catch (error) {
      if (isApiError(error, 404)) return null;
      throw error;
    }
  },

  /** GET /public/timetables/{id}/export?format=pdf – PDF of a published timetable. */
  downloadPdf: (timetableId: number) =>
    api.get<Blob>(`/public/timetables/${encodeURIComponent(String(timetableId))}/export`, {
      query: { format: 'pdf' },
      responseType: 'blob',
      skipUnauthorizedHandler: true,
    }),
};

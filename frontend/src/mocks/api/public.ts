import { HttpResponse, http } from 'msw';
import type { PublicTimetableIndex } from '@/types';
import { apiUrl, errorResponse, getDb, latency } from '../mockServer';

/** Public, no-login endpoints under /public/timetables. Only PUBLISHED data leaves here (FR-72). */
export const publicHandlers = [
  http.get(apiUrl('/public/timetables'), async ({ request }) => {
    await latency();
    const url = new URL(request.url);
    const db = getDb();
    const published = db.timetables.filter((t) => t.status === 'PUBLISHED');

    // Without filters: the index for the filter controls.
    if (!url.searchParams.has('department_id')) {
      const index: PublicTimetableIndex = {
        departments: db.departments,
        published: published.map(
          ({ timetable_id, department_id, semester, timetable_type, version, published_at }) => ({
            timetable_id,
            department_id,
            semester,
            timetable_type,
            version,
            published_at,
          }),
        ),
      };
      return HttpResponse.json(index);
    }

    const departmentId = Number(url.searchParams.get('department_id'));
    const semester = Number(url.searchParams.get('semester'));
    const type = url.searchParams.get('timetable_type');
    const latest = published
      .filter(
        (t) =>
          t.department_id === departmentId && t.semester === semester && t.timetable_type === type,
      )
      .sort((a, b) => b.version - a.version)[0];
    if (!latest) return errorResponse(404, 'No published timetable');
    return HttpResponse.json({
      timetable: latest,
      entries: db.entries.filter((e) => e.timetable_id === latest.timetable_id),
      department_name:
        db.departments.find((d) => d.department_id === latest.department_id)?.department_name ?? '',
    });
  }),

  http.get(apiUrl('/public/timetables/:id/export'), ({ params }) => {
    const timetable = getDb().timetables.find((t) => t.timetable_id === Number(params.id));
    if (!timetable || timetable.status !== 'PUBLISHED') return errorResponse(404, 'Not found');
    return new HttpResponse(new Blob([`CHRONOS published timetable v${timetable.version}`]), {
      headers: { 'Content-Type': 'application/pdf' },
    });
  }),
];

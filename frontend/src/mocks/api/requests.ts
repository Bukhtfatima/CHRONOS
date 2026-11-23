import { HttpResponse, http } from 'msw';
import type {
  CorrectionDecisionRequest,
  CorrectionRequest,
  CreateCorrectionRequest,
} from '@/types';
import { CORRECTION_CHANGE_TYPES } from '@/types';
import { WEEKDAY_LABELS } from '@/utils/labels';
import { formatTimeRange } from '@/utils/time';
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
import { teacherIdOf } from './timetables';

const MIN_DESCRIPTION_LENGTH = 10;

export const requestHandlers = [
  http.get(apiUrl('/correction-requests'), async ({ request, cookies }) => {
    const user = requireRole(cookies, ['DEPARTMENT_HEAD', 'TEACHER']);
    if (isResponse(user)) return user;
    await latency();
    const url = new URL(request.url);
    let list = getDb().correctionRequests;
    // Teachers only see their own requests.
    if (user.role === 'TEACHER') list = list.filter((r) => r.teacher_id === teacherIdOf(user));
    const status = url.searchParams.get('status');
    if (status) list = list.filter((r) => r.status === status);
    return HttpResponse.json([...list].sort((a, b) => b.created_at.localeCompare(a.created_at)));
  }),

  http.post(apiUrl('/correction-requests'), async ({ request, cookies }) => {
    const user = requireRole(cookies, ['TEACHER']);
    if (isResponse(user)) return user;
    const body = (await request.json().catch(() => null)) as CreateCorrectionRequest | null;
    const description = String(body?.description ?? '').trim();
    if (
      !body ||
      description.length < MIN_DESCRIPTION_LENGTH ||
      !CORRECTION_CHANGE_TYPES.includes(body.change_type)
    ) {
      return errorResponse(422, 'Invalid request');
    }
    const db = getDb();
    const teacherId = teacherIdOf(user);
    const entry = db.entries.find((e) => e.entry_id === body.entry_id);
    // A teacher may only ask about their own entries.
    if (!entry || entry.teacher_id !== teacherId) return errorResponse(404, 'Entry not found');
    const created: CorrectionRequest = {
      request_id: nextId(db.correctionRequests, 'request_id'),
      teacher_id: entry.teacher_id,
      teacher_name: user.name,
      entry_id: entry.entry_id,
      change_type: body.change_type,
      entry_label: `${entry.course_code} · ${WEEKDAY_LABELS[entry.day]} ${formatTimeRange(entry.start_time, entry.end_time)}`,
      description,
      status: 'PENDING',
      response: null,
      reviewed_by: null,
      created_at: new Date().toISOString(),
    };
    db.correctionRequests.push(created);
    return HttpResponse.json(created, { status: 201 });
  }),

  http.post(apiUrl('/correction-requests/:id/decision'), async ({ request, params, cookies }) => {
    const user = requireRole(cookies, ['DEPARTMENT_HEAD']);
    if (isResponse(user)) return user;
    const item = getDb().correctionRequests.find((r) => r.request_id === Number(params.id));
    if (!item) return errorResponse(404, 'Not found');
    if (item.status !== 'PENDING') return errorResponse(409, 'Already decided');
    const body = (await request.json().catch(() => null)) as CorrectionDecisionRequest | null;
    const response = String(body?.response ?? '').trim();
    if (
      !body ||
      (body.status !== 'ACCEPTED' && body.status !== 'REJECTED') ||
      response.length === 0
    ) {
      return errorResponse(422, 'Invalid decision');
    }
    item.status = body.status;
    item.response = response;
    item.reviewed_by = user.user_id;
    return HttpResponse.json(item);
  }),

  http.get(apiUrl('/change-history'), async ({ request, cookies }) => {
    const user = requireRole(cookies, ['DEPARTMENT_HEAD']);
    if (isResponse(user)) return user;
    await latency();
    const url = new URL(request.url);
    let list = getDb().changeHistory;
    const timetableId = url.searchParams.get('timetable_id');
    if (timetableId) {
      const entryIds = new Set(
        getDb()
          .entries.filter((e) => String(e.timetable_id) === timetableId)
          .map((e) => e.entry_id),
      );
      list = list.filter((c) => c.entry_id === null || entryIds.has(c.entry_id));
    }
    return HttpResponse.json(paginate(list, url));
  }),
];

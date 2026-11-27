import { HttpResponse, http } from 'msw';
import type {
  ChangeValues,
  Conflict,
  ConflictReport,
  ConflictType,
  GenerateTimetableRequest,
  RejectTimetableRequest,
  Timetable,
  TimetableEntry,
  UpdateTimetableEntryRequest,
  Weekday,
} from '@/types';
import { CONFLICT_TYPES, MIN_REJECTION_REASON_LENGTH, WEEKDAYS } from '@/types';
import { toMinutes } from '@/utils/time';
import type { MockUser } from '../data';
import {
  apiUrl,
  errorResponse,
  getDb,
  isResponse,
  latency,
  nextId,
  requireRole,
} from '../mockServer';

const DH = ['DEPARTMENT_HEAD'] as const;

const overlaps = (a: TimetableEntry, b: TimetableEntry) =>
  a.date === b.date &&
  toMinutes(a.start_time) < toMinutes(b.end_time) &&
  toMinutes(b.start_time) < toMinutes(a.end_time);

/**
 * Mock conflict detection (FR-36 – FR-39). In the mock data every Semester 6 student takes
 * every course, so any two overlapping entries are a student conflict.
 */
export function detectConflicts(entries: TimetableEntry[]): Conflict[] {
  const conflicts: Conflict[] = [];
  entries.forEach((a, i) => {
    entries.slice(i + 1).forEach((b) => {
      if (!overlaps(a, b)) return;
      const ids = [a.entry_id, b.entry_id];
      conflicts.push({
        conflict_type: 'STUDENT',
        entry_ids: ids,
        description: `Student overlap between ${a.course_code} and ${b.course_code}`,
      });
      if (a.teacher_id === b.teacher_id)
        conflicts.push({
          conflict_type: 'TEACHER',
          entry_ids: ids,
          description: `${a.teacher_name} is in two places at once`,
        });
      if (a.room_id === b.room_id)
        conflicts.push({
          conflict_type: 'CLASSROOM',
          entry_ids: ids,
          description: `${a.room_name} hosts two activities at once`,
        });
    });
  });
  const db = getDb();
  entries.forEach((e) => {
    const room = db.rooms.find((r) => r.room_id === e.room_id);
    const enrolled = db.enrollments.filter((en) => en.course_id === e.course_id).length;
    // Lab and lecture groups are split in practice; only flag rooms below half the class.
    if (room && room.capacity * 2 < enrolled) {
      conflicts.push({
        conflict_type: 'CAPACITY',
        entry_ids: [e.entry_id],
        description: `${room.room_name} is too small for ${e.course_code}`,
      });
    }
    if (toMinutes(e.end_time) <= toMinutes(e.start_time)) {
      conflicts.push({
        conflict_type: 'TIME_SLOT',
        entry_ids: [e.entry_id],
        description: `${e.course_code} has an invalid time`,
      });
    }
  });
  return conflicts;
}

function report(timetableId: number): ConflictReport {
  const conflicts = detectConflicts(getDb().entries.filter((e) => e.timetable_id === timetableId));
  const counts = Object.fromEntries(CONFLICT_TYPES.map((t) => [t, 0])) as Record<
    ConflictType,
    number
  >;
  conflicts.forEach((c) => (counts[c.conflict_type] += 1));
  return { timetable_id: timetableId, conflicts, counts };
}

function findTimetable(id: unknown): Timetable | undefined {
  return getDb().timetables.find((t) => t.timetable_id === Number(id));
}

function teacherIdOf(user: MockUser): string | undefined {
  return getDb().teachers.find((t) => t.user_id === user.user_id)?.teacher_id;
}

function record(
  user: MockUser,
  entryId: number | null,
  description: string,
  oldValues: ChangeValues,
  newValues: ChangeValues,
) {
  const db = getDb();
  db.changeHistory.unshift({
    change_id: nextId(db.changeHistory, 'change_id'),
    entry_id: entryId,
    changed_by: user.user_id,
    changed_by_name: user.name,
    changed_by_role: user.role,
    old_values: oldValues,
    new_values: newValues,
    description,
    changed_at: new Date().toISOString(),
  });
}

const STATUS_TEXT: Record<Timetable['status'], string> = {
  DRAFT: 'Draft generated',
  PENDING_APPROVAL: 'Pending approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  PUBLISHED: 'Published',
};

function changeStatus(
  user: MockUser,
  timetable: Timetable,
  status: Timetable['status'],
  reason?: string,
) {
  record(
    user,
    null,
    `Timetable v${timetable.version}`,
    { status: STATUS_TEXT[timetable.status] },
    reason ? { status: STATUS_TEXT[status], reason } : { status: STATUS_TEXT[status] },
  );
  timetable.status = status;
}

function dayOf(date: string): Weekday {
  const index = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return WEEKDAYS[(index + 6) % 7] ?? 'MONDAY';
}

export const timetableHandlers = [
  http.get(apiUrl('/timetables'), async ({ request, cookies }) => {
    const user = requireRole(cookies, ['DEPARTMENT_HEAD', 'TEACHER']);
    if (isResponse(user)) return user;
    await latency();
    const url = new URL(request.url);
    let list = getDb().timetables;
    // Teachers only ever see published timetables (FR-53, FR-54).
    if (user.role === 'TEACHER') list = list.filter((t) => t.status === 'PUBLISHED');
    for (const key of ['department_id', 'semester', 'timetable_type', 'status'] as const) {
      const value = url.searchParams.get(key);
      if (value) list = list.filter((t) => String(t[key]) === value);
    }
    return HttpResponse.json([...list].sort((a, b) => b.timetable_id - a.timetable_id));
  }),

  // Before /timetables/:id. Mirrors the backend: per semester the latest published version,
  // only the teacher's own classes; semesters without their classes are left out.
  http.get(apiUrl('/timetables/mine'), async ({ request, cookies }) => {
    const user = requireRole(cookies, ['TEACHER']);
    if (isResponse(user)) return user;
    await latency();
    const db = getDb();
    const own = db.teachers.find((t) => t.user_id === user.user_id)?.teacher_id;
    const type = new URL(request.url).searchParams.get('timetable_type') ?? 'CLASS';
    const latest = new Map<number, (typeof db.timetables)[number]>();
    for (const t of db.timetables) {
      if (t.status !== 'PUBLISHED' || t.timetable_type !== type) continue;
      if (t.department_id !== user.department_id) continue;
      const current = latest.get(t.semester);
      if (!current || t.version > current.version) latest.set(t.semester, t);
    }
    const result = [...latest.values()]
      .map((timetable) => ({
        timetable,
        entries: db.entries.filter(
          (e) => e.timetable_id === timetable.timetable_id && e.teacher_id === own,
        ),
      }))
      .filter((r) => r.entries.length > 0);
    if (result.length === 0 && latest.size > 0) {
      const newest = [...latest.values()].sort((a, b) =>
        (b.published_at ?? '').localeCompare(a.published_at ?? ''),
      )[0];
      if (newest) result.push({ timetable: newest, entries: [] });
    }
    return HttpResponse.json(result);
  }),

  http.get(apiUrl('/timetables/:id'), async ({ params, cookies }) => {
    const user = requireRole(cookies, ['DEPARTMENT_HEAD', 'TEACHER']);
    if (isResponse(user)) return user;
    await latency();
    const timetable = findTimetable(params.id);
    if (!timetable) return errorResponse(404, 'Not found');
    if (user.role === 'TEACHER' && timetable.status !== 'PUBLISHED')
      return errorResponse(404, 'Not found');
    const entries = getDb().entries.filter((e) => e.timetable_id === timetable.timetable_id);
    return HttpResponse.json({ timetable, entries });
  }),

  http.post(apiUrl('/timetables/generate'), async ({ request, cookies }) => {
    const user = requireRole(cookies, DH);
    if (isResponse(user)) return user;
    await latency(1500);
    const body = (await request.json().catch(() => null)) as GenerateTimetableRequest | null;
    if (!body || !body.timetable_type || !body.department_id || !body.semester)
      return errorResponse(422, 'Invalid body');
    if (body.end_date <= body.start_date)
      return errorResponse(422, 'End date must be after start date');
    const db = getDb();
    const sameKind = db.timetables.filter(
      (t) =>
        t.department_id === body.department_id &&
        t.semester === body.semester &&
        t.timetable_type === body.timetable_type,
    );
    // Reuse the conflict-free published layout as the "generated" result.
    const template = [...sameKind].reverse().find((t) => t.status === 'PUBLISHED');
    const timetable: Timetable = {
      timetable_id: nextId(db.timetables, 'timetable_id'),
      department_id: body.department_id,
      semester: body.semester,
      timetable_type: body.timetable_type,
      version: sameKind.reduce((max, t) => Math.max(max, t.version), 0) + 1,
      status: 'DRAFT',
      start_date: body.start_date,
      end_date: body.end_date,
      created_at: new Date().toISOString(),
      published_at: null,
    };
    db.timetables.push(timetable);
    const source = template
      ? db.entries.filter((e) => e.timetable_id === template.timetable_id)
      : [];
    const entries = source.map((e, i) => ({
      ...e,
      entry_id: timetable.timetable_id * 100 + i + 1,
      timetable_id: timetable.timetable_id,
    }));
    db.entries.push(...entries);
    record(
      user,
      null,
      `Timetable v${timetable.version}`,
      { status: 'None' },
      { status: STATUS_TEXT.DRAFT },
    );
    return HttpResponse.json(
      { timetable, entries, conflicts: report(timetable.timetable_id) },
      { status: 201 },
    );
  }),

  http.post(apiUrl('/timetables/:id/validate'), async ({ params, cookies }) => {
    const user = requireRole(cookies, DH);
    if (isResponse(user)) return user;
    await latency();
    const timetable = findTimetable(params.id);
    return timetable
      ? HttpResponse.json(report(timetable.timetable_id))
      : errorResponse(404, 'Not found');
  }),

  http.post(apiUrl('/timetables/:id/submit'), ({ params, cookies }) => {
    const user = requireRole(cookies, DH);
    if (isResponse(user)) return user;
    const timetable = findTimetable(params.id);
    if (!timetable) return errorResponse(404, 'Not found');
    if (timetable.status !== 'DRAFT')
      return errorResponse(409, 'Only drafts can be sent to review');
    changeStatus(user, timetable, 'PENDING_APPROVAL');
    return HttpResponse.json(timetable);
  }),

  http.post(apiUrl('/timetables/:id/approve'), ({ params, cookies }) => {
    const user = requireRole(cookies, DH); // BR-12
    if (isResponse(user)) return user;
    const timetable = findTimetable(params.id);
    if (!timetable) return errorResponse(404, 'Not found');
    if (timetable.status !== 'PENDING_APPROVAL')
      return errorResponse(409, 'Not waiting for approval');
    if (report(timetable.timetable_id).conflicts.length > 0)
      return errorResponse(409, 'Unresolved conflicts');
    const db = getDb();
    db.approvals.push({
      approval_id: nextId(db.approvals, 'approval_id'),
      timetable_id: timetable.timetable_id,
      reviewer_id: user.user_id,
      decision: 'APPROVED',
      reason: null,
      decided_at: new Date().toISOString(),
    });
    changeStatus(user, timetable, 'APPROVED');
    return HttpResponse.json(timetable);
  }),

  http.post(apiUrl('/timetables/:id/reject'), async ({ request, params, cookies }) => {
    const user = requireRole(cookies, DH);
    if (isResponse(user)) return user;
    const timetable = findTimetable(params.id);
    if (!timetable) return errorResponse(404, 'Not found');
    const body = (await request.json().catch(() => null)) as RejectTimetableRequest | null;
    const reason = String(body?.reason ?? '').trim();
    if (reason.length < MIN_REJECTION_REASON_LENGTH) return errorResponse(422, 'Reason too short'); // BR-13
    if (timetable.status !== 'PENDING_APPROVAL' && timetable.status !== 'DRAFT')
      return errorResponse(409, 'Cannot reject');
    const db = getDb();
    db.approvals.push({
      approval_id: nextId(db.approvals, 'approval_id'),
      timetable_id: timetable.timetable_id,
      reviewer_id: user.user_id,
      decision: 'REJECTED',
      reason,
      decided_at: new Date().toISOString(),
    });
    changeStatus(user, timetable, 'REJECTED', reason);
    return HttpResponse.json(timetable);
  }),

  http.post(apiUrl('/timetables/:id/publish'), ({ params, cookies }) => {
    const user = requireRole(cookies, DH);
    if (isResponse(user)) return user;
    const timetable = findTimetable(params.id);
    if (!timetable) return errorResponse(404, 'Not found');
    if (timetable.status !== 'APPROVED')
      return errorResponse(409, 'Only approved timetables can be published'); // BR-14
    timetable.published_at = new Date().toISOString();
    changeStatus(user, timetable, 'PUBLISHED');
    return HttpResponse.json(timetable);
  }),

  http.get(apiUrl('/timetables/:id/export'), ({ request, params, cookies }) => {
    const user = requireRole(cookies, ['DEPARTMENT_HEAD', 'TEACHER']);
    if (isResponse(user)) return user;
    const timetable = findTimetable(params.id);
    if (!timetable) return errorResponse(404, 'Not found');
    if (user.role === 'TEACHER' && timetable.status !== 'PUBLISHED')
      return errorResponse(404, 'Not found');
    const format = new URL(request.url).searchParams.get('format');
    if (format !== 'pdf' && format !== 'xlsx') return errorResponse(422, 'Unknown format');
    const type =
      format === 'pdf'
        ? 'application/pdf'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    return new HttpResponse(new Blob([`CHRONOS timetable v${timetable.version}`]), {
      headers: { 'Content-Type': type },
    });
  }),

  http.patch(apiUrl('/timetable-entries/:id'), async ({ request, params, cookies }) => {
    const user = requireRole(cookies, DH);
    if (isResponse(user)) return user;
    await latency();
    const db = getDb();
    const index = db.entries.findIndex((e) => e.entry_id === Number(params.id));
    const original = db.entries[index];
    if (!original) return errorResponse(404, 'Not found');
    const timetable = findTimetable(original.timetable_id);
    if (timetable?.status === 'PUBLISHED')
      return errorResponse(409, 'Published timetables cannot be edited');
    const body = ((await request.json().catch(() => ({}))) ?? {}) as UpdateTimetableEntryRequest;

    const room = body.room_id ? db.rooms.find((r) => r.room_id === body.room_id) : undefined;
    const teacher = body.teacher_id
      ? db.teachers.find((t) => t.teacher_id === body.teacher_id)
      : undefined;
    if ((body.room_id && !room) || (body.teacher_id && !teacher))
      return errorResponse(422, 'Unknown room or teacher');
    const date = body.date ?? original.date;
    const candidate: TimetableEntry = {
      ...original,
      ...body,
      date,
      day: dayOf(date),
      room_name: room?.room_name ?? original.room_name,
      teacher_name: teacher?.name ?? original.teacher_name,
    };
    if (toMinutes(candidate.end_time) <= toMinutes(candidate.start_time))
      return errorResponse(422, 'End time must be after start time'); // BR-07

    // BR-10: validate before saving; on conflict the original entry stays unchanged (FR-45).
    const others = db.entries.filter(
      (e) => e.timetable_id === original.timetable_id && e.entry_id !== original.entry_id,
    );
    if (
      detectConflicts([candidate, ...others]).some((c) => c.entry_ids.includes(candidate.entry_id))
    ) {
      return errorResponse(409, 'Change conflicts with another entry');
    }
    // BR-06: the teacher must be available in the new slot.
    const available = db.availability.some(
      (a) =>
        a.teacher_id === candidate.teacher_id &&
        a.day === candidate.day &&
        toMinutes(a.start_time) <= toMinutes(candidate.start_time) &&
        toMinutes(a.end_time) >= toMinutes(candidate.end_time),
    );
    if (!available) return errorResponse(409, 'Teacher is not available');

    const oldValues: ChangeValues = {};
    const newValues: ChangeValues = {};
    (['room_name', 'teacher_name', 'date', 'start_time', 'end_time'] as const).forEach((field) => {
      if (original[field] !== candidate[field]) {
        oldValues[field] = original[field];
        newValues[field] = candidate[field];
      }
    });
    db.entries[index] = candidate; // BR-11: only this entry changes.
    if (Object.keys(newValues).length > 0) {
      record(
        user,
        candidate.entry_id,
        `${candidate.course_code} · ${candidate.day.slice(0, 1)}${candidate.day.slice(1, 3).toLowerCase()} ${candidate.start_time}`,
        oldValues,
        newValues,
      );
    }
    return HttpResponse.json(candidate);
  }),
];

export { teacherIdOf };

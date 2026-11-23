import { describe, expect, it } from 'vitest';
import {
  ApiError,
  authApi,
  correctionRequestsApi,
  publicApi,
  studentsApi,
  timetablesApi,
} from '@/api';
import { MOCK_PASSWORD } from './data';
import { setMockSession } from './mockServer';

const DH = 1;
const ADMIN = 2;
const TEACHER = 3;

async function expectStatus(promise: Promise<unknown>, status: number) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ApiError);
  expect((error as ApiError).status).toBe(status);
}

describe('mock API – auth', () => {
  it('logs in with the design accounts and rejects wrong passwords generically', async () => {
    const user = await authApi.login({ email: 'HOD.CS@usindh.edu.pk', password: MOCK_PASSWORD });
    expect(user).toEqual(
      expect.objectContaining({ name: 'Dr. Farhan Shaikh', role: 'DEPARTMENT_HEAD' }),
    );
    expect(user).not.toHaveProperty('password');
    await expect(
      authApi.login({ email: 'hod.cs@usindh.edu.pk', password: 'Wrong1234' }),
    ).rejects.toThrow('Incorrect email or password.');
    await expect(
      authApi.login({ email: 'nobody@usindh.edu.pk', password: MOCK_PASSWORD }),
    ).rejects.toThrow('Incorrect email or password.');
  });

  it('me returns null when signed out', async () => {
    expect(await authApi.me()).toBeNull();
  });
});

describe('mock API – role checks (backend is the real check)', () => {
  it('rejects unauthenticated access with 401 (TC-24)', async () => {
    await expectStatus(studentsApi.list(), 401);
  });

  it('only administrators can change academic data (NFR-16)', async () => {
    setMockSession(TEACHER);
    await expectStatus(studentsApi.remove('S-0001'), 403);
    setMockSession(ADMIN);
    await studentsApi.remove('S-0001');
    await expectStatus(studentsApi.get('S-0001'), 404);
  });

  it('only a Department Head can approve (TC-19, BR-12)', async () => {
    setMockSession(TEACHER);
    await expectStatus(timetablesApi.approve(2), 403);
  });

  it('teachers only see published timetables', async () => {
    setMockSession(TEACHER);
    const list = await timetablesApi.list();
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((t) => t.status === 'PUBLISHED')).toBe(true);
    await expectStatus(timetablesApi.get(2), 404);
  });
});

describe('mock API – business rules', () => {
  it('paginates and searches students', async () => {
    setMockSession(ADMIN);
    const page = await studentsApi.list({ page: 1, page_size: 5 });
    expect(page.total).toBe(120);
    expect(page.items.map((s) => s.name)).toEqual([
      'Ayesha Siddiqui',
      'Hamza Khoso',
      'Mehwish Jatoi',
      'Bilal Panhwar',
      'Zainab Mangi',
    ]);
    const search = await studentsApi.list({ search: '2023-SE-004' });
    expect(search.items).toHaveLength(1);
  });

  it('requires a rejection reason of at least 10 characters (BR-13)', async () => {
    setMockSession(DH);
    await expectStatus(timetablesApi.reject(2, { reason: 'too short' }), 422);
    const rejected = await timetablesApi.reject(2, { reason: 'Two papers overlap for batch 2023' });
    expect(rejected.status).toBe('REJECTED');
  });

  it('only publishes approved timetables (BR-14)', async () => {
    setMockSession(DH);
    await expectStatus(timetablesApi.publish(2), 409);
    await timetablesApi.approve(2);
    const published = await timetablesApi.publish(2);
    expect(published.status).toBe('PUBLISHED');
  });

  it('rejects a conflicting single-entry edit and keeps the original (TC-13, FR-45)', async () => {
    setMockSession(DH);
    // Entry 201 is SE-361 Monday 08:30. Moving it onto CS-364 Monday 10:00 clashes for students.
    await expectStatus(
      timetablesApi.updateEntry(201, { start_time: '10:00', end_time: '11:30' }),
      409,
    );
    const { entries } = await timetablesApi.get(2);
    expect(entries.find((e) => e.entry_id === 201)?.start_time).toBe('08:30');
  });

  it('applies a valid edit to one entry only (TC-12, BR-11)', async () => {
    setMockSession(DH);
    const before = (await timetablesApi.get(2)).entries;
    const updated = await timetablesApi.updateEntry(212, { room_id: 'R-301' });
    expect(updated.room_name).toBe('Room 301');
    const after = (await timetablesApi.get(2)).entries;
    const changed = after.filter((e, i) => JSON.stringify(e) !== JSON.stringify(before[i]));
    expect(changed.map((e) => e.entry_id)).toEqual([212]);
  });

  it('reports the 2 student conflicts of the examination draft', async () => {
    setMockSession(DH);
    const report = await timetablesApi.validate(5);
    expect(report.counts.STUDENT).toBe(2);
    expect(report.conflicts).toHaveLength(2);
  });

  it('saves teacher correction requests as Pending (TC-21)', async () => {
    setMockSession(TEACHER);
    const created = await correctionRequestsApi.create({
      entry_id: 201,
      change_type: 'DAY_OR_TIME',
      description: 'Monday mornings clash with a department meeting.',
    });
    expect(created.status).toBe('PENDING');
    const mine = await correctionRequestsApi.list();
    expect(mine.every((r) => r.teacher_id === 'T-001')).toBe(true);
  });
});

describe('mock API – public viewer', () => {
  it('returns only the latest published version, without login (TC-23)', async () => {
    const result = await publicApi.getTimetable({
      department_id: 1,
      semester: 6,
      timetable_type: 'CLASS',
    });
    expect(result?.timetable.status).toBe('PUBLISHED');
    expect(result?.timetable.version).toBe(3);
    expect(result?.department_name).toBe('Software Engineering');
  });

  it('returns null when nothing is published', async () => {
    const result = await publicApi.getTimetable({
      department_id: 3,
      semester: 2,
      timetable_type: 'CLASS',
    });
    expect(result).toBeNull();
  });
});

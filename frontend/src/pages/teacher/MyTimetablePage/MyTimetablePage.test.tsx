import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiUrl } from '@/mocks/handlers';
import { getDb, setMockSession } from '@/mocks/mockServer';
import { server } from '@/mocks/server';
import { renderApp } from '@/test/utils';

const TEACHER = 3; // Dr. Rabia Abro, T-001

/** The stat card whose label is `label` (rendered as a description list). */
function stat(label: string) {
  const term = screen.getByText(label, { selector: '.stat__label span' });
  const card = term.closest('.stat');
  if (!(card instanceof HTMLElement)) throw new Error(`no stat card ${label}`);
  return card;
}

async function renderPage() {
  setMockSession(TEACHER);
  const view = renderApp('/teacher/timetable');
  await screen.findByRole('heading', { level: 1, name: 'My Timetable' });
  return view;
}

/** Waits until the published timetable and the teacher's classes are shown. */
async function classesList() {
  const card = await screen.findByRole('region', { name: 'My classes' });
  await waitFor(() => expect(within(card).getAllByRole('button')).toHaveLength(4));
  return card;
}

describe('MyTimetablePage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(2026, 10, 22, 9, 0)); // Sunday 22 Nov 2026, 09:00
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the header and the latest published version banner', async () => {
    await renderPage();
    expect(
      await screen.findByText('Software Engineering · Semester 6 · Fall 2026'),
    ).toBeInTheDocument();
    expect(await screen.findByText('Latest published version: v3.')).toBeInTheDocument();
    expect(
      screen.getByText('Approved and published by the Department Head on Mon 10:42.'),
    ).toBeInTheDocument();
  });

  it('shows the three stat cards from the API', async () => {
    await renderPage();
    await classesList();

    expect(stat('Next class')).toHaveTextContent('Mon 08:30');
    expect(stat('Next class')).toHaveTextContent('SE-361 · Lab 2');

    expect(stat('Classes this week')).toHaveTextContent('4');
    expect(stat('Classes this week')).toHaveTextContent('All in Semester 6');

    await waitFor(() =>
      expect(stat('Open requests')).toHaveTextContent('Tuesday 10:00 correction · Pending'),
    );
    expect(within(stat('Open requests')).getByText('1')).toBeInTheDocument();
  });

  it("shows only the teacher's classes on the weekly grid", async () => {
    await renderPage();
    const card = await screen.findByRole('region', { name: 'This week' });
    const grid = await within(card).findByRole('table', { name: 'My weekly timetable' });
    await waitFor(() => expect(within(grid).getAllByText('SE-361')).toHaveLength(4));
    expect(within(grid).queryByText('CS-363')).not.toBeInTheDocument();
    expect(within(grid).queryByText('Free')).not.toBeInTheDocument();
  });

  it('lists my classes with day, time and room', async () => {
    await renderPage();
    const card = await classesList();
    const items = within(card).getAllByRole('listitem');
    expect(items).toHaveLength(4);
    expect(items[0]).toHaveTextContent('Mon');
    expect(items[0]).toHaveTextContent('SE-361 Software Construction');
    expect(items[0]).toHaveTextContent('08:30 – 10:00 · Lab 2');
    expect(items[3]).toHaveTextContent('Fri');
  });

  it('sends a correction request from the header button and updates Open requests', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
    await renderPage();
    await classesList();
    await waitFor(() => expect(within(stat('Open requests')).getByText('1')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Request a correction' }));
    const dialog = await screen.findByRole('dialog', { name: 'Request a correction' });
    expect(within(dialog).getByText('The Department Head reviews every request.')).toBeVisible();

    await user.type(
      within(dialog).getByLabelText('Reason'),
      'The Monday lab clashes with a faculty meeting.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Send request' }));

    expect(await screen.findByText('Request sent')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(within(stat('Open requests')).getByText('2')).toBeInTheDocument());
    expect(stat('Open requests')).toHaveTextContent('Monday 08:30 correction · Pending');
  });

  it('preselects the class that was clicked in My classes', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
    await renderPage();
    const card = await classesList();

    await user.click(
      within(card).getByRole('button', {
        name: /SE-361 Software Construction, Wednesday 12:00 – 13:30/,
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Request a correction' });
    const select = within(dialog).getByLabelText('Timetable entry');
    expect(select).toHaveDisplayValue('SE-361 · Wednesday 12:00 – 13:30');

    await user.click(within(dialog).getByRole('button', { name: 'Close dialog' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('preselects the class that was clicked on the grid', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
    await renderPage();
    await classesList();
    const grid = screen.getByRole('table', { name: 'My weekly timetable' });

    await user.click(within(grid).getByRole('button', { name: /^Friday 13:30 – 15:00/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Request a correction' });
    expect(within(dialog).getByLabelText('Timetable entry')).toHaveDisplayValue(
      'SE-361 · Friday 13:30 – 15:00',
    );
  });

  it('shows an empty state when no timetable is published', async () => {
    server.use(http.get(apiUrl('/timetables/mine'), () => HttpResponse.json([])));
    await renderPage();
    expect(await screen.findByText('No timetable has been published yet.')).toBeInTheDocument();
    expect(screen.queryByText(/Latest published version/)).not.toBeInTheDocument();
    expect(stat('Next class')).toHaveTextContent('–');
    expect(stat('Classes this week')).toHaveTextContent('–');
  });

  it('shows an error with a retry when the timetable cannot be loaded', async () => {
    server.use(
      http.get(apiUrl('/timetables/mine'), () =>
        HttpResponse.json({ detail: 'boom' }, { status: 500 }),
      ),
    );
    await renderPage();
    expect(await screen.findByText('Your timetable could not be loaded.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText('No timetable has been published yet.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Request a correction' })).toBeDisabled();
    // The requests still load.
    await waitFor(() => expect(within(stat('Open requests')).getByText('1')).toBeInTheDocument());
  });

  it('keeps the timetable on screen when a background reload fails', async () => {
    const { queryClient } = await renderPage();
    await classesList();
    server.use(
      http.get(apiUrl('/timetables/mine'), () =>
        HttpResponse.json({ detail: 'boom' }, { status: 500 }),
      ),
    );
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['timetables'] });
    });

    // The reload really failed: the query is in the error state but keeps its data.
    const queries = queryClient.getQueryCache().findAll({ queryKey: ['timetables'] });
    expect(queries.filter((q) => q.state.status === 'error' && q.state.data)).toHaveLength(1);
    expect(screen.queryByText('Your timetable could not be loaded.')).not.toBeInTheDocument();
    expect(screen.getByText('Latest published version: v3.')).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'My classes' })).getAllByRole('button'),
    ).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Request a correction' })).toBeEnabled();
  });

  it("does not count another teacher's requests as open requests", async () => {
    server.use(
      http.get(apiUrl('/correction-requests'), () =>
        HttpResponse.json([
          {
            request_id: 81,
            teacher_id: 'T-002',
            entry_id: 300,
            change_type: 'ROOM',
            entry_label: 'CS-363 · Monday 10:00 – 11:30',
            description: 'Another teacher request.',
            status: 'PENDING',
            response: null,
            reviewed_by: null,
            created_at: '2026-11-21T10:00:00',
          },
        ]),
      ),
    );
    await renderPage();
    await classesList();
    await waitFor(() => expect(within(stat('Open requests')).getByText('0')).toBeInTheDocument());
  });

  it('shows the classes of every semester the teacher teaches in (FR-53)', async () => {
    // A second published timetable (Semester 4) with one more class of T-001.
    const db = getDb();
    const current = db.timetables.find((t) => t.status === 'PUBLISHED' && t.semester === 6);
    const ownEntry = db.entries.find(
      (e) => e.timetable_id === current?.timetable_id && e.teacher_id === 'T-001',
    );
    if (!current || !ownEntry) throw new Error('seed data changed');
    const semester4 = { ...current, timetable_id: 900, semester: 4, version: 1 };
    db.timetables.push(semester4);
    db.entries.push({
      ...ownEntry,
      entry_id: 9001,
      timetable_id: 900,
      course_code: 'SE-241',
      course_title: 'Object Oriented Programming',
      day: 'FRIDAY',
      start_time: '13:30',
      end_time: '15:00',
    });

    await renderPage();
    expect(
      await screen.findByText('Software Engineering · Semesters 4 and 6 · Fall 2026'),
    ).toBeInTheDocument();
    const card = await screen.findByRole('region', { name: 'My classes' });
    await waitFor(() => expect(within(card).getAllByRole('button')).toHaveLength(5));
    expect(within(card).getByText(/SE-241/)).toBeInTheDocument();
    expect(stat('Classes this week')).toHaveTextContent('All in Semesters 4 and 6');
  });

  it('shows empty states when the teacher has no classes', async () => {
    server.use(
      http.get(apiUrl('/timetables/mine'), () =>
        HttpResponse.json([
          {
            timetable: {
              timetable_id: 1,
              department_id: 1,
              semester: 6,
              timetable_type: 'CLASS',
              version: 3,
              status: 'PUBLISHED',
              start_date: '2026-09-01',
              published_at: '2026-11-16T10:42:00',
            },
            entries: [],
          },
        ]),
      ),
    );
    await renderPage();
    const classes = await screen.findByRole('region', { name: 'My classes' });
    expect(
      await within(classes).findByText('You have no classes in this timetable.'),
    ).toBeInTheDocument();
    const week = screen.getByRole('region', { name: 'This week' });
    expect(within(week).getByText('You have no classes in this timetable.')).toBeInTheDocument();
    expect(stat('Next class')).toHaveTextContent('No classes');
    expect(stat('Classes this week')).toHaveTextContent('0');
  });

  it('moves Next class on while the page stays open', async () => {
    vi.setSystemTime(new Date(2026, 10, 23, 8, 29)); // Monday 08:29
    await renderPage();
    await classesList();
    expect(stat('Next class')).toHaveTextContent('Mon 08:30');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2 * 60_000); // 08:31, the Monday class has started
    });
    await waitFor(() => expect(stat('Next class')).toHaveTextContent('Tue 10:00'));
  });

  it('explains when the account is not linked to a teacher record', async () => {
    const rabia = getDb().teachers.find((t) => t.teacher_id === 'T-001');
    if (!rabia) throw new Error('mock teacher T-001 missing');
    rabia.user_id = 0; // unlink the account from the teacher record
    await renderPage();
    expect(
      await screen.findByText('Your account is not linked to a teacher record.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Contact your department administrator.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Request a correction' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'My classes' })).not.toBeInTheDocument();
  });
});

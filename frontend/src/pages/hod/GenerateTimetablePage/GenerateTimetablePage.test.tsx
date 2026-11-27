import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiUrl, getDb, setMockSession } from '@/mocks/mockServer';
import { server } from '@/mocks/server';
import { renderApp } from '@/test/utils';

const DEPARTMENT_HEAD = 1;
const GENERATE_URL = apiUrl('/timetables/generate');

/** Counts generate requests that reach the mock API. */
function countGenerateRequests() {
  const counter = { calls: 0 };
  server.events.on('request:start', ({ request }) => {
    if (request.method === 'POST' && request.url === GENERATE_URL) counter.calls += 1;
  });
  return counter;
}

/** Next version the mock API will give a Semester 6 Software Engineering timetable. */
function nextVersion(type: 'CLASS' | 'EXAMINATION') {
  return (
    getDb()
      .timetables.filter(
        (t) => t.department_id === 1 && t.semester === 6 && t.timetable_type === type,
      )
      .reduce((max, t) => Math.max(max, t.version), 0) + 1
  );
}

async function openPage(route = '/hod/generate') {
  setMockSession(DEPARTMENT_HEAD);
  renderApp(route);
  await screen.findByRole('heading', { level: 1, name: 'Generate Timetable' });
  // The form appears once the departments have loaded.
  await screen.findByRole('button', { name: 'Generate timetable' });
}

const startDate = () => screen.getByLabelText('Start date') as HTMLInputElement;
const endDate = () => screen.getByLabelText('End date') as HTMLInputElement;

afterEach(() => {
  server.events.removeAllListeners();
  vi.restoreAllMocks();
});

describe('GenerateTimetablePage', () => {
  it('shows the default settings, data counts and the empty result', async () => {
    await openPage();
    expect(screen.getByRole('radio', { name: 'Regular class' })).toBeChecked();
    expect(screen.getByLabelText('Department')).toHaveDisplayValue('Software Engineering');
    expect(screen.getByLabelText('Semester')).toHaveDisplayValue('Semester 6');
    expect(startDate()).toHaveValue('2026-09-01');
    expect(endDate()).toHaveValue('2027-01-15');
    expect(screen.getByText('Rules always enforced')).toBeInTheDocument();
    expect(screen.getByText('Teacher availability is respected')).toBeInTheDocument();
    expect(screen.getByText('No draft generated yet')).toBeInTheDocument();

    const counts = screen.getByRole('group', { name: 'Academic data' });
    const students = getDb().students.filter((s) => s.department_id === 1).length;
    await waitFor(() => expect(within(counts).getByText(String(students))).toBeInTheDocument());
    expect(within(counts).getByText('Students')).toBeInTheDocument();
    expect(within(counts).getByText('Rooms')).toBeInTheDocument();
  });

  it.each([
    ['equal to', '2026-09-01', '2026-09-01'],
    ['before', '2027-01-15', '2026-09-01'],
  ])('rejects an end date %s the start date without calling the API', async (_, start, end) => {
    const user = userEvent.setup();
    const generate = countGenerateRequests();
    await openPage();

    fireEvent.change(startDate(), { target: { value: start } });
    fireEvent.change(endDate(), { target: { value: end } });
    await user.click(screen.getByRole('button', { name: 'Generate timetable' }));

    expect(await screen.findByText('End date must be after the start date.')).toBeInTheDocument();
    expect(endDate()).toHaveAttribute('aria-invalid', 'true');
    expect(generate.calls).toBe(0);
    expect(screen.getByText('No draft generated yet')).toBeInTheDocument();
  });

  it('generates a draft and shows its entries and conflict check', async () => {
    const user = userEvent.setup();
    await openPage();
    const version = nextVersion('CLASS');
    const published = getDb().timetables.find(
      (t) => t.timetable_type === 'CLASS' && t.status === 'PUBLISHED',
    );
    const entryCount = getDb().entries.filter(
      (e) => e.timetable_id === published?.timetable_id,
    ).length;

    await user.click(screen.getByRole('button', { name: 'Generate timetable' }));

    expect(await screen.findByText(`Draft v${version} generated`)).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Regular class timetable' }),
    ).toBeInTheDocument();
    expect(screen.getByText(`Draft v${version}`)).toBeInTheDocument();
    expect(
      screen.getByText(
        'Software Engineering · Semester 6 · Mon – Fri weekly · 01 Sep 2026 – 15 Jan 2027',
      ),
    ).toBeInTheDocument();

    expect(entryCount).toBe(18);
    expect(screen.getByText('Showing 1–8 of 18 entries')).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(1 + 8);
    expect(within(table).getAllByText('OK')).toHaveLength(8);
    expect(within(table).getAllByText('Mon').length).toBeGreaterThan(0);
    expect(within(table).getAllByText('08:30 – 10:00').length).toBeGreaterThan(0);

    const pills = screen.getByRole('list', { name: 'Conflict check' });
    for (const label of ['Student', 'Teacher', 'Classroom', 'Time slot', 'Capacity']) {
      expect(within(pills).getByText(`${label} · 0 conflicts`)).toBeInTheDocument();
    }
    expect(screen.getByText('No conflicts found.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Showing 9–16 of 18 entries')).toBeInTheDocument();
  });

  it("offers only the Department Head's own department", async () => {
    await openPage();
    const department = screen.getByLabelText('Department');
    // The mock data has three departments; Dr. Arifa Bhutto leads Software Engineering only.
    expect(
      within(department)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Software Engineering']);
  });

  it('fills in the dates from an academic session (FR-09)', async () => {
    const user = userEvent.setup();
    await openPage();
    const session = screen.getByLabelText('Academic session');
    await waitFor(() =>
      expect(
        within(session).getByRole('option', {
          name: 'Spring 2027 (01 Feb 2027 – 15 Jun 2027)',
        }),
      ).toBeInTheDocument(),
    );
    expect(session).toHaveDisplayValue('Custom dates');

    await user.selectOptions(session, 'Spring 2027 (01 Feb 2027 – 15 Jun 2027)');
    expect(startDate()).toHaveValue('2027-02-01');
    expect(endDate()).toHaveValue('2027-06-15');

    // Editing a date by hand switches back to custom dates.
    fireEvent.change(endDate(), { target: { value: '2027-06-10' } });
    expect(session).toHaveDisplayValue('Custom dates');
    expect(startDate()).toHaveValue('2027-02-01');
  });

  it('shows the loading state while generating', async () => {
    const user = userEvent.setup();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    // Holds the request, then falls through to the normal mock handler.
    server.use(
      http.post(GENERATE_URL, async () => {
        await gate;
      }),
    );
    await openPage();

    await user.click(screen.getByRole('button', { name: 'Generate timetable' }));
    const button = await screen.findByRole('button', { name: 'Generating…' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('aria-busy', 'true');

    release();
    expect(await screen.findByRole('button', { name: 'Generate timetable' })).toBeEnabled();
    expect(await screen.findByText('No conflicts found.')).toBeInTheDocument();
  });

  it('preselects Examination from ?type=EXAMINATION with exam dates', async () => {
    await openPage('/hod/generate?type=EXAMINATION');
    expect(screen.getByRole('radio', { name: 'Examination' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Regular class' })).not.toBeChecked();
    expect(startDate()).toHaveValue('2027-01-04');
    expect(endDate()).toHaveValue('2027-01-15');
  });

  it('offers an exam duration only for examination timetables (FR-25)', async () => {
    const user = userEvent.setup();
    await openPage();
    expect(screen.queryByLabelText('Exam duration')).not.toBeInTheDocument();
    expect(screen.queryByText('Every paper gets the chosen exam duration')).not.toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Examination' }));
    const duration = screen.getByLabelText('Exam duration');
    expect(duration).toHaveDisplayValue('3 hours');
    expect(duration).toHaveAccessibleDescription('Length of each paper.');
    expect(screen.getByText('Every paper gets the chosen exam duration')).toBeInTheDocument();
  });

  it('sends the chosen exam duration with the generate request', async () => {
    const bodies: unknown[] = [];
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'POST' && request.url === GENERATE_URL) {
        void request
          .clone()
          .json()
          .then((body: unknown) => bodies.push(body));
      }
    });
    const user = userEvent.setup();
    await openPage('/hod/generate?type=EXAMINATION');

    await user.selectOptions(screen.getByLabelText('Exam duration'), '2 hours');
    await user.click(screen.getByRole('button', { name: 'Generate timetable' }));

    expect(await screen.findByText(/^Draft v\d+ generated$/)).toBeInTheDocument();
    expect(bodies).toEqual([
      expect.objectContaining({ timetable_type: 'EXAMINATION', exam_duration_minutes: 120 }),
    ]);
  });

  it('does not send an exam duration for a class timetable', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'POST' && request.url === GENERATE_URL) {
        void request
          .clone()
          .json()
          .then((body: Record<string, unknown>) => bodies.push(body));
      }
    });
    const user = userEvent.setup();
    await openPage();
    await user.click(screen.getByRole('button', { name: 'Generate timetable' }));

    expect(await screen.findByText(/^Draft v\d+ generated$/)).toBeInTheDocument();
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).not.toHaveProperty('exam_duration_minutes');
  });

  it('switches the default dates with the type until the user edits them', async () => {
    const user = userEvent.setup();
    await openPage();
    await user.click(screen.getByRole('radio', { name: 'Examination' }));
    await waitFor(() => expect(startDate()).toHaveValue('2027-01-04'));

    fireEvent.change(endDate(), { target: { value: '2027-01-20' } });
    await user.click(screen.getByRole('radio', { name: 'Regular class' }));
    expect(startDate()).toHaveValue('2027-01-04');
    expect(endDate()).toHaveValue('2027-01-20');
  });

  it('sends the draft to review and opens the review page', async () => {
    const user = userEvent.setup();
    await openPage();
    await user.click(screen.getByRole('button', { name: 'Generate timetable' }));
    await screen.findByText('No conflicts found.');

    await user.click(screen.getByRole('button', { name: 'Send to review' }));

    expect(await screen.findByText('Sent to review')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/hod/review'));
    const created = getDb().timetables.at(-1);
    expect(created?.status).toBe('PENDING_APPROVAL');
  });

  it('reopens a draft from ?id= and lists its conflicts', async () => {
    await openPage('/hod/generate?type=EXAMINATION&id=5');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Examination timetable' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Draft v3')).toBeInTheDocument();
    expect(
      screen.getByText(/Examination period · 04 Jan 2027 – 15 Jan 2027 · Exam duration 3 hours$/),
    ).toBeInTheDocument();

    const pills = screen.getByRole('list', { name: 'Conflict check' });
    expect(within(pills).getByText('Student · 2 conflicts')).toBeInTheDocument();
    expect(within(pills).getByText('Teacher · 0 conflicts')).toBeInTheDocument();
    expect(screen.getByText('2 unresolved conflicts')).toBeInTheDocument();
    expect(screen.getAllByText('Conflict').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Send to review' })).toBeEnabled();
  });

  it('lists examination papers with their dates, in date order (FR-28)', async () => {
    await openPage('/hod/generate?type=EXAMINATION&id=5');
    const table = await screen.findByRole('table', { name: 'Examination timetable entries' });
    expect(within(table).getByRole('columnheader', { name: 'Date' })).toBeInTheDocument();
    const firstCells = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.querySelector('td')?.textContent);
    expect(firstCells).toEqual([
      'Mon 04 Jan 2027',
      'Tue 05 Jan 2027',
      'Tue 05 Jan 2027',
      'Thu 07 Jan 2027',
      'Fri 08 Jan 2027',
      'Fri 08 Jan 2027',
    ]);
  });

  it('keeps the draft, entries and downloads when only the conflict check fails', async () => {
    let fail = true;
    server.use(
      http.post(apiUrl('/timetables/:id/validate'), () =>
        fail ? HttpResponse.json({ detail: 'boom' }, { status: 500 }) : undefined,
      ),
    );
    const user = userEvent.setup();
    await openPage('/hod/generate?type=EXAMINATION&id=5');
    expect(await screen.findByText('The conflict check could not be loaded.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Examination timetable' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Excel' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Send to review' })).toBeEnabled();
    const table = screen.getByRole('table', { name: 'Examination timetable entries' });
    expect(within(table).getAllByText('Unknown')).toHaveLength(6);
    expect(screen.queryByRole('list', { name: 'Conflict check' })).not.toBeInTheDocument();
    expect(screen.queryByText(/boom/)).not.toBeInTheDocument();

    fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('2 unresolved conflicts')).toBeInTheDocument();
    expect(screen.queryByText('The conflict check could not be loaded.')).not.toBeInTheDocument();
  });

  it('shows only the first 10 conflicts until "Show all" is selected', async () => {
    server.use(
      http.post(apiUrl('/timetables/:id/validate'), () =>
        HttpResponse.json({
          timetable_id: 5,
          conflicts: Array.from({ length: 14 }, (_, i) => ({
            conflict_type: 'STUDENT',
            description: `Overlap number ${i + 1}`,
            entry_ids: [501],
          })),
          counts: { STUDENT: 14, TEACHER: 0, CLASSROOM: 0, TIME_SLOT: 0, CAPACITY: 0 },
        }),
      ),
    );
    const user = userEvent.setup();
    await openPage('/hod/generate?type=EXAMINATION&id=5');
    expect(await screen.findByText('14 unresolved conflicts')).toBeInTheDocument();
    expect(screen.getByText('Overlap number 10')).toBeInTheDocument();
    expect(screen.queryByText('Overlap number 11')).not.toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: 'Show all 14 conflicts' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(screen.getByText('Overlap number 14')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show fewer' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('disables Send to review when the reopened timetable is not a draft', async () => {
    await openPage('/hod/generate?id=2');
    expect(await screen.findByText('Pending approval v4')).toBeInTheDocument();
    const send = screen.getByRole('button', { name: 'Send to review' });
    expect(send).toBeDisabled();
    expect(send).toHaveAccessibleDescription(
      'Only a draft can be sent to review. This version is pending approval.',
    );
  });

  it('shows an error when the timetable cannot be opened', async () => {
    await openPage('/hod/generate?id=999');
    expect(await screen.findByText('This timetable could not be opened.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('downloads the draft as Excel and shows a generic error when the PDF fails', async () => {
    const createObjectURL = vi.fn(() => 'blob:chronos-test');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const user = userEvent.setup();
    await openPage('/hod/generate?type=EXAMINATION&id=5');
    await screen.findByRole('heading', { level: 2, name: 'Examination timetable' });

    await user.click(screen.getByRole('button', { name: 'Excel' }));
    expect(await screen.findByText('Excel file downloaded')).toBeInTheDocument();
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);

    server.use(
      http.get(apiUrl('/timetables/:id/export'), () =>
        HttpResponse.json({ detail: 'Traceback: boom' }, { status: 500 }),
      ),
    );
    await user.click(screen.getByRole('button', { name: 'PDF' }));
    expect(await screen.findByText('PDF download failed')).toBeInTheDocument();
    expect(screen.queryByText(/Traceback/)).not.toBeInTheDocument();
  });

  it('shows an error for data counts that fail and retries them', async () => {
    const user = userEvent.setup();
    server.use(
      http.get(apiUrl('/rooms'), () => HttpResponse.json({ detail: 'boom' }, { status: 500 }), {
        once: true,
      }),
    );
    await openPage();

    expect(await screen.findByText('Some data counts could not be loaded.')).toBeInTheDocument();
    const counts = screen.getByRole('group', { name: 'Academic data' });
    expect(within(counts).getByText('–')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    const rooms = getDb().rooms.length;
    await waitFor(() =>
      expect(screen.queryByText('Some data counts could not be loaded.')).not.toBeInTheDocument(),
    );
    expect(within(counts).getAllByText(String(rooms)).length).toBeGreaterThan(0);
    expect(within(counts).queryByText('–')).not.toBeInTheDocument();
  });
});

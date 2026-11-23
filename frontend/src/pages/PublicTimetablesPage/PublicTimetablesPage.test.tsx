import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiUrl } from '@/mocks/handlers';
import { getDb, setMockSession } from '@/mocks/mockServer';
import { server } from '@/mocks/server';
import { renderApp } from '@/test/utils';

const CLASS_TITLE = 'Class timetable · Software Engineering · Semester 6';
const EXAM_TITLE = 'Examination timetable · Software Engineering · Semester 6';
const NOTHING = 'No published timetable is available yet.';

/** Path prefix of the mock API (VITE_API_BASE_URL may contain one). */
const API_PREFIX = new URL(apiUrl('/'), 'http://localhost').pathname.replace(/\/$/, '');

/** Records "METHOD /path?query" of every request the page sends. */
function watchRequests() {
  const requests: { method: string; path: string; search: string }[] = [];
  server.events.on('request:start', ({ request }) => {
    const url = new URL(request.url);
    requests.push({
      method: request.method,
      path: url.pathname.slice(API_PREFIX.length),
      search: url.search,
    });
  });
  return requests;
}

async function openPage(route = '/timetables') {
  const view = renderApp(route);
  await screen.findByRole('heading', { level: 1, name: 'Find your timetable' });
  return view;
}

const downloadButton = () => screen.getByRole('button', { name: 'Download PDF' });

describe('PublicTimetablesPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 22, 9, 0));
  });

  afterEach(() => {
    server.events.removeAllListeners();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows the public top bar with a staff sign-in link', async () => {
    await openPage();
    expect(screen.getByText('CHRONOS')).toBeInTheDocument();
    expect(screen.getByText('Published Timetables')).toBeInTheDocument();
    expect(screen.getByText('Public · no login required')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Staff sign in →' })).toHaveAttribute('href', '/login');
    expect(
      screen.getByText(
        'Only timetables approved and published by the Department Head appear here.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/timetables');
  });

  it('shows the latest published class timetable by default with teachers and courses', async () => {
    await openPage();
    const card = await screen.findByRole('region', { name: CLASS_TITLE });
    expect(
      await within(card).findByText('Version 3 · Published Mon 10:42 · Read-only'),
    ).toBeInTheDocument();
    expect(within(card).getByText('Published')).toBeInTheDocument();
    expect(within(card).getAllByText('Dr. Rabia Abro').length).toBeGreaterThan(0);
    expect(within(card).getAllByText('Engr. Imran Chandio').length).toBeGreaterThan(0);
    // Read-only: grid entries are not buttons.
    expect(within(card).queryByRole('button')).not.toBeInTheDocument();

    expect(screen.getByLabelText('Department')).toHaveValue('1');
    expect(screen.getByLabelText('Semester')).toHaveValue('6');
    expect(screen.getByRole('radio', { name: 'Regular class' })).toBeChecked();

    const courses = screen.getByRole('region', { name: 'Courses this semester' });
    const rows = within(courses).getAllByRole('listitem');
    expect(rows).toHaveLength(6);
    expect(rows[0]).toHaveTextContent('SE-361Software ConstructionDr. Rabia Abro');
    expect(rows[5]).toHaveTextContent('HU-366Technical WritingMs. Nida Rajput');
    // The chip uses the same colour as the grid (SE-361 is c1, HU-366 is c6).
    expect(within(rows[0] as HTMLElement).getByText('SE-361')).toHaveClass('pub-chip--c1');
    expect(within(rows[5] as HTMLElement).getByText('HU-366')).toHaveClass('pub-chip--c6');

    const notes = screen.getByRole('region', { name: 'Good to know' });
    expect(notes).toHaveTextContent('Always shows the latest published version');
    expect(notes).toHaveTextContent('Drafts and rejected timetables are never shown');
    expect(notes).toHaveTextContent('Questions? Contact your department office');
    expect(downloadButton()).toBeEnabled();
  });

  it('switches to the published examination timetable and never shows the draft', async () => {
    const user = userEvent.setup();
    await openPage();
    await screen.findByRole('region', { name: CLASS_TITLE });

    await user.click(screen.getByRole('radio', { name: 'Examination' }));
    const card = await screen.findByRole('region', { name: EXAM_TITLE });
    expect(
      await within(card).findByText('Version 2 · Published Fri 16:30 · Read-only'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Version 3/)).not.toBeInTheDocument();

    const dates = within(card).getByRole('region', { name: 'Examination dates' });
    const papers = within(dates).getAllByRole('listitem');
    expect(papers).toHaveLength(6);
    expect(papers[0]).toHaveTextContent('Mon 04 Jan 2027');
    expect(papers[0]).toHaveTextContent('08:30 – 11:30');
    expect(papers[0]).toHaveTextContent('SE-361');
    expect(within(card).getAllByText('Exam Hall A').length).toBeGreaterThan(0);
    expect(within(card).getByRole('table', { name: EXAM_TITLE })).toBeInTheDocument();
  });

  it('shows the empty message and disables Download PDF when nothing is published', async () => {
    const user = userEvent.setup();
    await openPage();
    await screen.findByRole('region', { name: CLASS_TITLE });

    await user.selectOptions(screen.getByLabelText('Semester'), '3');
    const card = await screen.findByRole('region', {
      name: 'Class timetable · Software Engineering · Semester 3',
    });
    expect(await within(card).findByText(NOTHING)).toBeInTheDocument();
    expect(
      within(card).getByText(
        'Only approved timetables appear here. Try another department, semester or timetable type.',
      ),
    ).toBeInTheDocument();
    expect(downloadButton()).toBeDisabled();
    expect(
      within(screen.getByRole('region', { name: 'Courses this semester' })).queryAllByRole(
        'listitem',
      ),
    ).toHaveLength(0);
  });

  it('never shows a timetable that is not marked as published', async () => {
    server.use(
      http.get(apiUrl('/public/timetables'), ({ request }) => {
        // The index falls through to the normal mock handler.
        if (!new URL(request.url).searchParams.has('department_id')) return undefined;
        const db = getDb();
        const draft = db.timetables.find((t) => t.timetable_id === 2);
        return HttpResponse.json({
          timetable: { ...draft, status: 'DRAFT' },
          entries: db.entries.filter((e) => e.timetable_id === 2),
          department_name: 'Software Engineering',
        });
      }),
    );
    await openPage();
    const card = await screen.findByRole('region', { name: CLASS_TITLE });
    expect(await within(card).findByText(NOTHING)).toBeInTheDocument();
    expect(screen.queryByText(/Version 4/)).not.toBeInTheDocument();
    expect(within(card).queryByText('SE-361')).not.toBeInTheDocument();
    expect(downloadButton()).toBeDisabled();
  });

  it('only calls the public timetable endpoints', async () => {
    const requests = watchRequests();
    const user = userEvent.setup();
    await openPage();
    await screen.findByRole('region', { name: CLASS_TITLE });
    await user.click(screen.getByRole('radio', { name: 'Examination' }));
    await screen.findByRole('region', { name: EXAM_TITLE });
    await user.selectOptions(screen.getByLabelText('Department'), '2');
    await screen.findByText(NOTHING);

    expect(requests.length).toBeGreaterThan(2);
    for (const request of requests) {
      if (request.path === '/auth/me') continue;
      expect(request.method).toBe('GET');
      expect(request.path.startsWith('/public/timetables')).toBe(true);
    }
  });

  it('downloads the shown timetable as PDF and shows a toast', async () => {
    const requests = watchRequests();
    const createObjectURL = vi.fn(() => 'blob:chronos-test');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const fileNames: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      fileNames.push(this.download);
    });
    const user = userEvent.setup();
    await openPage();
    await screen.findByRole('region', { name: CLASS_TITLE });
    await waitFor(() => expect(downloadButton()).toBeEnabled());

    await user.click(downloadButton());
    expect(await screen.findByText('Download started')).toBeInTheDocument();
    expect(screen.getByText(`${CLASS_TITLE} · Version 3 (PDF)`)).toBeInTheDocument();
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(fileNames).toEqual(['software-engineering_semester-6_class_v3.pdf']);
    expect(requests).toContainEqual({
      method: 'GET',
      path: '/public/timetables/1/export',
      search: '?format=pdf',
    });
  });

  it('shows an error toast when the PDF cannot be downloaded', async () => {
    server.use(
      http.get(apiUrl('/public/timetables/:id/export'), () =>
        HttpResponse.json({ detail: 'boom: stack trace' }, { status: 500 }),
      ),
    );
    const user = userEvent.setup();
    await openPage();
    await screen.findByRole('region', { name: CLASS_TITLE });
    await waitFor(() => expect(downloadButton()).toBeEnabled());

    await user.click(downloadButton());
    expect(await screen.findByText('The PDF could not be downloaded.')).toBeInTheDocument();
    expect(screen.queryByText(/boom/)).not.toBeInTheDocument();
  });

  it('preselects the filters from the URL query', async () => {
    await openPage('/timetables?department=1&semester=6&type=EXAMINATION');
    expect(await screen.findByRole('region', { name: EXAM_TITLE })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Examination' })).toBeChecked();
    expect(screen.getByLabelText('Semester')).toHaveValue('6');
  });

  it('ignores invalid values in the URL query', async () => {
    await openPage('/timetables?department=999&semester=42&type=DRAFT');
    expect(await screen.findByRole('region', { name: CLASS_TITLE })).toBeInTheDocument();
    expect(screen.getByLabelText('Department')).toHaveValue('1');
  });

  it('shows a generic error with a retry when the published list cannot be loaded', async () => {
    server.use(
      http.get(apiUrl('/public/timetables'), () =>
        HttpResponse.json({ detail: 'database exploded' }, { status: 500 }),
      ),
    );
    await openPage();
    expect(
      await screen.findByText('Published timetables could not be loaded.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText(/exploded/)).not.toBeInTheDocument();
    expect(downloadButton()).toBeDisabled();
  });

  it('shows an error state when the selected timetable cannot be loaded', async () => {
    server.use(
      http.get(apiUrl('/public/timetables'), ({ request }) => {
        if (!new URL(request.url).searchParams.has('department_id')) return undefined;
        return HttpResponse.json({ detail: 'boom' }, { status: 500 });
      }),
    );
    await openPage();
    expect(await screen.findByText('The timetable could not be loaded.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('says the courses are unavailable, not empty, when the timetable fails to load', async () => {
    server.use(
      http.get(apiUrl('/public/timetables'), ({ request }) => {
        if (!new URL(request.url).searchParams.has('department_id')) return undefined;
        return HttpResponse.json({ detail: 'boom' }, { status: 500 });
      }),
    );
    await openPage();
    await screen.findByText('The timetable could not be loaded.');
    expect(screen.getByText('Courses are shown once the timetable loads.')).toBeInTheDocument();
    expect(screen.queryByText('No courses to show.')).not.toBeInTheDocument();
  });

  it('loads a shared link in parallel with the published list', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(apiUrl('/public/timetables'), async ({ request }) => {
        if (!new URL(request.url).searchParams.has('department_id')) await gate;
        return undefined;
      }),
    );
    const requests = watchRequests();
    await openPage('/timetables?department=1&semester=6&type=EXAMINATION');
    // The timetable request starts while the index is still held back.
    await waitFor(() =>
      expect(
        requests.some(
          (r) =>
            r.search.includes('department_id=1') && r.search.includes('timetable_type=EXAMINATION'),
        ),
      ).toBe(true),
    );
    // Nothing is shown until the index has validated the selection.
    expect(screen.queryByRole('region', { name: EXAM_TITLE })).not.toBeInTheDocument();
    expect(downloadButton()).toBeDisabled();

    release();
    expect(await screen.findByRole('region', { name: EXAM_TITLE })).toBeInTheDocument();
    await waitFor(() => expect(downloadButton()).toBeEnabled());
  });

  it('still waits for the published list when the link is incomplete', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(apiUrl('/public/timetables'), async ({ request }) => {
        if (!new URL(request.url).searchParams.has('department_id')) await gate;
        return undefined;
      }),
    );
    const requests = watchRequests();
    await openPage('/timetables?semester=6');
    await waitFor(() => expect(requests.some((r) => r.path === '/public/timetables')).toBe(true));
    expect(requests.some((r) => r.search.includes('department_id'))).toBe(false);

    release();
    expect(await screen.findByRole('region', { name: CLASS_TITLE })).toBeInTheDocument();
  });

  it('disables the filters while the published list loads', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(apiUrl('/public/timetables'), async ({ request }) => {
        if (!new URL(request.url).searchParams.has('department_id')) await gate;
        return undefined;
      }),
    );
    await openPage();
    expect(screen.getByLabelText('Department')).toBeDisabled();
    expect(screen.getByLabelText('Semester')).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Examination' })).toBeDisabled();
    expect(downloadButton()).toBeDisabled();
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0);

    release();
    expect(await screen.findByRole('region', { name: CLASS_TITLE })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Department')).toBeEnabled());
  });

  it('never shows entries of another timetable sent with a published one', async () => {
    server.use(
      http.get(apiUrl('/public/timetables'), ({ request }) => {
        if (!new URL(request.url).searchParams.has('department_id')) return undefined;
        const db = getDb();
        const published = db.timetables.find((t) => t.timetable_id === 1);
        const foreign = db.entries
          .filter((e) => e.timetable_id !== 1)
          .map((e) => ({ ...e, course_code: 'XX-999', course_title: 'Leaked draft course' }));
        return HttpResponse.json({
          timetable: published,
          entries: [...db.entries.filter((e) => e.timetable_id === 1), ...foreign],
          department_name: '',
        });
      }),
    );
    await openPage();
    // The empty department name falls back to the name from the index.
    const card = await screen.findByRole('region', { name: CLASS_TITLE });
    expect(
      await within(card).findByText('Version 3 · Published Mon 10:42 · Read-only'),
    ).toBeInTheDocument();
    expect(screen.queryByText('XX-999')).not.toBeInTheDocument();
    expect(screen.queryByText('Leaked draft course')).not.toBeInTheDocument();
  });

  it('still works for a signed-in staff member', async () => {
    setMockSession(3);
    await openPage();
    expect(await screen.findByRole('region', { name: CLASS_TITLE })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/timetables');
  });
});

import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiUrl } from '@/mocks/handlers';
import { setMockSession } from '@/mocks/mockServer';
import { server } from '@/mocks/server';
import { renderApp } from '@/test/utils';

const DH = 1;

/** The stat card link whose label is `label`. */
const statLink = (label: string) => screen.getByRole('link', { name: new RegExp(`^${label}`) });

async function renderDashboard() {
  setMockSession(DH);
  const view = renderApp('/hod/dashboard');
  await screen.findByRole('heading', { level: 1, name: 'Dashboard' });
  return view;
}

describe('DashboardPage', () => {
  beforeEach(() => {
    // Only the clock is faked, so relative times ("Today · 09:30") are predictable.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-21T12:00:00'));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows the header built from the published timetable', async () => {
    await renderDashboard();
    expect(
      await screen.findByText('Software Engineering · Semester 6 · Fall 2026'),
    ).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Generate timetable' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/hod/generate'));
  });

  it('shows the four stat cards with values from the API and links to the right pages', async () => {
    await renderDashboard();

    await waitFor(() => expect(statLink('Pending approval')).toHaveTextContent('1'));
    expect(statLink('Pending approval')).toHaveTextContent('Class timetable v4 draft');
    expect(statLink('Pending approval')).toHaveAttribute('href', '/hod/review?id=2');

    expect(statLink('Published')).toHaveTextContent('2');
    expect(statLink('Published')).toHaveTextContent('Class and examination');
    expect(statLink('Published')).toHaveAttribute('href', '/timetables');

    await waitFor(() =>
      expect(statLink('Unresolved conflicts')).toHaveTextContent('In the examination draft'),
    );
    expect(within(statLink('Unresolved conflicts')).getByText('2')).toBeInTheDocument();
    expect(statLink('Unresolved conflicts')).toHaveAttribute('href', '/hod/review?id=5');

    await waitFor(() => expect(statLink('Teacher requests')).toHaveTextContent('3'));
    expect(statLink('Teacher requests')).toHaveTextContent('Correction requests to review');
    expect(statLink('Teacher requests')).toHaveAttribute(
      'href',
      '/hod/review?id=2#correction-requests',
    );
  });

  it('shows the published class timetable grid', async () => {
    await renderDashboard();
    const card = await screen.findByRole('region', { name: 'Class timetable · Semester 6' });
    expect(
      within(card).getByText('Version 3 · Published to teachers and students'),
    ).toBeInTheDocument();
    expect(within(card).getByText('Published')).toBeInTheDocument();
    expect((await within(card).findAllByText('SE-361')).length).toBeGreaterThan(0);
    expect(within(card).getAllByText('Software Construction').length).toBeGreaterThan(0);
    expect(within(card).getAllByText('CS-363').length).toBeGreaterThan(0);
  });

  it('lists what needs attention with links to the review page', async () => {
    await renderDashboard();
    const card = screen.getByRole('region', { name: 'Needs your attention' });

    const pending = await within(card).findByRole('link', {
      name: /Class timetable v4 is waiting for approval/,
    });
    expect(pending).toHaveTextContent('Generated today · 0 hard conflicts');
    expect(pending).toHaveAttribute('href', '/hod/review?id=2');

    const conflicts = within(card).getByRole('link', {
      name: /Examination draft has 2 unresolved conflicts/,
    });
    expect(conflicts).toHaveTextContent('Student overlap between CS-363 and SE-365');
    expect(conflicts).toHaveAttribute('href', '/hod/review?id=5#conflict-report');

    const requests = within(card).getByRole('link', { name: /3 teacher correction requests/ });
    expect(requests).toHaveTextContent('Newest from Dr. Rabia Abro');
    expect(requests).toHaveAttribute('href', '/hod/review?id=2#correction-requests');
  });

  it('shows the recent activity as sentences with a link to the full change history', async () => {
    await renderDashboard();
    const card = screen.getByRole('region', { name: 'Recent activity' });
    const rows = await within(card).findAllByRole('listitem');
    expect(rows).toHaveLength(4);

    expect(rows[0]).toHaveTextContent(
      'Dr. Farhan Shaikh generated Class timetable v4 for Semester 6.',
    );
    expect(rows[0]).toHaveTextContent('Today · 09:30');
    expect(rows[1]).toHaveTextContent(
      'Dr. Farhan Shaikh moved SE-362 · Tue 12:00 from Room 112 to Room 204 (single entry edit).',
    );
    expect(rows[1]).toHaveTextContent('Yesterday · 16:05');
    expect(rows[2]).toHaveTextContent(
      'changed the time of HU-366 · Mon 13:30 from 12:00 – 13:30 to 13:30 – 15:00 (single entry edit).',
    );
    expect(rows[3]).toHaveTextContent(
      'rejected Examination timetable v1: "Two papers overlap for batch 2023".',
    );
    expect(rows[3]).toHaveTextContent('Yesterday · 11:20');
    // The name is bold and plain text.
    const [firstRow] = rows;
    if (!firstRow) throw new Error('no activity rows');
    expect(within(firstRow).getByText('Dr. Farhan Shaikh').tagName).toBe('B');

    expect(within(card).getByRole('link', { name: 'View full change history' })).toHaveAttribute(
      'href',
      '/hod/review?history=all#change-history',
    );
  });

  it('offers quick actions', async () => {
    await renderDashboard();
    const card = screen.getByRole('region', { name: 'Quick actions' });
    expect(within(card).getByRole('link', { name: 'Generate class timetable' })).toHaveAttribute(
      'href',
      '/hod/generate?type=CLASS',
    );
    expect(
      within(card).getByRole('link', { name: 'Generate examination timetable' }),
    ).toHaveAttribute('href', '/hod/generate?type=EXAMINATION');
    expect(
      await within(card).findByRole('link', { name: 'Review pending timetable' }),
    ).toHaveAttribute('href', '/hod/review?id=2');
  });

  it('downloads the latest published timetable from the modal and shows a toast', async () => {
    const createObjectURL = vi.fn(() => 'blob:chronos-test');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const user = userEvent.setup();
    await renderDashboard();

    const open = screen.getByRole('button', { name: 'Download latest as Excel or PDF' });
    await waitFor(() => expect(open).toBeEnabled());
    await user.click(open);

    const dialog = await screen.findByRole('dialog', { name: 'Download timetable' });
    expect(dialog).toHaveTextContent('Class timetable v3 · Semester 6');
    await user.click(within(dialog).getByRole('button', { name: 'Excel' }));

    expect(await screen.findByText('Download started')).toBeInTheDocument();
    expect(screen.getByText('Class timetable v3 (Excel)')).toBeInTheDocument();
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('downloads another selected timetable version (FR-59)', async () => {
    Object.assign(URL, {
      createObjectURL: vi.fn(() => 'blob:chronos-test'),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const exported: string[] = [];
    server.use(
      http.get(apiUrl('/timetables/:id/export'), ({ params }) => {
        exported.push(String(params.id));
      }),
    );
    const user = userEvent.setup();
    await renderDashboard();

    const open = screen.getByRole('button', { name: 'Download latest as Excel or PDF' });
    await waitFor(() => expect(open).toBeEnabled());
    await user.click(open);
    const dialog = await screen.findByRole('dialog', { name: 'Download timetable' });
    const version = within(dialog).getByLabelText('Timetable version');
    expect(version).toHaveValue('1');
    await user.selectOptions(version, 'Examination timetable v2 · Semester 6 · Published');
    expect(dialog).toHaveTextContent('Examination timetable v2 · Semester 6');
    await user.click(within(dialog).getByRole('button', { name: 'PDF' }));

    expect(await screen.findByText('Examination timetable v2 (PDF)')).toBeInTheDocument();
    expect(exported).toEqual(['4']);
  });

  it('shows an error toast when the download fails', async () => {
    server.use(
      http.get(apiUrl('/timetables/:id/export'), () =>
        HttpResponse.json({ detail: 'boom' }, { status: 500 }),
      ),
    );
    const user = userEvent.setup();
    await renderDashboard();

    const open = screen.getByRole('button', { name: 'Download latest as Excel or PDF' });
    await waitFor(() => expect(open).toBeEnabled());
    await user.click(open);
    const dialog = await screen.findByRole('dialog', { name: 'Download timetable' });
    await user.click(within(dialog).getByRole('button', { name: 'PDF' }));

    expect(await screen.findByText('The download could not be started.')).toBeInTheDocument();
    expect(screen.queryByText(/boom/)).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Download timetable' })).toBeInTheDocument();
  });

  it('shows error states when the timetables cannot be loaded, without breaking the page', async () => {
    server.use(
      http.get(apiUrl('/timetables'), () => HttpResponse.json({ detail: 'boom' }, { status: 500 })),
    );
    await renderDashboard();

    expect(
      await screen.findByText('The timetable summary could not be loaded.'),
    ).toBeInTheDocument();
    expect(screen.getByText('The published timetable could not be loaded.')).toBeInTheDocument();
    const attention = screen.getByRole('region', { name: 'Needs your attention' });
    expect(within(attention).getByText('Timetables could not be loaded.')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Try again' }).length).toBeGreaterThanOrEqual(3);
    expect(screen.queryByText(/boom/)).not.toBeInTheDocument();
    // One failure is announced once, not by every card that depends on it.
    const alerts = screen.getAllByRole('alert').filter((a) => a.textContent?.trim());
    expect(alerts).toHaveLength(1);

    // The stat grid stays: the timetable-based cards show '–', Teacher requests stays live.
    for (const label of ['Pending approval', 'Published', 'Unresolved conflicts']) {
      expect(statLink(label)).toHaveTextContent('–');
      expect(statLink(label)).toHaveTextContent('Could not load');
    }
    await waitFor(() => expect(statLink('Teacher requests')).toHaveTextContent('3'));
    // Requests that loaded are still listed.
    expect(
      await within(attention).findByRole('link', { name: /3 teacher correction requests/ }),
    ).toBeInTheDocument();

    // Cards that do not depend on the timetable list still work.
    const activity = screen.getByRole('region', { name: 'Recent activity' });
    expect(await within(activity).findAllByRole('listitem')).toHaveLength(4);
    expect(screen.getByRole('link', { name: 'Generate class timetable' })).toBeInTheDocument();
  });

  it('shows empty states when nothing is published or waiting', async () => {
    server.use(
      http.get(apiUrl('/timetables'), () => HttpResponse.json([])),
      http.get(apiUrl('/correction-requests'), () => HttpResponse.json([])),
    );
    await renderDashboard();

    expect(await screen.findByText('No class timetable is published yet.')).toBeInTheDocument();
    const attention = screen.getByRole('region', { name: 'Needs your attention' });
    expect(await within(attention).findByText('You are all caught up.')).toBeInTheDocument();

    expect(statLink('Pending approval')).toHaveTextContent('Nothing waiting');
    expect(statLink('Published')).toHaveTextContent('Nothing published yet');
    expect(statLink('Unresolved conflicts')).toHaveTextContent('None');
    await waitFor(() => expect(statLink('Teacher requests')).toHaveTextContent('0'));

    const quick = screen.getByRole('region', { name: 'Quick actions' });
    expect(within(quick).queryByRole('link', { name: /Review pending timetable/ })).toBeNull();
    expect(within(quick).getByText('Review pending timetable')).toBeInTheDocument();
    expect(
      within(quick).getByRole('button', { name: 'Download latest as Excel or PDF' }),
    ).toBeDisabled();
  });

  it('shows an error instead of hiding items when the conflict check fails', async () => {
    let fail = true;
    server.use(
      http.post(apiUrl('/timetables/:id/validate'), () =>
        fail ? HttpResponse.json({ detail: 'boom' }, { status: 500 }) : undefined,
      ),
    );
    const user = userEvent.setup();
    await renderDashboard();

    const attention = screen.getByRole('region', { name: 'Needs your attention' });
    expect(
      await within(attention).findByText(
        'The conflict check failed, so drafts with conflicts may be missing.',
      ),
    ).toBeInTheDocument();
    expect(statLink('Unresolved conflicts')).toHaveTextContent('Could not check conflicts');
    expect(screen.queryByText(/boom/)).not.toBeInTheDocument();
    // Items from the queries that loaded are still shown.
    expect(
      within(attention).getByRole('link', { name: /Class timetable v4 is waiting for approval/ }),
    ).toBeInTheDocument();
    expect(
      within(attention).getByRole('link', { name: /3 teacher correction requests/ }),
    ).toBeInTheDocument();

    fail = false;
    await user.click(within(attention).getByRole('button', { name: 'Try again' }));
    expect(
      await within(attention).findByRole('link', {
        name: /Examination draft has 2 unresolved conflicts/,
      }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(statLink('Unresolved conflicts')).toHaveTextContent('In the examination draft'),
    );
  });

  it('retries the timetable list from the error state', async () => {
    let fail = true;
    server.use(
      http.get(apiUrl('/timetables'), () =>
        fail ? HttpResponse.json({ detail: 'boom' }, { status: 500 }) : undefined,
      ),
    );
    const user = userEvent.setup();
    await renderDashboard();
    await screen.findByText('The timetable summary could not be loaded.');

    fail = false;
    const summaryError = screen
      .getByText('The timetable summary could not be loaded.')
      .closest('[role="alert"]') as HTMLElement;
    await user.click(within(summaryError).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(statLink('Published')).toHaveTextContent('2'));
  });
});

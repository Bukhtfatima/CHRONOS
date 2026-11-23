import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, delay, http } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiUrl, getDb, setMockSession } from '@/mocks/mockServer';
import { server } from '@/mocks/server';
import type { ChangeHistory } from '@/types';
import { renderApp } from '@/test/utils';

const DH = 1;
const PUBLISH = 'Publish to teachers and students';
const REASON_ERROR = 'Enter a reason of at least 10 characters.';

async function openReview(query = '') {
  setMockSession(DH);
  const user = userEvent.setup();
  renderApp(`/hod/review${query}`);
  await screen.findByRole('table', { name: /draft for review/ });
  return user;
}

const region = (name: string) => screen.getByRole('region', { name });
const decisionCard = () => region('Decision');
const editCard = () => region('Edit entry');
const titlePill = (text: string) =>
  within(screen.getByRole('heading', { level: 1 })).getByText(text);

/** Records calls to an endpoint and lets the request continue to the mock API. */
function spyOn(method: 'post' | 'patch' | 'get', path: string) {
  const calls: unknown[] = [];
  server.use(
    http[method](apiUrl(path), async ({ request }) => {
      calls.push(method === 'get' ? null : await request.clone().json());
    }),
  );
  return calls;
}

describe('ReviewApprovalPage', () => {
  it('shows the pending timetable with header, steps and conflict report', async () => {
    await openReview('?id=2');
    expect(screen.getByRole('heading', { level: 1, name: 'Review and Approval' })).toBeVisible();
    expect(titlePill('Pending approval')).toBeInTheDocument();
    expect(
      await screen.findByText('Class timetable · Software Engineering · Semester 6 · Version 4'),
    ).toBeInTheDocument();
    const steps = screen.getByRole('list', { name: 'Approval progress' });
    expect(await within(steps).findByText('Draft v4 · 0 hard conflicts')).toBeInTheDocument();
    expect(within(steps).getByText('Waiting for Department Head')).toBeInTheDocument();
    expect(within(steps).getByText('After approval only')).toBeInTheDocument();
    const report = region('Conflict report');
    expect(await within(report).findAllByText('0 found')).toHaveLength(5);
    expect(screen.getByRole('button', { name: 'Download Excel' })).toBeEnabled();
    expect(screen.getByText('Select an entry to edit it.')).toBeInTheDocument();
  });

  it('opens the timetable waiting for a decision when no id is given', async () => {
    await openReview();
    expect(
      await screen.findByText('Class timetable · Software Engineering · Semester 6 · Version 4'),
    ).toBeInTheDocument();
  });

  it('shows "Nothing to review" when there is no draft or pending timetable', async () => {
    server.use(http.get(apiUrl('/timetables'), () => HttpResponse.json([])));
    setMockSession(DH);
    renderApp('/hod/review');
    expect(await screen.findByText('Nothing to review')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Generate timetable' })).toHaveAttribute(
      'href',
      '/hod/generate',
    );
  });

  it('shows an error for an unknown timetable id', async () => {
    setMockSession(DH);
    renderApp('/hod/review?id=999');
    expect(await screen.findByText('Timetable not found.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Review and Approval' })).toBeVisible();
  });

  it('lists the conflicts of the examination draft', async () => {
    await openReview('?id=5');
    const report = region('Conflict report');
    expect(await within(report).findByText('2 found')).toBeInTheDocument();
    expect(
      within(report).getByText('Student overlap between CS-363 and SE-365'),
    ).toBeInTheDocument();
  });
});

describe('Decision – reject reason rule (BR-13)', () => {
  it('needs a reason of at least 10 characters before the dialog opens', async () => {
    const rejectCalls = spyOn('post', '/timetables/:id/reject');
    const user = await openReview('?id=2');
    const decision = decisionCard();
    const reason = within(decision).getByLabelText(/Rejection reason/);

    await user.click(within(decision).getByRole('button', { name: 'Reject' }));
    expect(await within(decision).findByText(REASON_ERROR)).toBeInTheDocument();
    expect(reason).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.type(reason, 'too short');
    await user.click(within(decision).getByRole('button', { name: 'Reject' }));
    expect(within(decision).getByText(REASON_ERROR)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(rejectCalls).toHaveLength(0);

    await user.clear(reason);
    await user.type(reason, 'Two papers overlap for batch 2023');
    await user.click(within(decision).getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reject this timetable?' });
    expect(within(dialog).getByText('“Two papers overlap for batch 2023”')).toBeInTheDocument();
    expect(rejectCalls).toHaveLength(0);

    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    expect(await screen.findByText('Timetable rejected')).toBeInTheDocument();
    await waitFor(() => expect(titlePill('Rejected')).toBeInTheDocument());
    expect(rejectCalls).toEqual([{ reason: 'Two papers overlap for batch 2023' }]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: PUBLISH })).not.toBeInTheDocument();
  });

  it('a reason of only spaces does not count', async () => {
    const user = await openReview('?id=2');
    const decision = decisionCard();
    await user.type(within(decision).getByLabelText(/Rejection reason/), '            ');
    await user.click(within(decision).getByRole('button', { name: 'Reject' }));
    expect(await within(decision).findByText(REASON_ERROR)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('Decision – publish disabled until approved (BR-14)', () => {
  it('is disabled while pending, then approve and publish with confirmation', async () => {
    const user = await openReview('?id=2');
    const decision = decisionCard();
    const publish = within(decision).getByRole('button', { name: PUBLISH });
    expect(publish).toBeDisabled();
    expect(within(decision).getByText('Publishing unlocks after approval.')).toBeInTheDocument();

    const approve = within(decision).getByRole('button', { name: 'Approve' });
    await waitFor(() => expect(approve).toBeEnabled());
    await user.click(approve);
    const approveDialog = await screen.findByRole('dialog', { name: 'Approve this timetable?' });
    await user.click(within(approveDialog).getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('Timetable approved')).toBeInTheDocument();

    await waitFor(() =>
      expect(within(decisionCard()).getByRole('button', { name: PUBLISH })).toBeEnabled(),
    );
    expect(titlePill('Approved')).toBeInTheDocument();
    expect(screen.queryByText('Publishing unlocks after approval.')).not.toBeInTheDocument();

    await user.click(within(decisionCard()).getByRole('button', { name: PUBLISH }));
    const publishDialog = await screen.findByRole('dialog', {
      name: 'Publish to teachers and students?',
    });
    expect(publishDialog).toHaveTextContent(/replaces the currently published version/);
    await user.click(within(publishDialog).getByRole('button', { name: 'Publish' }));

    expect(await within(decisionCard()).findByText(/^Published today/)).toBeInTheDocument();
    await waitFor(() => expect(titlePill('Published')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: PUBLISH })).not.toBeInTheDocument();
    expect(screen.getAllByText('Published to teachers and students').length).toBeGreaterThan(0);
  });

  it('is disabled for a draft, and Approve is disabled while it has conflicts', async () => {
    const approveCalls = spyOn('post', '/timetables/:id/approve');
    const user = await openReview('?id=5');
    const decision = decisionCard();
    expect(within(decision).getByRole('button', { name: PUBLISH })).toBeDisabled();
    expect(within(decision).getByText('Publishing unlocks after approval.')).toBeInTheDocument();
    expect(within(decision).getByRole('button', { name: 'Approve' })).toBeDisabled();
    expect(within(decision).getByText('Send the draft to review first.')).toBeInTheDocument();

    await user.click(within(decision).getByRole('button', { name: 'Send to review' }));
    expect(await screen.findByText('Sent to review')).toBeInTheDocument();
    expect(
      await within(decision).findByText('Resolve all conflicts before approving.'),
    ).toBeInTheDocument();
    expect(within(decision).getByRole('button', { name: 'Approve' })).toBeDisabled();
    expect(within(decision).getByRole('button', { name: PUBLISH })).toBeDisabled();
    expect(approveCalls).toHaveLength(0);
  });
});

describe('Decision – conflict report unavailable', () => {
  it('keeps Approve locked and explains why when the report fails', async () => {
    server.use(
      http.post(apiUrl('/timetables/:id/validate'), () =>
        HttpResponse.json({ detail: 'boom' }, { status: 500 }),
      ),
    );
    await openReview('?id=2');
    const decision = decisionCard();
    expect(
      await within(decision).findByText(
        'The conflict report could not be loaded. Approve unlocks once it loads.',
      ),
    ).toBeInTheDocument();
    expect(within(decision).getByRole('button', { name: 'Approve' })).toBeDisabled();
    expect(
      await within(region('Conflict report')).findByText(
        'The conflict report could not be loaded.',
      ),
    ).toBeInTheDocument();
  });
});

describe('Decision – confirm dialogs can be cancelled', () => {
  it('cancelling Approve and Reject sends nothing', async () => {
    const approveCalls = spyOn('post', '/timetables/:id/approve');
    const rejectCalls = spyOn('post', '/timetables/:id/reject');
    const user = await openReview('?id=2');
    const decision = decisionCard();

    const approve = within(decision).getByRole('button', { name: 'Approve' });
    await waitFor(() => expect(approve).toBeEnabled());
    await user.click(approve);
    const approveDialog = await screen.findByRole('dialog', { name: 'Approve this timetable?' });
    await user.click(within(approveDialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.type(within(decision).getByLabelText(/Rejection reason/), 'Room clash on Monday');
    await user.click(within(decision).getByRole('button', { name: 'Reject' }));
    expect(await screen.findByRole('dialog', { name: 'Reject this timetable?' })).toBeVisible();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    expect(approveCalls).toHaveLength(0);
    expect(rejectCalls).toHaveLength(0);
    expect(titlePill('Pending approval')).toBeInTheDocument();
  });
});

describe('Edit entry (BR-10, BR-11)', () => {
  it('fills the form, blocks conflicting changes and saves only the changed field', async () => {
    const patches = spyOn('patch', '/timetable-entries/:id');
    const user = await openReview('?id=2');
    expect(
      within(editCard()).getByText('Select an entry in the draft timetable to edit it.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Monday 08:30 – 10:00: SE-361/ }));
    const edit = editCard();
    expect(within(edit).getByText('SE-361 Software Construction')).toBeInTheDocument();
    expect(
      screen.getByText('The highlighted entry is open for editing on the right.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(within(edit).getByLabelText('Day')).toHaveValue('MONDAY'));
    expect(within(edit).getByLabelText('Time')).toHaveValue('08:30-10:00');
    expect(within(edit).getByLabelText('Room')).toHaveValue('L-002');
    expect(within(edit).getByLabelText('Teacher')).toHaveValue('T-001');
    const save = within(edit).getByRole('button', { name: 'Save changes' });
    expect(save).toBeDisabled();

    await user.selectOptions(within(edit).getByLabelText('Time'), '10:00 – 11:30');
    expect(
      await within(edit).findByText('Students already have CS-364 at this time.'),
    ).toBeInTheDocument();
    expect(save).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /^Tuesday 12:00 – 13:30: SE-362/ }));
    const edit2 = editCard();
    await waitFor(() => expect(within(edit2).getByLabelText('Time')).toHaveValue('12:00-13:30'));
    expect(within(edit2).getByText('SE-362 Project Management')).toBeInTheDocument();
    expect(within(edit2).getByLabelText('Room')).toHaveValue('R-204');
    await user.selectOptions(within(edit2).getByLabelText('Room'), 'Room 301 (60 seats)');
    expect(within(edit2).getByText(/^No conflicts\. Saving updates only this entry/)).toBeVisible();
    const save2 = within(edit2).getByRole('button', { name: 'Save changes' });
    expect(save2).toBeEnabled();

    await user.click(save2);
    expect(await screen.findByText('Entry updated')).toBeInTheDocument();
    expect(patches).toEqual([{ room_id: 'R-301' }]);
    const moved = await screen.findByRole('button', {
      name: 'Tuesday 12:00 – 13:30: SE-362 Project Management, Room 301',
    });
    expect(moved).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByRole('button', {
        name: 'Monday 12:00 – 13:30: SE-365 Web Engineering, Room 204',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: 'Thursday 08:30 – 10:00: SE-362 Project Management, Room 204',
      }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(within(editCard()).getByRole('button', { name: 'Save changes' })).toBeDisabled(),
    );
  });

  it('shows the server message when the server rejects the change', async () => {
    server.use(
      http.patch(apiUrl('/timetable-entries/:id'), () =>
        HttpResponse.json({ detail: 'Teacher is not available' }, { status: 409 }),
      ),
    );
    const user = await openReview('?id=2');
    await user.click(screen.getByRole('button', { name: /^Tuesday 12:00 – 13:30: SE-362/ }));
    const edit = editCard();
    await waitFor(() => expect(within(edit).getByLabelText('Room')).toHaveValue('R-204'));
    await user.selectOptions(within(edit).getByLabelText('Room'), 'Room 301 (60 seats)');
    await user.click(within(edit).getByRole('button', { name: 'Save changes' }));
    expect(
      await screen.findByText(
        'This change conflicts with another entry. The original entry was kept.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: 'Tuesday 12:00 – 13:30: SE-362 Project Management, Room 204',
      }),
    ).toBeInTheDocument();
  });

  it('is read-only for a published timetable', async () => {
    const user = await openReview('?id=1');
    await user.click(screen.getByRole('button', { name: /^Monday 08:30 – 10:00: SE-361/ }));
    const edit = editCard();
    expect(
      await within(edit).findByText('Published and approved timetables cannot be edited.'),
    ).toBeInTheDocument();
    expect(within(edit).getByLabelText('Day')).toBeDisabled();
    expect(within(edit).getByRole('button', { name: 'Save changes' })).toBeDisabled();
  });
});

describe('Teacher correction requests', () => {
  it('needs a remark, then accepts and opens the entry for editing', async () => {
    const decisions = spyOn('post', '/correction-requests/:id/decision');
    const user = await openReview('?id=2');
    const card = region('Teacher correction requests');
    expect(await within(card).findByText('Dr. Rabia Abro')).toBeInTheDocument();
    expect(within(card).getByText('Mr. Zeeshan Leghari')).toBeInTheDocument();
    expect(within(card).getByText('Ms. Hina Soomro')).toBeInTheDocument();

    const accept = within(card).getByRole('button', { name: 'Accept request from Dr. Rabia Abro' });
    await user.click(accept);
    expect(await within(card).findByText('Add a remark before deciding.')).toBeInTheDocument();
    expect(decisions).toHaveLength(0);

    await user.type(
      within(card).getByLabelText('Response remark for Dr. Rabia Abro'),
      'Moved to Thursday 10:00',
    );
    await user.click(accept);
    expect(await screen.findByText('Request accepted')).toBeInTheDocument();
    expect(decisions).toEqual([{ status: 'ACCEPTED', response: 'Moved to Thursday 10:00' }]);
    await waitFor(() => expect(within(card).queryByText('Dr. Rabia Abro')).not.toBeInTheDocument());
    expect(within(card).getByText('Mr. Zeeshan Leghari')).toBeInTheDocument();

    // Scenario 6: the accepted request's entry (207, SE-361 Tuesday 10:00) is opened.
    expect(within(editCard()).getByText('SE-361 Software Construction')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Tuesday 10:00 – 11:30: SE-361/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('rejects a request with a remark', async () => {
    const user = await openReview('?id=2');
    const card = region('Teacher correction requests');
    await within(card).findByText('Ms. Hina Soomro');
    await user.type(
      within(card).getByLabelText('Response remark for Ms. Hina Soomro'),
      'No free slot this week',
    );
    await user.click(
      within(card).getByRole('button', { name: 'Reject request from Ms. Hina Soomro' }),
    );
    expect(await screen.findByText('Request rejected')).toBeInTheDocument();
    await waitFor(() =>
      expect(within(card).queryByText('Ms. Hina Soomro')).not.toBeInTheDocument(),
    );
  });
});

describe('Change history', () => {
  it('renders the seeded rows', async () => {
    await openReview('?id=2');
    const card = region('Change history');
    expect(await within(card).findByText('Room 112 → Room 204')).toBeInTheDocument();
    expect(within(card).getByText('12:00 – 13:30 → 13:30 – 15:00')).toBeInTheDocument();
    expect(within(card).getByText('None → Draft generated')).toBeInTheDocument();
    expect(within(card).getByText('SE-362 · Tue 12:00')).toBeInTheDocument();
    expect(within(card).getAllByText('Department Head').length).toBeGreaterThan(0);
    expect(within(card).getByText('Showing 1–6 of 6 changes')).toBeInTheDocument();
  });

  it('paginates on the server', async () => {
    const pages: string[] = [];
    server.use(
      http.get(apiUrl('/change-history'), ({ request }) => {
        const url = new URL(request.url);
        const page = Number(url.searchParams.get('page'));
        pages.push(`${page}:${url.searchParams.get('timetable_id')}`);
        const items: ChangeHistory[] = Array.from({ length: page < 3 ? 10 : 5 }, (_, i) => {
          const n = (page - 1) * 10 + i + 1;
          return {
            change_id: n,
            entry_id: null,
            changed_by: 1,
            changed_by_name: 'Dr. Farhan Shaikh',
            changed_by_role: 'DEPARTMENT_HEAD',
            old_values: { room: `Room ${n}` },
            new_values: { room: `Room ${n + 1}` },
            description: `Change ${n}`,
            changed_at: '2026-11-20T10:00:00',
          };
        });
        return HttpResponse.json({ items, total: 25, page, page_size: 10 });
      }),
    );
    const user = await openReview('?id=2');
    const card = region('Change history');
    expect(await within(card).findByText('Showing 1–10 of 25 changes')).toBeInTheDocument();
    expect(within(card).getByText('Change 1')).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'Next' }));
    expect(await within(card).findByText('Change 11')).toBeInTheDocument();
    expect(within(card).getByText('Showing 11–20 of 25 changes')).toBeInTheDocument();
    expect(within(card).queryByText('Change 1')).not.toBeInTheDocument();
    // The test QueryClient has staleTime 0, so page 1 may be fetched again when the card
    // mounts after the parallel prefetch (the app uses 30 s and reads it from the cache).
    expect([...new Set(pages)]).toEqual(['1:2', '2:2']);
  });

  it('shows an error with a retry button', async () => {
    server.use(
      http.get(apiUrl('/change-history'), () =>
        HttpResponse.json({ detail: 'boom' }, { status: 500 }),
      ),
    );
    await openReview('?id=2');
    const card = region('Change history');
    expect(await within(card).findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(within(card).queryByText('boom')).not.toBeInTheDocument();
  });
});

describe('Review page – focus and loading', () => {
  it('moves focus to Publish after approving, and cancelling Publish sends nothing', async () => {
    const publishCalls = spyOn('post', '/timetables/:id/publish');
    const user = await openReview('?id=2');
    const approve = within(decisionCard()).getByRole('button', { name: 'Approve' });
    await waitFor(() => expect(approve).toBeEnabled());
    await user.click(approve);
    const dialog = await screen.findByRole('dialog', { name: 'Approve this timetable?' });
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));
    const publish = await within(decisionCard()).findByRole('button', { name: PUBLISH });
    await waitFor(() => expect(publish).toBeEnabled());
    await waitFor(() => expect(publish).toHaveFocus());

    await user.click(publish);
    const publishDialog = await screen.findByRole('dialog', {
      name: 'Publish to teachers and students?',
    });
    await user.click(within(publishDialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(publishCalls).toHaveLength(0);
    expect(titlePill('Approved')).toBeInTheDocument();
    expect(publish).toHaveFocus();
  });

  it('keeps focus in the requests card after a decision', async () => {
    const user = await openReview('?id=2');
    const card = region('Teacher correction requests');
    await within(card).findByText('Dr. Rabia Abro');
    await user.type(within(card).getByLabelText('Response remark for Dr. Rabia Abro'), 'Done');
    await user.click(
      within(card).getByRole('button', { name: 'Reject request from Dr. Rabia Abro' }),
    );
    expect(await screen.findByText('Request rejected')).toBeInTheDocument();
    await waitFor(() =>
      expect(within(card).getByLabelText('Response remark for Mr. Zeeshan Leghari')).toHaveFocus(),
    );
  });

  it('describes why Approve is locked', async () => {
    await openReview('?id=5');
    expect(
      within(decisionCard()).getByRole('button', { name: 'Approve' }),
    ).toHaveAccessibleDescription('Send the draft to review first.');
  });

  it('does not offer editing for a published timetable in the draft card hint', async () => {
    await openReview('?id=1');
    expect(screen.getByText('Select an entry to see its details.')).toBeInTheDocument();
  });

  it('loads the other cards in parallel with the timetable (no waterfall)', async () => {
    const order: string[] = [];
    server.use(
      http.get(apiUrl('/correction-requests'), () => {
        order.push('requests');
      }),
      http.get(apiUrl('/change-history'), () => {
        order.push('history');
      }),
      http.get(apiUrl('/timetables/:id'), async () => {
        await delay(80);
        order.push('detail');
      }),
    );
    await openReview('?id=2');
    const detailAt = order.indexOf('detail');
    expect(order.indexOf('requests')).toBeGreaterThanOrEqual(0);
    expect(order.indexOf('requests')).toBeLessThan(detailAt);
    expect(order.indexOf('history')).toBeLessThan(detailAt);
  });
});

describe('Entries list and examination dates (FR-28, FR-41, FR-42)', () => {
  const scheduleRow = (text: string) => {
    const table = within(region('Examination schedule')).getByRole('table', {
      name: 'Examination papers by date',
    });
    const row = within(table).getByText(text).closest('tr');
    if (!row) throw new Error(`no row for ${text}`);
    return row;
  };

  it('lists every paper by date and opens one that the weekly grid cannot show', async () => {
    const user = await openReview('?id=5');
    // CS-363 and SE-365 share Tue 08:30, so the grid shows only one of them.
    const row = scheduleRow('SE-365 Web Engineering');
    expect(row).toHaveTextContent('Tue 05 Jan 2027');
    await user.click(row);
    expect(within(editCard()).getByText('SE-365 Web Engineering · 05 Jan 2027')).toBeVisible();
    expect(scheduleRow('SE-365 Web Engineering')).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(editCard()).toHaveFocus());
  });

  it('opens the entry of a conflict from the conflict report', async () => {
    const user = await openReview('?id=5');
    const report = region('Conflict report');
    await user.click(
      await within(report).findByRole('button', {
        name: /^Student overlap between CS-363 and SE-365\. Open the entry/,
      }),
    );
    expect(within(editCard()).getByText(/^CS-363 .* · 05 Jan 2027$/)).toBeVisible();
    await waitFor(() => expect(editCard()).toHaveFocus());
  });

  it('moves an exam paper to a date in another week of the exam period', async () => {
    // The mock availability data has no exam slots, so the PATCH applies the date directly.
    const patches: unknown[] = [];
    server.use(
      http.patch(apiUrl('/timetable-entries/:id'), async ({ request, params }) => {
        const body = (await request.json()) as { date: string };
        patches.push(body);
        const entry = getDb().entries.find((e) => e.entry_id === Number(params.id));
        if (!entry) return HttpResponse.json({ detail: 'Not found' }, { status: 404 });
        Object.assign(entry, { date: body.date, day: 'MONDAY' });
        return HttpResponse.json(entry);
      }),
    );
    const user = await openReview('?id=5');
    await user.click(scheduleRow('SE-361 Software Construction'));
    const edit = editCard();
    const date = await within(edit).findByLabelText('Date');
    expect(date).toHaveValue('2027-01-04');
    expect(date).toHaveAttribute('min', '2027-01-04');
    expect(date).toHaveAttribute('max', '2027-01-15');
    expect(within(edit).queryByLabelText('Day')).not.toBeInTheDocument();
    // Exam slots keep the 3-hour duration of the paper.
    const time = within(edit).getByLabelText('Time');
    expect(within(time).getByRole('option', { name: '13:30 – 16:30' })).toBeInTheDocument();
    const save = within(edit).getByRole('button', { name: 'Save changes' });

    fireEvent.change(date, { target: { value: '2027-01-20' } });
    expect(
      await within(edit).findByText('Choose a date between 04 Jan 2027 and 15 Jan 2027.'),
    ).toBeInTheDocument();
    expect(save).toBeDisabled();

    fireEvent.change(date, { target: { value: '2027-01-10' } });
    expect(
      await within(edit).findByText('Exams cannot be scheduled on a Sunday.'),
    ).toBeInTheDocument();
    expect(save).toBeDisabled();

    fireEvent.change(date, { target: { value: '2027-01-11' } });
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    expect(await screen.findByText('Entry updated')).toBeInTheDocument();
    expect(patches).toEqual([{ date: '2027-01-11' }]);
    expect(
      await within(editCard()).findByText('SE-361 Software Construction · 11 Jan 2027'),
    ).toBeVisible();
  });
});

describe('Change history scope and timetable versions (FR-59, FR-69)', () => {
  /** Records the timetable_id of every change history request ("all" when absent). */
  function historyScopes() {
    const scopes: string[] = [];
    server.events.on('request:start', ({ request }) => {
      const url = new URL(request.url);
      if (!url.pathname.endsWith('/change-history')) return;
      scopes.push(url.searchParams.get('timetable_id') ?? 'all');
    });
    return scopes;
  }

  afterEach(() => {
    server.events.removeAllListeners();
    vi.restoreAllMocks();
  });

  it('switches the change history to all timetables of the department', async () => {
    const scopes = historyScopes();
    const user = await openReview('?id=2');
    const card = region('Change history');
    expect(within(card).getByRole('radio', { name: 'This timetable' })).toBeChecked();
    await user.click(within(card).getByRole('radio', { name: 'All timetables' }));
    expect(
      await within(card).findByRole('table', { name: 'Change history of all timetables' }),
    ).toBeInTheDocument();
    expect(within(card).getByText('All timetables of the department')).toBeInTheDocument();
    expect(scopes).toContain('2');
    expect(scopes).toContain('all');
  });

  it('opens the department history from "View full change history"', async () => {
    setMockSession(DH);
    renderApp('/hod/review?history=all#change-history');
    const card = await screen.findByRole('region', { name: 'Change history' });
    await waitFor(() =>
      expect(within(card).getByRole('radio', { name: 'All timetables' })).toBeChecked(),
    );
  });

  it('keeps versions and the full history reachable when nothing is waiting', async () => {
    const scopes = historyScopes();
    server.use(
      http.get(apiUrl('/timetables'), () =>
        HttpResponse.json([
          {
            timetable_id: 3,
            department_id: 1,
            semester: 6,
            timetable_type: 'EXAMINATION',
            version: 1,
            status: 'REJECTED',
          },
        ]),
      ),
    );
    setMockSession(DH);
    renderApp('/hod/review');
    expect(await screen.findByText('Nothing to review')).toBeInTheDocument();
    const versions = region('All timetable versions');
    expect(
      await within(versions).findByRole('link', { name: 'Open Examination timetable v1' }),
    ).toHaveAttribute('href', '/hod/review?id=3');
    expect(within(versions).getByText('Rejected')).toBeInTheDocument();
    expect(
      await within(region('Change history')).findByText('None → Draft generated'),
    ).toBeInTheDocument();
    expect(scopes).toContain('all');
    expect(scopes).not.toContain('2');
  });

  it('lists every version with Open links and per-version downloads', async () => {
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const exported: string[] = [];
    server.use(
      http.get(apiUrl('/timetables/:id/export'), ({ params }) => {
        exported.push(String(params.id));
      }),
    );
    const user = await openReview('?id=2');
    const versions = region('All timetable versions');
    expect(await within(versions).findByText('Open now')).toBeInTheDocument();
    expect(within(versions).getByRole('link', { name: 'Open Class timetable v3' })).toHaveAttribute(
      'href',
      '/hod/review?id=1',
    );
    expect(
      within(versions).queryByRole('link', { name: 'Open Class timetable v4' }),
    ).not.toBeInTheDocument();
    await user.click(
      within(versions).getByRole('button', { name: 'Download Examination timetable v2 as PDF' }),
    );
    expect(await screen.findByText('PDF file downloaded')).toBeInTheDocument();
    expect(exported).toEqual(['4']);
  });
});

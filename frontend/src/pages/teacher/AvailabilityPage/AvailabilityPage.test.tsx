import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiUrl, getDb, setMockSession } from '@/mocks/mockServer';
import { server } from '@/mocks/server';
import type { ReplaceAvailabilityRequest } from '@/types';
import { renderApp } from '@/test/utils';

const RABIA = 3; // Dr. Rabia Abro, TEACHER, T-001
const SUBMIT = 'Submit availability';

const region = (name: string) => screen.getByRole('region', { name });
const availabilityCard = () => region('My availability');
const requestsCard = () => region('My requests');
/** A slot button by day and time; its name also carries the visible status (WCAG 2.5.3). */
const cell = (slot: string) =>
  screen.getByRole('button', {
    name: (name) => /^, (Available|Busy)$/.test(name.slice(slot.length)) && name.startsWith(slot),
  });

function at<T>(list: readonly T[], index: number): T {
  const item = list[index];
  if (item === undefined) throw new Error(`No item at index ${index}`);
  return item;
}

async function openPage() {
  setMockSession(RABIA);
  const user = userEvent.setup();
  renderApp('/teacher/availability');
  await screen.findByRole('grid', { name: 'My availability' });
  return user;
}

/** Records PUT /availability bodies and lets the request continue to the mock API. */
function spyOnReplace() {
  const calls: ReplaceAvailabilityRequest[] = [];
  server.use(
    http.put(apiUrl('/availability'), async ({ request }) => {
      calls.push((await request.clone().json()) as ReplaceAvailabilityRequest);
    }),
  );
  return calls;
}

beforeEach(() => {
  // Only the clock is faked, so "Sent Fri 15:10" is predictable (Sunday 22 Nov 2026, 09:00).
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(2026, 10, 22, 9, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('AvailabilityPage – header and layout', () => {
  it('shows the title, subtitle and the three cards', async () => {
    await openPage();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Availability and Requests' }),
    ).toBeVisible();
    expect(
      screen.getByText(
        'Tell the Department Head when you can teach and ask for corrections to your timetable.',
      ),
    ).toBeInTheDocument();
    expect(
      within(availabilityCard()).getByText(
        'Select a slot to switch it between available and busy. The scheduler never places you in a busy slot.',
      ),
    ).toBeInTheDocument();
    expect(
      within(region('Request a correction')).getByText(
        'The Department Head reviews every request.',
      ),
    ).toBeInTheDocument();
    expect(requestsCard()).toBeInTheDocument();
  });
});

describe('AvailabilityPage – availability grid', () => {
  it('renders 20 slots with 18 available and Thursday afternoon busy', async () => {
    await openPage();
    const grid = screen.getByRole('grid', { name: 'My availability' });
    expect(within(grid).getAllByRole('button')).toHaveLength(20);
    expect(within(grid).getAllByRole('button', { pressed: true })).toHaveLength(18);
    expect(
      within(grid)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Time', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
    expect(
      within(grid)
        .getAllByRole('rowheader')
        .map((h) => h.textContent),
    ).toEqual(['08:30 – 10:00', '10:00 – 11:30', '12:00 – 13:30', '13:30 – 15:00']);
    expect(screen.getByText('18 of 20 slots available')).toBeInTheDocument();

    for (const name of ['Thursday 12:00 – 13:30', 'Thursday 13:30 – 15:00']) {
      expect(cell(name)).toHaveAttribute('aria-pressed', 'false');
      expect(cell(name)).toHaveTextContent('Busy');
    }
    expect(cell('Monday 08:30 – 10:00')).toHaveAttribute('aria-pressed', 'true');
    expect(cell('Monday 08:30 – 10:00')).toHaveTextContent('Available');
    // The accessible name contains the visible text, so "click Busy" works for speech input.
    expect(screen.getByRole('button', { name: 'Thursday 12:00 – 13:30, Busy' })).toHaveTextContent(
      'Busy',
    );
    expect(
      screen.getByRole('button', { name: 'Monday 08:30 – 10:00, Available' }),
    ).toHaveTextContent('Available');
    expect(within(availabilityCard()).getByText('Available', { selector: 'span' })).toBeVisible();
    expect(within(availabilityCard()).getByText('Busy', { selector: 'span' })).toBeVisible();
  });

  it('keeps Submit disabled until something changes', async () => {
    const user = await openPage();
    const submit = screen.getByRole('button', { name: SUBMIT });
    expect(submit).toBeDisabled();
    expect(screen.queryByText('You have unsaved changes.')).not.toBeInTheDocument();

    await user.click(cell('Monday 08:30 – 10:00'));
    expect(cell('Monday 08:30 – 10:00')).toHaveAttribute('aria-pressed', 'false');
    expect(cell('Monday 08:30 – 10:00')).toHaveTextContent('Busy');
    expect(screen.getByText('17 of 20 slots available')).toBeInTheDocument();
    expect(screen.getByText('You have unsaved changes.')).toBeInTheDocument();
    expect(submit).toBeEnabled();

    // Switching it back means there is nothing left to submit.
    await user.click(cell('Monday 08:30 – 10:00'));
    expect(screen.getByText('18 of 20 slots available')).toBeInTheDocument();
    expect(screen.queryByText('You have unsaved changes.')).not.toBeInTheDocument();
    expect(submit).toBeDisabled();
  });

  it('submits exactly the available slots and shows a toast', async () => {
    const calls = spyOnReplace();
    const user = await openPage();

    await user.click(cell('Thursday 12:00 – 13:30'));
    await user.click(cell('Friday 08:30 – 10:00'));
    expect(screen.getByText('18 of 20 slots available')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: SUBMIT }));

    expect(await screen.findByText('Availability submitted')).toBeInTheDocument();
    expect(calls).toHaveLength(1);
    const body = calls[0];
    expect(body?.teacher_id).toBe('T-001');
    expect(body?.slots).toHaveLength(18);
    expect(body?.slots).toContainEqual({
      day: 'THURSDAY',
      start_time: '12:00',
      end_time: '13:30',
    });
    expect(body?.slots).not.toContainEqual({
      day: 'FRIDAY',
      start_time: '08:30',
      end_time: '10:00',
    });
    expect(body?.slots).not.toContainEqual({
      day: 'THURSDAY',
      start_time: '13:30',
      end_time: '15:00',
    });

    // The saved state is now the server state: no unsaved changes, Submit disabled again.
    await waitFor(() =>
      expect(screen.queryByText('You have unsaved changes.')).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: SUBMIT })).toBeDisabled();
    expect(cell('Thursday 12:00 – 13:30')).toHaveAttribute('aria-pressed', 'true');
    expect(cell('Friday 08:30 – 10:00')).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows an error toast and keeps the changes when submitting fails', async () => {
    server.use(
      http.put(apiUrl('/availability'), () =>
        HttpResponse.json({ detail: 'boom' }, { status: 500 }),
      ),
    );
    const user = await openPage();
    await user.click(cell('Thursday 12:00 – 13:30'));
    await user.click(screen.getByRole('button', { name: SUBMIT }));

    expect(await screen.findByText('Availability not submitted')).toBeInTheDocument();
    expect(screen.queryByText('boom')).not.toBeInTheDocument();
    expect(screen.getByText('You have unsaved changes.')).toBeInTheDocument();
    expect(screen.getByText('19 of 20 slots available')).toBeInTheDocument();
  });

  it('blocks a submit with no available slot', async () => {
    const calls = spyOnReplace();
    const user = await openPage();
    const grid = screen.getByRole('grid', { name: 'My availability' });
    for (const button of within(grid).getAllByRole('button', { pressed: true })) {
      await user.click(button);
    }
    expect(screen.getByText('0 of 20 slots available')).toBeInTheDocument();
    expect(screen.queryByText('Mark at least one slot as available.')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: SUBMIT }));
    expect(screen.getByText('Mark at least one slot as available.')).toBeInTheDocument();
    expect(calls).toHaveLength(0);

    await user.click(cell('Monday 08:30 – 10:00'));
    expect(screen.queryByText('Mark at least one slot as available.')).not.toBeInTheDocument();
  });

  it('moves between slots with the arrow keys and toggles with Space', async () => {
    const user = await openPage();
    const first = cell('Monday 08:30 – 10:00');
    expect(first).toHaveAttribute('tabindex', '0');
    expect(cell('Tuesday 08:30 – 10:00')).toHaveAttribute('tabindex', '-1');

    first.focus();
    await user.keyboard('{ArrowRight}');
    expect(cell('Tuesday 08:30 – 10:00')).toHaveFocus();
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowRight}{ArrowRight}');
    expect(cell('Thursday 12:00 – 13:30')).toHaveFocus();
    expect(cell('Thursday 12:00 – 13:30')).toHaveAttribute('tabindex', '0');
    expect(first).toHaveAttribute('tabindex', '-1');

    await user.keyboard(' ');
    expect(cell('Thursday 12:00 – 13:30')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('19 of 20 slots available')).toBeInTheDocument();

    await user.keyboard('{End}');
    expect(cell('Friday 12:00 – 13:30')).toHaveFocus();
    await user.keyboard('{Control>}{Home}{/Control}');
    expect(first).toHaveFocus();
  });

  it('keeps the submitted state when the reload after a successful submit fails', async () => {
    const user = await openPage();
    await user.click(cell('Thursday 12:00 – 13:30'));
    // The PUT succeeds, but the refetch of the availability fails.
    server.use(
      http.get(apiUrl('/availability'), () => HttpResponse.json({ detail: 'x' }, { status: 500 })),
    );
    await user.click(screen.getByRole('button', { name: SUBMIT }));

    expect(await screen.findByText('Availability submitted')).toBeInTheDocument();
    expect(screen.queryByText('Your availability could not be loaded.')).not.toBeInTheDocument();
    expect(screen.getByRole('grid', { name: 'My availability' })).toBeInTheDocument();
    expect(cell('Thursday 12:00 – 13:30')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('19 of 20 slots available')).toBeInTheDocument();
    expect(screen.queryByText('You have unsaved changes.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: SUBMIT })).toBeDisabled();
  });

  it('gives focus back to the grid after a successful submit', async () => {
    const user = await openPage();
    await user.click(cell('Thursday 12:00 – 13:30'));
    await user.click(screen.getByRole('button', { name: SUBMIT }));
    expect(await screen.findByText('Availability submitted')).toBeInTheDocument();
    await waitFor(() => expect(cell('Thursday 12:00 – 13:30')).toHaveFocus());
  });

  it('explains a 403 answer without showing the server text', async () => {
    server.use(
      http.put(apiUrl('/availability'), () =>
        HttpResponse.json({ detail: 'Forbidden: teacher mismatch' }, { status: 403 }),
      ),
    );
    const user = await openPage();
    await user.click(cell('Thursday 12:00 – 13:30'));
    await user.click(screen.getByRole('button', { name: SUBMIT }));

    expect(await screen.findByText('You can only change your own availability.')).toBeVisible();
    expect(screen.queryByText(/teacher mismatch/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: SUBMIT })).toBeEnabled();
  });

  it('links the "no available slot" message to Submit and clears it on the next toggle', async () => {
    const user = await openPage();
    const grid = screen.getByRole('grid', { name: 'My availability' });
    for (const button of within(grid).getAllByRole('button', { pressed: true })) {
      await user.click(button);
    }
    await user.click(screen.getByRole('button', { name: SUBMIT }));
    expect(screen.getByRole('button', { name: SUBMIT })).toHaveAccessibleDescription(
      'Mark at least one slot as available.',
    );

    // Turning one slot on and off again does not bring the message back by itself.
    await user.click(cell('Monday 08:30 – 10:00'));
    await user.click(cell('Monday 08:30 – 10:00'));
    expect(screen.getByText('0 of 20 slots available')).toBeInTheDocument();
    expect(screen.queryByText('Mark at least one slot as available.')).not.toBeInTheDocument();
  });

  it('ignores arrow keys pressed with Alt or Shift', async () => {
    const user = await openPage();
    const first = cell('Monday 08:30 – 10:00');
    first.focus();
    await user.keyboard('{Alt>}{ArrowRight}{/Alt}');
    expect(first).toHaveFocus();
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    expect(first).toHaveFocus();
  });

  it("ignores other teachers' rows even if the server returns them", async () => {
    // Every other teacher is available on Thursday afternoon; Dr. Rabia Abro is not.
    server.use(
      http.get(apiUrl('/availability'), () => {
        const items = getDb().availability;
        return HttpResponse.json({ items, total: items.length, page: 1, page_size: 100 });
      }),
    );
    const calls = spyOnReplace();
    const user = await openPage();
    expect(screen.getByText('18 of 20 slots available')).toBeInTheDocument();
    expect(cell('Thursday 12:00 – 13:30')).toHaveAttribute('aria-pressed', 'false');

    await user.click(cell('Friday 08:30 – 10:00'));
    await user.click(screen.getByRole('button', { name: SUBMIT }));
    expect(await screen.findByText('Availability submitted')).toBeInTheDocument();
    expect(calls[0]?.teacher_id).toBe('T-001');
    expect(calls[0]?.slots).toHaveLength(17);
  });

  it('shows an error with retry in the availability card only', async () => {
    server.use(
      http.get(apiUrl('/availability'), () => HttpResponse.json({ detail: 'x' }, { status: 500 })),
    );
    setMockSession(RABIA);
    renderApp('/teacher/availability');
    await screen.findByText('Your availability could not be loaded.');
    expect(
      within(availabilityCard()).getByText('Your availability could not be loaded.'),
    ).toBeInTheDocument();
    expect(within(availabilityCard()).getByRole('button', { name: 'Try again' })).toBeEnabled();
    expect(screen.queryByRole('grid')).not.toBeInTheDocument();
    expect(
      await within(region('Request a correction')).findByRole('button', { name: 'Send request' }),
    ).toBeInTheDocument();
  });
});

describe('AvailabilityPage – my requests', () => {
  it('lists the requests newest first with status, meta and remarks', async () => {
    await openPage();
    const card = requestsCard();
    await waitFor(() => expect(within(card).getAllByRole('listitem')).toHaveLength(3));
    const rows = within(card).getAllByRole('listitem');
    const pending = at(rows, 0);
    const accepted = at(rows, 1);
    const rejected = at(rows, 2);

    expect(pending).toHaveTextContent('Move SE-361 from Tuesday 10:00');
    expect(within(pending).getByText('Pending')).toBeInTheDocument();
    expect(within(pending).getByText('Day or time · Sent Fri 15:10')).toBeInTheDocument();
    expect(pending).toHaveTextContent('the Tuesday 10:00 slot clashes with a faculty meeting.');
    expect(pending).not.toHaveTextContent("Department Head's remark");

    expect(accepted).toHaveTextContent('Change the room for SE-361 on Wednesday');
    expect(within(accepted).getByText('Accepted')).toBeInTheDocument();
    expect(within(accepted).getByText('Room · Sent last Mon 09:40')).toBeInTheDocument();
    expect(within(accepted).getByText('Use Lab 2 for SE-361 on Wednesday.')).toBeInTheDocument();
    expect(accepted).toHaveTextContent("Department Head's remark: Applied in timetable version 3.");

    expect(rejected).toHaveTextContent('Move SE-361 from Friday 13:30');
    expect(within(rejected).getByText('Rejected')).toBeInTheDocument();
    expect(within(rejected).getByText('Day or time · Sent 2 weeks ago')).toBeInTheDocument();
    expect(rejected).toHaveTextContent(
      "Department Head's remark: No free Thursday slot for this student group.",
    );
  });

  it('shows ten requests at a time and moves focus to the first older one', async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      request_id: 100 + i,
      teacher_id: 'T-001',
      entry_id: 207,
      change_type: 'DAY_OR_TIME',
      entry_label: 'SE-361 · Tuesday 10:00 – 11:30',
      description: `Request number ${i + 1}.`,
      status: 'PENDING',
      response: null,
      reviewed_by: null,
      created_at: new Date(2026, 10, 21 - i, 10, 0).toISOString(),
    }));
    server.use(http.get(apiUrl('/correction-requests'), () => HttpResponse.json(many)));
    const user = await openPage();
    const card = requestsCard();
    await waitFor(() => expect(within(card).getAllByRole('listitem')).toHaveLength(10));
    expect(at(within(card).getAllByRole('listitem'), 0)).toHaveTextContent('Request number 1.');

    await user.click(within(card).getByRole('button', { name: 'Show older requests (2 more)' }));
    const rows = within(card).getAllByRole('listitem');
    expect(rows).toHaveLength(12);
    expect(at(rows, 10)).toHaveTextContent('Request number 11.');
    expect(at(rows, 10)).toHaveFocus();
    expect(within(card).queryByRole('button', { name: /Show older requests/ })).toBeNull();
  });

  it("never shows another teacher's requests even if the server returns them", async () => {
    server.use(
      http.get(apiUrl('/correction-requests'), () =>
        HttpResponse.json([
          {
            request_id: 80,
            teacher_id: 'T-001',
            entry_id: 207,
            change_type: 'DAY_OR_TIME',
            entry_label: 'SE-361 · Tuesday 10:00 – 11:30',
            description: 'My own request.',
            status: 'PENDING',
            response: null,
            reviewed_by: null,
            created_at: '2026-11-20T15:10:00',
          },
          {
            request_id: 81,
            teacher_id: 'T-002',
            entry_id: 300,
            change_type: 'ROOM',
            entry_label: 'CS-363 · Monday 10:00 – 11:30',
            description: 'Another teacher request.',
            status: 'REJECTED',
            response: 'Private remark for another teacher.',
            reviewed_by: 1,
            created_at: '2026-11-21T10:00:00',
          },
        ]),
      ),
    );
    await openPage();
    const card = requestsCard();
    expect(await within(card).findByText('My own request.')).toBeInTheDocument();
    expect(within(card).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByText('Another teacher request.')).not.toBeInTheDocument();
    expect(screen.queryByText(/Private remark/)).not.toBeInTheDocument();
  });

  it('does not repeat the description as the title when the entry is unknown', async () => {
    server.use(
      http.get(apiUrl('/correction-requests'), () =>
        HttpResponse.json([
          {
            request_id: 77,
            teacher_id: 'T-001',
            entry_id: 999,
            description: 'Please check my Friday class.',
            status: 'PENDING',
            response: null,
            reviewed_by: null,
            created_at: '2026-11-20T15:10:00',
          },
        ]),
      ),
    );
    await openPage();
    const card = requestsCard();
    expect(await within(card).findByText('Correction request')).toBeInTheDocument();
    expect(within(card).getAllByText('Please check my Friday class.')).toHaveLength(1);
  });

  it('keeps the list when a reload of the requests fails', async () => {
    const user = await openPage();
    await waitFor(() => expect(within(requestsCard()).getAllByRole('listitem')).toHaveLength(3));
    server.use(
      http.get(apiUrl('/correction-requests'), () =>
        HttpResponse.json({ detail: 'x' }, { status: 500 }),
      ),
    );
    const form = region('Request a correction');
    await user.type(
      await within(form).findByLabelText('Reason'),
      'The Monday class starts too early for the lab assistant.',
    );
    await user.click(within(form).getByRole('button', { name: 'Send request' }));
    expect(await screen.findByText('Request sent')).toBeInTheDocument();

    expect(within(requestsCard()).getAllByRole('listitem')).toHaveLength(3);
    expect(
      within(requestsCard()).queryByText('Your requests could not be loaded.'),
    ).not.toBeInTheDocument();
  });

  it('shows the empty state when there are no requests', async () => {
    server.use(http.get(apiUrl('/correction-requests'), () => HttpResponse.json([])));
    await openPage();
    expect(
      await within(requestsCard()).findByText('You have not sent any requests yet.'),
    ).toBeInTheDocument();
  });

  it('shows an error with retry when the requests cannot be loaded', async () => {
    server.use(
      http.get(apiUrl('/correction-requests'), () =>
        HttpResponse.json({ detail: 'x' }, { status: 500 }),
      ),
    );
    await openPage();
    expect(
      await within(requestsCard()).findByText('Your requests could not be loaded.'),
    ).toBeInTheDocument();
    expect(within(requestsCard()).getByRole('button', { name: 'Try again' })).toBeEnabled();
  });

  it('adds a newly sent correction request at the top', async () => {
    const user = await openPage();
    const form = region('Request a correction');
    const entry = await within(form).findByLabelText('Timetable entry');
    expect(entry).toHaveDisplayValue('SE-361 · Monday 08:30 – 10:00');
    await waitFor(() => expect(within(requestsCard()).getAllByRole('listitem')).toHaveLength(3));

    await user.type(
      within(form).getByLabelText('Reason'),
      'The Monday class starts too early for the lab assistant.',
    );
    await user.click(within(form).getByRole('button', { name: 'Send request' }));

    expect(await screen.findByText('Request sent')).toBeInTheDocument();
    await waitFor(() => expect(within(requestsCard()).getAllByRole('listitem')).toHaveLength(4));
    const newest = at(within(requestsCard()).getAllByRole('listitem'), 0);
    expect(newest).toHaveTextContent('Move SE-361 from Monday 08:30');
    expect(within(newest).getByText('Pending')).toBeInTheDocument();
    expect(within(newest).getByText(/^Day or time · Sent today 09:0\d$/)).toBeInTheDocument();
    expect(newest).toHaveTextContent('The Monday class starts too early for the lab assistant.');
  });
});

describe('AvailabilityPage – request a correction', () => {
  it('explains that there is nothing to correct without a published timetable', async () => {
    server.use(http.get(apiUrl('/timetables/mine'), () => HttpResponse.json([])));
    await openPage();
    expect(
      await within(region('Request a correction')).findByText(
        'No published timetable is available yet, so there is nothing to correct.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send request' })).not.toBeInTheDocument();
  });

  it('shows an error with retry when the classes cannot be loaded', async () => {
    server.use(
      http.get(apiUrl('/timetables/mine'), () =>
        HttpResponse.json({ detail: 'x' }, { status: 500 }),
      ),
    );
    await openPage();
    const form = region('Request a correction');
    expect(await within(form).findByText('Your classes could not be loaded.')).toBeInTheDocument();
    expect(within(form).getByRole('button', { name: 'Try again' })).toBeEnabled();
  });
});

describe('AvailabilityPage – account without a teacher record', () => {
  it('explains that the account is not linked', async () => {
    server.use(
      http.get(apiUrl('/auth/me'), () =>
        HttpResponse.json({
          user_id: 3,
          name: 'Dr. Rabia Abro',
          email: 'rabia.abro@usindh.edu.pk',
          role: 'TEACHER',
          teacher_id: null,
        }),
      ),
    );
    setMockSession(RABIA);
    renderApp('/teacher/availability');
    expect(
      await screen.findByText('Your account is not linked to a teacher record.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Contact your department administrator.')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Availability and Requests' }),
    ).toBeVisible();
    expect(screen.queryByRole('grid')).not.toBeInTheDocument();
  });
});

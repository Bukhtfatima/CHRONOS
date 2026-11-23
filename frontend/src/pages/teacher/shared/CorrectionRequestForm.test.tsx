import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { apiUrl } from '@/mocks/handlers';
import { setMockSession } from '@/mocks/mockServer';
import { server } from '@/mocks/server';
import { renderWithProviders } from '@/test/utils';
import { AuthProvider } from '@/components/AuthProvider/AuthProvider';
import { ToastProvider } from '@/components/Toast/Toast';
import { CorrectionRequestForm } from './CorrectionRequestForm';
import { correctionRequestSchema } from './correctionSchema';
import { useMyTimetable } from './useMyTimetable';

function Harness() {
  const { myEntries, isLoading } = useMyTimetable();
  if (isLoading) return <p>Loading</p>;
  return (
    <>
      <ul aria-label="My classes">
        {myEntries.map((e) => (
          <li key={e.entry_id}>{`${e.course_code} ${e.day} ${e.start_time}`}</li>
        ))}
      </ul>
      <CorrectionRequestForm entries={myEntries} />
    </>
  );
}

function renderHarness() {
  return renderWithProviders(
    <AuthProvider>
      <ToastProvider>
        <Harness />
      </ToastProvider>
    </AuthProvider>,
  );
}

describe('useMyTimetable', () => {
  it("returns only the signed-in teacher's classes in the latest published version", async () => {
    setMockSession(3); // Dr. Rabia Abro, T-001
    renderHarness();
    const list = await screen.findByRole('list', { name: 'My classes' });
    await waitFor(() => expect(list.querySelectorAll('li')).toHaveLength(4));
    expect(list).toHaveTextContent('SE-361 MONDAY 08:30');
    expect(list).toHaveTextContent('SE-361 FRIDAY 13:30');
    expect(list).not.toHaveTextContent('CS-363');
  });
});

describe('CorrectionRequestForm', () => {
  it('requires a reason before sending', async () => {
    const user = userEvent.setup();
    let posted = false;
    server.use(
      http.post(apiUrl('/correction-requests'), () => {
        posted = true;
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    setMockSession(3);
    renderHarness();
    await user.click(await screen.findByRole('button', { name: 'Send request' }));
    expect(
      await screen.findByText('Tell the Department Head why this change is needed.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Reason')).toHaveAttribute('aria-invalid', 'true');
    expect(posted).toBe(false);
  });

  it('sends the request as Pending and confirms with a toast', async () => {
    const user = userEvent.setup();
    let body: unknown;
    server.use(
      http.post(apiUrl('/correction-requests'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ request_id: 9, status: 'PENDING' }, { status: 201 });
      }),
    );
    setMockSession(3);
    renderHarness();
    const entry = await screen.findByLabelText('Timetable entry');
    expect(entry).toHaveDisplayValue('SE-361 · Monday 08:30 – 10:00');
    await user.selectOptions(screen.getByLabelText('What needs to change?'), 'ROOM');
    await user.type(screen.getByLabelText('Reason'), 'The lab projector is broken on Mondays.');
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByText('Request sent')).toBeInTheDocument();
    expect(body).toEqual({
      entry_id: 101,
      change_type: 'ROOM',
      description: 'The lab projector is broken on Mondays.',
    });
    expect(screen.getByLabelText('Reason')).toHaveValue('');
  });
});

describe('correctionRequestSchema', () => {
  it('trims and enforces 10–1000 characters', () => {
    const base = { entry_id: '101', change_type: 'OTHER' as const };
    expect(correctionRequestSchema.safeParse({ ...base, description: '   short   ' }).success).toBe(
      false,
    );
    expect(correctionRequestSchema.safeParse({ ...base, description: 'Ten chars!' }).success).toBe(
      true,
    );
    expect(
      correctionRequestSchema.safeParse({ ...base, description: 'x'.repeat(1001) }).success,
    ).toBe(false);
  });
});

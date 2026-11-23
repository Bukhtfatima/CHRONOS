import { act, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { queryKeys } from '@/hooks/queryKeys';
import { apiUrl } from '@/mocks/handlers';
import { setMockSession } from '@/mocks/mockServer';
import { server } from '@/mocks/server';
import { renderApp } from '@/test/utils';

describe('ReviewApprovalPage – failed background refresh', () => {
  it('keeps the loaded timetable and shows an inline retry instead of replacing the page', async () => {
    setMockSession(1);
    const { queryClient } = renderApp('/hod/review?id=2');
    await screen.findByRole('heading', { name: 'Draft timetable' });

    server.use(http.get(apiUrl('/timetables/2'), () => HttpResponse.json({}, { status: 500 })));
    await act(async () => {
      await queryClient
        .refetchQueries({ queryKey: queryKeys.timetables.detail(2) })
        .catch(() => undefined);
    });

    expect(await screen.findByText('Could not refresh this timetable.')).toBeInTheDocument();
    // The cached timetable is still usable.
    expect(screen.getByRole('heading', { name: 'Draft timetable' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Decision' })).toBeInTheDocument();
    expect(screen.queryByText('The timetable could not be loaded.')).not.toBeInTheDocument();

    // Retry clears the message once the server answers again.
    server.resetHandlers();
    await act(async () => {
      screen.getByRole('button', { name: 'Try again' }).click();
    });
    await waitFor(() =>
      expect(screen.queryByText('Could not refresh this timetable.')).not.toBeInTheDocument(),
    );
  });
});

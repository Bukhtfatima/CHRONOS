import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { api } from '@/api';
import { useAuth } from '@/hooks/useAuth';
import { MOCK_PASSWORD } from '@/mocks/data';
import { apiUrl } from '@/mocks/handlers';
import { setMockSession } from '@/mocks/mockServer';
import { server } from '@/mocks/server';
import { SESSION_CHANNEL_NAME } from '@/hooks/sessionChannel';
import { AuthProvider } from './AuthProvider';

function Probe() {
  const auth = useAuth();
  return (
    <div>
      <p data-testid="status">{auth.status}</p>
      <p data-testid="name">{auth.user?.name ?? 'nobody'}</p>
      <p data-testid="reason">{auth.signOutReason ?? 'none'}</p>
      <button
        type="button"
        onClick={() =>
          void auth
            .login({ email: 'hod.cs@usindh.edu.pk', password: MOCK_PASSWORD })
            .catch(() => undefined)
        }
      >
        Sign in
      </button>
      <button type="button" onClick={() => void auth.logout()}>
        Sign out
      </button>
    </div>
  );
}

function renderAuth(ui: ReactNode = <Probe />, idleTimeoutMs?: number) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider idleTimeoutMs={idleTimeoutMs}>{ui}</AuthProvider>
      </QueryClientProvider>,
    ),
  };
}

describe('AuthProvider', () => {
  it('is unauthenticated when /auth/me returns 401', async () => {
    renderAuth();
    expect(screen.getByTestId('status')).toHaveTextContent('loading');
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
  });

  it('restores the session from /auth/me', async () => {
    setMockSession(3);
    renderAuth();
    await waitFor(() => expect(screen.getByTestId('name')).toHaveTextContent('Dr. Rabia Abro'));
    expect(screen.getByTestId('status')).toHaveTextContent('authenticated');
  });

  it('signs in and out', async () => {
    const user = userEvent.setup();
    renderAuth();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(screen.getByTestId('name')).toHaveTextContent('Dr. Farhan Shaikh'));
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
    expect(screen.getByTestId('reason')).toHaveTextContent('none');
  });

  it('signs out when any protected request returns 401', async () => {
    setMockSession(1);
    const { queryClient } = renderAuth();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
    queryClient.setQueryData(['students', 'list', {}], { items: [] });
    server.use(http.get(apiUrl('/students'), () => HttpResponse.json({}, { status: 401 })));
    await api.get('/students').catch(() => undefined);
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
    expect(screen.getByTestId('reason')).toHaveTextContent('expired');
    // Cached data of the previous user is gone.
    expect(queryClient.getQueryData(['students', 'list', {}])).toBeUndefined();
  });

  it('signs out after the inactivity limit', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      setMockSession(2);
      renderAuth(<Probe />, 60_000);
      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
      await act(async () => {
        vi.advanceTimersByTime(30_000);
      });
      expect(screen.getByTestId('status')).toHaveTextContent('authenticated');
      await act(async () => {
        vi.advanceTimersByTime(31_000);
      });
      await waitFor(() =>
        expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'),
      );
      expect(screen.getByTestId('reason')).toHaveTextContent('idle');
    } finally {
      vi.useRealTimers();
    }
  });

  it('a sign-out in another tab clears this tab without calling the server', async () => {
    setMockSession(1);
    const { queryClient } = renderAuth();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
    queryClient.setQueryData(['students', 'list', {}], { items: [] });
    const logoutCalls = vi.fn();
    server.use(
      http.post(apiUrl('/auth/logout'), () => {
        logoutCalls();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const otherTab = new BroadcastChannel(SESSION_CHANNEL_NAME);
    act(() => otherTab.postMessage({ type: 'logout', reason: 'user' }));
    expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated');
    expect(screen.getByTestId('reason')).toHaveTextContent('expired');
    expect(queryClient.getQueryData(['students', 'list', {}])).toBeUndefined();
    expect(logoutCalls).not.toHaveBeenCalled();
    otherTab.close();
  });

  it('tells other tabs when this tab signs out', async () => {
    const user = userEvent.setup();
    setMockSession(1);
    renderAuth();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
    const otherTab = new BroadcastChannel(SESSION_CHANNEL_NAME);
    const received: unknown[] = [];
    otherTab.onmessage = (event: MessageEvent) => received.push(event.data);
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(received).toContainEqual({ type: 'logout', reason: 'user' }));
    otherTab.close();
  });

  it('reports a failed session check instead of signing the user out, and can retry', async () => {
    setMockSession(1);
    let fail = true;
    server.use(
      http.get(apiUrl('/auth/me'), () =>
        fail ? HttpResponse.json({}, { status: 503 }) : undefined,
      ),
    );
    function ErrorProbe() {
      const auth = useAuth();
      return (
        <div>
          <p data-testid="status">{auth.status}</p>
          <button type="button" onClick={auth.retrySession}>
            Retry
          </button>
        </div>
      );
    }
    renderAuth(<ErrorProbe />);
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('error'), {
      timeout: 5000,
    });
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
  });

  it('useAuth throws outside the provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Probe />)).toThrow('useAuth must be used inside <AuthProvider>.');
    spy.mockRestore();
  });
});

import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { MOCK_PASSWORD } from '@/mocks/data';
import { apiUrl } from '@/mocks/handlers';
import { server } from '@/mocks/server';
import { setMockSession } from '@/mocks/mockServer';
import { renderApp } from '@/test/utils';
import { postLoginPath } from './paths';

const DH = 1;
const ADMIN = 2;
const TEACHER = 3;

const location = () => screen.getByTestId('location');

describe('public routes', () => {
  it('/timetables opens without login', async () => {
    renderApp('/timetables');
    expect(await screen.findByRole('heading', { name: 'Find your timetable' })).toBeInTheDocument();
    expect(screen.getByText('Public · no login required')).toBeInTheDocument();
  });

  it('unknown routes show the 404 page', async () => {
    renderApp('/does-not-exist');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to sign in' })).toHaveAttribute('href', '/login');
  });

  it('/ goes to sign in when signed out', async () => {
    renderApp('/');
    await waitFor(() => expect(location()).toHaveTextContent('/login'));
  });
});

describe('protected routes', () => {
  it('redirect to /login when signed out, then back after signing in', async () => {
    const user = userEvent.setup();
    renderApp('/hod/review');
    await screen.findByRole('heading', { name: 'Sign in' });
    expect(location()).toHaveTextContent('/login');

    await user.type(screen.getByLabelText('Email'), 'hod.cs@usindh.edu.pk');
    await user.type(screen.getByLabelText('Password'), MOCK_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(location()).toHaveTextContent('/hod/review'));
    expect(await screen.findByRole('heading', { name: 'Review and Approval' })).toBeInTheDocument();
  });

  it('a remembered page of another role is ignored after login', async () => {
    const user = userEvent.setup();
    renderApp('/hod/generate');
    await screen.findByRole('heading', { name: 'Sign in' });
    await user.type(screen.getByLabelText('Email'), 'rabia.abro@usindh.edu.pk');
    await user.type(screen.getByLabelText('Password'), MOCK_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(location()).toHaveTextContent('/teacher/timetable'));
  });

  it.each([
    [TEACHER, '/hod/dashboard', '/teacher/timetable'],
    [TEACHER, '/admin/import', '/teacher/timetable'],
    [ADMIN, '/hod/review', '/admin/academic-data'],
    [ADMIN, '/teacher/availability', '/admin/academic-data'],
    [DH, '/admin/academic-data', '/hod/dashboard'],
    [DH, '/teacher/timetable', '/hod/dashboard'],
  ])('wrong role (user %i) on %s is sent to %s', async (userId, from, home) => {
    setMockSession(userId);
    renderApp(from);
    await waitFor(() => expect(location()).toHaveTextContent(home));
  });

  it.each([
    [DH, '/hod/dashboard', 'Dashboard'],
    [DH, '/hod/generate', 'Generate Timetable'],
    [DH, '/hod/review', 'Review and Approval'],
    [ADMIN, '/admin/academic-data', 'Academic Data'],
    [ADMIN, '/admin/import', 'Excel Import'],
    [TEACHER, '/teacher/timetable', 'My Timetable'],
    [TEACHER, '/teacher/availability', 'Availability and Requests'],
  ])('user %i can open %s', async (userId, path, title) => {
    setMockSession(userId);
    renderApp(path);
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(location()).toHaveTextContent(path);
  });

  it('shows an error with retry, not the login page, when the session check fails', async () => {
    const user = userEvent.setup();
    setMockSession(DH);
    let fail = true;
    server.use(http.get(apiUrl('/auth/me'), () => (fail ? HttpResponse.error() : undefined)));
    renderApp('/hod/dashboard');
    expect(
      await screen.findByText('We could not check your session.', undefined, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(location()).toHaveTextContent('/hod/dashboard');
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
  });

  it('moves focus to the main region when an in-page control navigates away', async () => {
    const user = userEvent.setup();
    setMockSession(DH);
    renderApp('/hod/dashboard');
    await screen.findByRole('heading', { level: 1, name: 'Dashboard' });
    await user.click(screen.getByRole('button', { name: 'Generate timetable' }));
    await waitFor(() => expect(location()).toHaveTextContent('/hod/generate'));
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('/ and /login send a signed-in user to their own home page', async () => {
    setMockSession(ADMIN);
    renderApp('/login');
    await waitFor(() => expect(location()).toHaveTextContent('/admin/academic-data'));
  });

  it('the sidebar shows only the menu of the signed-in role', async () => {
    setMockSession(TEACHER);
    renderApp('/teacher/timetable');
    const nav = await screen.findByRole('navigation', { name: 'Main navigation' });
    expect(within(nav).getByRole('link', { name: 'My Timetable' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      within(nav).getByRole('link', { name: 'Availability and Requests' }),
    ).toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: 'Generate Timetable' })).not.toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: 'Excel Import' })).not.toBeInTheDocument();
  });

  it('sign out returns to the login page', async () => {
    const user = userEvent.setup();
    setMockSession(DH);
    renderApp('/hod/dashboard');
    await screen.findByRole('heading', { level: 1, name: 'Dashboard' });
    await user.click(screen.getByRole('button', { name: /Sign out/ }));
    await waitFor(() => expect(location()).toHaveTextContent('/login'));
    expect(screen.queryByText(/signed out after 15 minutes/)).not.toBeInTheDocument();
  });

  it('logs out after 15 minutes of inactivity and explains why', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      setMockSession(DH);
      renderApp('/hod/dashboard', 60_000);
      await screen.findByRole('heading', { level: 1, name: 'Dashboard' });
      await act(async () => {
        vi.advanceTimersByTime(61_000);
      });
      await waitFor(() => expect(location()).toHaveTextContent('/login'));
      expect(
        await screen.findByText('You were signed out after 15 minutes of inactivity.'),
      ).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('postLoginPath (open-redirect protection)', () => {
  it('uses "from" only for own protected paths the role may open', () => {
    expect(postLoginPath('DEPARTMENT_HEAD', '/hod/review')).toBe('/hod/review');
    expect(postLoginPath('TEACHER', '/hod/review')).toBe('/teacher/timetable');
    expect(postLoginPath('ADMINISTRATOR', 'https://evil.example.com')).toBe('/admin/academic-data');
    expect(postLoginPath('ADMINISTRATOR', '//evil.example.com')).toBe('/admin/academic-data');
    expect(postLoginPath('TEACHER', undefined)).toBe('/teacher/timetable');
    expect(postLoginPath('TEACHER', { pathname: '/teacher/availability' })).toBe(
      '/teacher/timetable',
    );
  });

  it.each(['constructor', '__proto__', 'toString', 'hasOwnProperty', '/\\evil.com'])(
    'falls back to the home page for %s',
    (from) => {
      expect(postLoginPath('DEPARTMENT_HEAD', from)).toBe('/hod/dashboard');
    },
  );
});

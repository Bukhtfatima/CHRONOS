import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { MOCK_PASSWORD } from '@/mocks/data';
import { apiUrl } from '@/mocks/handlers';
import { server } from '@/mocks/server';
import { renderApp } from '@/test/utils';

async function openLogin() {
  const view = renderApp('/login');
  await screen.findByRole('heading', { name: 'Sign in' });
  return view;
}

const email = () => screen.getByLabelText('Email');
const password = () => screen.getByLabelText('Password');
const submit = () => screen.getByRole('button', { name: 'Sign in' });
/** The login error box (the toast live region is also role="alert" but always empty here). */
const loginAlert = async () => {
  await screen.findByText(/Incorrect email or password\.|Sign-in failed\./);
  const alert = screen.getAllByRole('alert').find((el) => el.classList.contains('error-state'));
  if (!alert) throw new Error('Login error box not found');
  return alert;
};

describe('LoginPage – default state', () => {
  it('matches the design content', async () => {
    await openLogin();
    expect(
      screen.getByText('Use your university account to open your dashboard.'),
    ).toBeInTheDocument();
    expect(email()).toHaveAttribute('placeholder', 'name@university.edu');
    expect(password()).toHaveAttribute('placeholder', 'Enter your password');
    expect(password()).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Keep me signed in on this device')).not.toBeChecked();
    expect(
      screen.getByText('Forgot your password? Contact your department administrator.'),
    ).toBeInTheDocument();
    expect(document.querySelector('.error-state')).toBeNull();
  });

  it('links students to the public timetables without login', async () => {
    const user = userEvent.setup();
    await openLogin();
    const link = screen.getByRole('link', { name: /Student\?/ });
    expect(link).toHaveAttribute('href', '/timetables');
    await user.click(link);
    expect(await screen.findByRole('heading', { name: 'Find your timetable' })).toBeInTheDocument();
  });

  it('shows and hides the password', async () => {
    const user = userEvent.setup();
    await openLogin();
    const toggle = screen.getByRole('button', { name: 'Show password' });
    await user.click(toggle);
    expect(password()).toHaveAttribute('type', 'text');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await user.click(toggle);
    expect(password()).toHaveAttribute('type', 'password');
  });
});

describe('LoginPage – validation', () => {
  it('requires email and password before calling the server', async () => {
    const user = userEvent.setup();
    let called = false;
    server.use(
      http.post(apiUrl('/auth/login'), () => {
        called = true;
        return HttpResponse.json({}, { status: 401 });
      }),
    );
    await openLogin();
    await user.click(submit());
    expect(await screen.findByText('Enter your email address.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(email()).toHaveAttribute('aria-invalid', 'true');
    expect(email()).toHaveAccessibleDescription('Enter your email address.');
    expect(called).toBe(false);
  });

  it('rejects an invalid email format', async () => {
    const user = userEvent.setup();
    await openLogin();
    await user.type(email(), 'not-an-email');
    await user.type(password(), 'Secret123');
    await user.click(submit());
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
  });

  it('clears a field error once the value is fixed', async () => {
    const user = userEvent.setup();
    await openLogin();
    await user.click(submit());
    await screen.findByText('Enter your email address.');
    await user.type(email(), 'hod.cs@usindh.edu.pk');
    await waitFor(() =>
      expect(screen.queryByText('Enter your email address.')).not.toBeInTheDocument(),
    );
  });
});

describe('LoginPage – invalid login', () => {
  it('shows one generic error and marks both fields', async () => {
    const user = userEvent.setup();
    await openLogin();
    await user.type(email(), 'hod.cs@usindh.edu.pk');
    await user.type(password(), 'WrongPass1');
    await user.click(submit());
    const alert = await loginAlert();
    expect(alert).toHaveTextContent('Incorrect email or password.');
    expect(alert).toHaveTextContent('Please check your details and try again.');
    expect(email()).toHaveAttribute('aria-invalid', 'true');
    expect(password()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('location')).toHaveTextContent('/login');
  });

  it('never shows raw server errors', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(apiUrl('/auth/login'), () =>
        HttpResponse.json(
          { detail: 'sqlalchemy.exc.OperationalError at line 88' },
          { status: 500 },
        ),
      ),
    );
    await openLogin();
    await user.type(email(), 'hod.cs@usindh.edu.pk');
    await user.type(password(), MOCK_PASSWORD);
    await user.click(submit());
    const alert = await loginAlert();
    expect(alert).toHaveTextContent('Sign-in failed.');
    expect(alert).not.toHaveTextContent('sqlalchemy');
  });
});

describe('LoginPage – signing in', () => {
  it('shows the signing-in state, sends remember_me and opens the role dashboard', async () => {
    const user = userEvent.setup();
    let body: unknown;
    server.use(
      http.post(apiUrl('/auth/login'), async ({ request }) => {
        body = await request.json();
        await delay(150);
        return HttpResponse.json({
          user_id: 3,
          name: 'Dr. Rabia Abro',
          email: 'rabia.abro@usindh.edu.pk',
          role: 'TEACHER',
          teacher_id: 'T-001',
        });
      }),
    );
    await openLogin();
    await user.type(email(), 'rabia.abro@usindh.edu.pk');
    await user.type(password(), MOCK_PASSWORD);
    await user.click(screen.getByLabelText('Keep me signed in on this device'));
    await user.click(submit());

    const busy = await screen.findByRole('button', { name: /Signing in…/ });
    // aria-disabled (not native disabled) so the focused button keeps keyboard focus.
    expect(busy).toHaveAttribute('aria-disabled', 'true');
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(email()).toBeDisabled();

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/teacher/timetable'),
    );
    expect(body).toEqual({
      email: 'rabia.abro@usindh.edu.pk',
      password: MOCK_PASSWORD,
      remember_me: true,
    });
    // The page swaps its loading view for the loaded one, so retry until the final h1 is there.
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'My Timetable' })).toBeInTheDocument(),
    );
  });

  it.each([
    ['hod.cs@usindh.edu.pk', '/hod/dashboard'],
    ['admin@usindh.edu.pk', '/admin/academic-data'],
    ['rabia.abro@usindh.edu.pk', '/teacher/timetable'],
  ])('%s lands on %s', async (account, home) => {
    const user = userEvent.setup();
    await openLogin();
    await user.type(email(), account);
    await user.type(password(), MOCK_PASSWORD);
    await user.click(submit());
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(home));
  });
});

describe('LoginPage – public demo (DEMO_MODE)', () => {
  it('offers one-click demo logins only when the server lists them', async () => {
    server.use(
      http.get(apiUrl('/auth/setup'), () =>
        HttpResponse.json({
          needs_setup: false,
          demo: {
            password: MOCK_PASSWORD,
            accounts: [
              { role: 'DEPARTMENT_HEAD', name: 'Dr. Farhan Shaikh', email: 'hod.cs@usindh.edu.pk' },
            ],
          },
        }),
      ),
    );
    const user = userEvent.setup();
    renderApp('/login');
    const demo = await screen.findByRole('region', { name: 'Try the demo' });
    expect(within(demo).getByText(MOCK_PASSWORD)).toBeInTheDocument();

    await user.click(
      within(demo).getByRole('button', { name: 'Department Head · Dr. Farhan Shaikh' }),
    );
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/hod/dashboard'));
  });

  it('shows no demo box normally', async () => {
    renderApp('/login');
    await screen.findByRole('heading', { level: 1, name: 'Sign in' });
    expect(screen.queryByRole('region', { name: 'Try the demo' })).not.toBeInTheDocument();
  });
});

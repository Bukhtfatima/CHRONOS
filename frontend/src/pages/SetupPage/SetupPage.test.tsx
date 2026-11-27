import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { getDb } from '@/mocks/mockServer';
import { renderApp } from '@/test/utils';

const location = () => screen.getByTestId('location');

describe('First-run setup', () => {
  // Types four fields twice; under a full parallel run that takes longer than 5 s.
  it(
    'opens from the sign-in page on an empty installation and signs the admin in',
    { timeout: 15_000 },
    async () => {
      getDb().users.length = 0;
      const user = userEvent.setup();
      renderApp('/login');

      await waitFor(() => expect(location()).toHaveTextContent('/setup'));
      await screen.findByRole('heading', { level: 1, name: 'First-run setup' });

      await user.type(screen.getByLabelText('Your name'), 'Admin Office');
      await user.type(screen.getByLabelText('Email'), 'admin@usindh.edu.pk');
      await user.type(screen.getByLabelText('Password'), 'Chronos-2026');
      await user.type(screen.getByLabelText('Repeat the password'), 'Chronos-2025');
      await user.click(screen.getByRole('button', { name: 'Create Administrator account' }));
      expect(await screen.findByText('The passwords do not match.')).toBeVisible();

      await user.clear(screen.getByLabelText('Repeat the password'));
      await user.type(screen.getByLabelText('Repeat the password'), 'Chronos-2026');
      await user.click(screen.getByRole('button', { name: 'Create Administrator account' }));

      await waitFor(() => expect(location()).toHaveTextContent('/admin/academic-data'));
      expect(getDb().users).toHaveLength(1);
      expect(getDb().users[0]).toMatchObject({ role: 'ADMINISTRATOR' });
    },
  );

  it('is closed once accounts exist', async () => {
    renderApp('/setup');
    await waitFor(() => expect(location()).toHaveTextContent('/login'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
  });
});

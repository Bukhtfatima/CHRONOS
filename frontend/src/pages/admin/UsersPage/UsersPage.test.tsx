import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { getDb, setMockSession } from '@/mocks/mockServer';
import { renderApp } from '@/test/utils';

const ADMINISTRATOR = 2;
const HEAD_OF_DEPARTMENT = 1;

async function openPage() {
  setMockSession(ADMINISTRATOR);
  renderApp('/admin/users');
  await screen.findByRole('heading', { level: 1, name: 'Users' });
  return screen.findByRole('table', { name: 'Users' });
}

describe('UsersPage', () => {
  it('lists every account with role, department and status', async () => {
    const table = await openPage();
    const row = (await within(table).findByText('Dr. Farhan Shaikh')).closest('tr');
    expect(row).not.toBeNull();
    const cells = within(row as HTMLElement);
    expect(cells.getByText('hod.cs@usindh.edu.pk')).toBeInTheDocument();
    expect(cells.getByText('Department Head')).toBeInTheDocument();
    expect(cells.getByText('Software Engineering')).toBeInTheDocument();
    expect(cells.getByText('Active')).toBeInTheDocument();
    // The signed-in Administrator cannot deactivate their own account.
    const own = within(table).getByText('Admin Office').closest('tr') as HTMLElement;
    expect(within(own).queryByRole('button', { name: /Deactivate/ })).not.toBeInTheDocument();
  });

  it('creates a Department Head account after checking the department and password', async () => {
    const user = userEvent.setup();
    await openPage();
    await user.click(screen.getByRole('button', { name: 'Add account' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add account' });
    const form = within(dialog);

    await user.type(form.getByLabelText('Name'), 'Dr. Amna Qureshi');
    await user.type(form.getByLabelText('Email'), 'amna.qureshi@usindh.edu.pk');
    await user.type(form.getByLabelText('Password'), 'weak');
    await user.click(form.getByRole('button', { name: 'Create account' }));
    expect(
      await form.findByText('Choose the department this Department Head leads.'),
    ).toBeVisible();
    expect(form.getByText('Use at least 8 characters.')).toBeVisible();

    await user.selectOptions(form.getByLabelText('Department'), 'Computer Science');
    await user.clear(form.getByLabelText('Password'));
    await user.type(form.getByLabelText('Password'), 'Chronos-2026');
    await user.click(form.getByRole('button', { name: 'Create account' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('Account created')).toBeInTheDocument();
    const created = getDb().users.find((u) => u.email === 'amna.qureshi@usindh.edu.pk');
    expect(created).toMatchObject({ role: 'DEPARTMENT_HEAD', department_id: 2 });
  });

  it('sets a new password only when both entries match', async () => {
    const user = userEvent.setup();
    await openPage();
    await user.click(
      await screen.findByRole('button', { name: 'Set a new password for Dr. Rabia Abro' }),
    );
    const dialog = within(await screen.findByRole('dialog', { name: 'Set a new password' }));
    await user.type(dialog.getByLabelText('New password'), 'Rabia-2026x');
    await user.type(dialog.getByLabelText('Repeat the password'), 'Rabia-2026y');
    await user.click(dialog.getByRole('button', { name: 'Set password' }));
    expect(await dialog.findByText('The passwords do not match.')).toBeVisible();

    await user.clear(dialog.getByLabelText('Repeat the password'));
    await user.type(dialog.getByLabelText('Repeat the password'), 'Rabia-2026x');
    await user.click(dialog.getByRole('button', { name: 'Set password' }));
    expect(await screen.findByText('Password changed')).toBeInTheDocument();
    expect(getDb().users.find((u) => u.user_id === 3)?.password).toBe('Rabia-2026x');
  });

  it('deactivates an account', async () => {
    const user = userEvent.setup();
    await openPage();
    await user.click(await screen.findByRole('button', { name: 'Deactivate Dr. Farhan Shaikh' }));
    expect(await screen.findByText('Account deactivated')).toBeInTheDocument();
    expect(getDb().users.find((u) => u.user_id === HEAD_OF_DEPARTMENT)?.is_active).toBe(false);
  });

  it('is only for Administrators', async () => {
    setMockSession(HEAD_OF_DEPARTMENT);
    renderApp('/admin/users');
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/hod/dashboard'));
  });
});

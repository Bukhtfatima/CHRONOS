import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useNavigate } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { PATHS } from '@/routes/paths';
import type { Role } from '@/types';
import { renderWithProviders } from '@/test/utils';
import { NAV_ITEMS } from './navigation';
import { Sidebar, type SidebarProps } from './Sidebar';

function renderSidebar(
  props: Partial<SidebarProps> = {},
  route: string = PATHS.departmentHead.dashboard,
) {
  const onSignOut = vi.fn();
  const utils = renderWithProviders(
    <Sidebar
      role="DEPARTMENT_HEAD"
      userName="Dr. Farhan Shaikh"
      onSignOut={onSignOut}
      {...props}
    />,
    { route },
  );
  return { ...utils, onSignOut };
}

/** Test helper that navigates without using the sidebar's own links. */
function Navigator() {
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => navigate(PATHS.departmentHead.review)}>
        go review
      </button>
      <button type="button" onClick={() => navigate(-1)}>
        go back
      </button>
    </>
  );
}

function navLinks() {
  const nav = screen.getByRole('navigation', { name: 'Main navigation' });
  return within(nav).getAllByRole('link');
}

describe('Sidebar', () => {
  it('renders the brand and the role label', () => {
    renderSidebar();
    expect(screen.getByText('CHRONOS')).toBeInTheDocument();
    expect(screen.getByText('Department Head')).toBeInTheDocument();
  });

  it.each<[Role, string[]]>([
    ['DEPARTMENT_HEAD', ['Dashboard', 'Generate Timetable', 'Review and Approval']],
    ['ADMINISTRATOR', ['Academic Data', 'Excel Import', 'Users']],
    ['TEACHER', ['My Timetable', 'Availability and Requests']],
  ])('shows only the %s menu items', (role, expected) => {
    renderSidebar({ role }, '/');
    expect(navLinks().map((a) => a.textContent)).toEqual(expected);

    const otherLabels = (Object.keys(NAV_ITEMS) as Role[])
      .filter((r) => r !== role)
      .flatMap((r) => NAV_ITEMS[r].map((i) => i.label));
    for (const label of otherLabels) {
      expect(screen.queryByRole('link', { name: label })).not.toBeInTheDocument();
    }
  });

  it('never shows Generate Timetable to a teacher', () => {
    renderSidebar({ role: 'TEACHER', userName: 'Dr. Rabia Abro' }, PATHS.teacher.myTimetable);
    expect(screen.queryByText('Generate Timetable')).not.toBeInTheDocument();
  });

  it('links point to the correct paths', () => {
    renderSidebar({ role: 'ADMINISTRATOR' }, '/');
    expect(screen.getByRole('link', { name: 'Academic Data' })).toHaveAttribute(
      'href',
      PATHS.administrator.academicData,
    );
    expect(screen.getByRole('link', { name: 'Excel Import' })).toHaveAttribute(
      'href',
      PATHS.administrator.excelImport,
    );
  });

  it('marks the current route with aria-current="page"', () => {
    renderSidebar({}, PATHS.departmentHead.generate);
    expect(screen.getByRole('link', { name: 'Generate Timetable' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    // Dashboard uses `end`, so it is not active on a nested route.
    expect(screen.getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Generate Timetable' })).toHaveClass('is-active');
  });

  it('marks the dashboard active on its own route', () => {
    renderSidebar({}, PATHS.departmentHead.dashboard);
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Review and Approval' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('shows the user name and initials (avatar hidden from assistive tech)', () => {
    renderSidebar({ userName: 'Dr. Farhan Shaikh' });
    expect(screen.getByText('Dr. Farhan Shaikh')).toBeInTheDocument();
    const avatar = screen.getByText('FS');
    expect(avatar).toHaveAttribute('aria-hidden', 'true');
  });

  it('renders the user name as plain text', () => {
    renderSidebar({ userName: '<img src=x onerror=alert(1)>' });
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
  });

  it('calls onSignOut when Sign out is pressed', async () => {
    const user = userEvent.setup();
    const { onSignOut } = renderSidebar();
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it('Sign out works from the keyboard', async () => {
    const user = userEvent.setup();
    const { onSignOut } = renderSidebar();
    screen.getByRole('button', { name: 'Sign out' }).focus();
    await user.keyboard('{Enter}');
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it('disables Sign out while signing out', async () => {
    const user = userEvent.setup();
    const { onSignOut } = renderSidebar({ signingOut: true });
    const button = screen.getByRole('button', { name: 'Signing out…' });
    expect(button).toBeDisabled();
    await user.click(button);
    expect(onSignOut).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
  });

  it('mobile menu toggle toggles aria-expanded and its label', async () => {
    const user = userEvent.setup();
    renderSidebar();
    const toggle = screen.getByRole('button', { name: 'Open menu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    const panelId = toggle.getAttribute('aria-controls');
    expect(panelId).toBeTruthy();
    expect(document.getElementById(panelId ?? '')).toContainElement(
      screen.getByRole('navigation', { name: 'Main navigation' }),
    );

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveAccessibleName('Close menu');
    expect(screen.getByRole('complementary')).toHaveClass('sidebar--open');

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAccessibleName('Open menu');
  });

  it('closes the mobile menu after navigating', async () => {
    const user = userEvent.setup();
    renderSidebar();
    const toggle = screen.getByRole('button', { name: 'Open menu' });
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    await user.click(screen.getByRole('link', { name: 'Review and Approval' }));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('link', { name: 'Review and Approval' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('closes the mobile menu with Escape', async () => {
    const user = userEvent.setup();
    renderSidebar();
    const toggle = screen.getByRole('button', { name: 'Open menu' });
    await user.click(toggle);
    await user.keyboard('{Escape}');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('accepts an extra className', () => {
    renderSidebar({ className: 'extra' });
    expect(screen.getByRole('complementary')).toHaveClass('sidebar', 'extra');
  });

  it('stays closed when history returns to the path it was opened on', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <Sidebar role="DEPARTMENT_HEAD" userName="Dr. Farhan Shaikh" onSignOut={vi.fn()} />
        <Navigator />
      </>,
      { route: PATHS.departmentHead.dashboard },
    );
    const toggle = screen.getByRole('button', { name: 'Open menu' });
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    await user.click(screen.getByRole('button', { name: 'go review' }));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await user.click(screen.getByRole('button', { name: 'go back' }));
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('returns focus to the toggle when Escape closes the menu from inside it', async () => {
    const user = userEvent.setup();
    renderSidebar();
    const toggle = screen.getByRole('button', { name: 'Open menu' });
    await user.click(toggle);
    screen.getByRole('link', { name: 'Generate Timetable' }).focus();
    await user.keyboard('{Escape}');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveFocus();
  });

  it('labels the sidebar landmark and keeps the nav a list', () => {
    renderSidebar();
    expect(screen.getByRole('complementary', { name: 'Sidebar' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(within(nav).getAllByRole('listitem')).toHaveLength(3);
  });

  it('exposes the full user name as a tooltip for truncated names', () => {
    renderSidebar({ userName: 'Dr. Farhan Shaikh' });
    expect(screen.getByText('Dr. Farhan Shaikh')).toHaveAttribute('title', 'Dr. Farhan Shaikh');
  });
});

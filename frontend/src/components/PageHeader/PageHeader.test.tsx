import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '../Button/Button';
import { Pill } from '../Pill/Pill';
import { PageHeader } from './PageHeader';

describe('PageHeader', () => {
  it('renders the title as the page h1 with a subtitle', () => {
    render(
      <PageHeader title="Dashboard" subtitle="Software Engineering · Semester 6 · Fall 2026" />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Software Engineering · Semester 6 · Fall 2026')).toHaveClass(
      'page-header__subtitle',
    );
  });

  it('places a badge next to the title', () => {
    render(<PageHeader title="Review and Approval" badge={<Pill tone="amber">Pending</Pill>} />);
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent('Review and Approval');
    expect(heading).toContainElement(screen.getByText('Pending'));
  });

  it('renders actions that are keyboard reachable', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <PageHeader
        title="Dashboard"
        actions={
          <Button variant="primary" icon="bolt" onClick={onClick}>
            Generate timetable
          </Button>
        }
      />,
    );
    await user.tab();
    const button = screen.getByRole('button', { name: 'Generate timetable' });
    expect(button).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('omits optional parts when not provided', () => {
    const { container } = render(<PageHeader title="Classrooms" />);
    expect(container.querySelector('.page-header__subtitle')).toBeNull();
    expect(container.querySelector('.page-header__actions')).toBeNull();
  });
});

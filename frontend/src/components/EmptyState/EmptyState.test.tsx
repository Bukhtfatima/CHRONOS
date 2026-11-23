import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '../Button/Button';
import { EmptyState } from './EmptyState';

describe('EmptyState', () => {
  it('renders title, description and a decorative default icon', () => {
    const { container } = render(
      <EmptyState
        title="No published timetable is available yet."
        description="Check back after the Department Head publishes it."
      />,
    );
    expect(screen.getByText('No published timetable is available yet.')).toHaveClass(
      'empty-state__title',
    );
    expect(screen.getByText('Check back after the Department Head publishes it.')).toHaveClass(
      'empty-state__description',
    );
    const svg = container.querySelector('.empty-state__icon svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('renders an action the user can click', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <EmptyState
        title="No classrooms yet."
        icon="plus"
        action={<Button onClick={onClick}>Add classroom</Button>}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Add classroom' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('omits description and action when not given and supports compact', () => {
    const { container } = render(<EmptyState title="Nothing here." compact />);
    expect(container.firstElementChild).toHaveClass('empty-state', 'empty-state--compact');
    expect(container.querySelector('.empty-state__description')).toBeNull();
    expect(container.querySelector('.empty-state__action')).toBeNull();
  });

  it('skips empty descriptions and supports a custom icon', () => {
    const { container } = render(<EmptyState title="No requests yet." description="" icon="msg" />);
    expect(container.querySelector('.empty-state__description')).toBeNull();
    expect(container.querySelector('.empty-state__icon svg')).toBeInTheDocument();
    // Empty states are not live regions or alerts.
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

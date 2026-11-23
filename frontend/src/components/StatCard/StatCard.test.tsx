import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatCard } from './StatCard';

describe('StatCard', () => {
  it('renders label, value and sub as a description list', () => {
    render(
      <StatCard
        label="Pending approval"
        value={1}
        sub="Class timetable v4 draft"
        icon="clock"
        tone="amber"
      />,
    );
    const term = screen.getByRole('term');
    expect(term).toHaveTextContent('Pending approval');
    const defs = screen.getAllByRole('definition');
    expect(defs[0]).toHaveTextContent('1');
    expect(defs[1]).toHaveTextContent('Class timetable v4 draft');
    // Label comes before the value in reading order.
    expect(term.compareDocumentPosition(defs[0] as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('shows a decorative icon in a toned tile', () => {
    const { container } = render(
      <StatCard label="Unresolved conflicts" value={2} icon="warn" tone="red" />,
    );
    const tile = container.querySelector('.stat__icon');
    expect(tile).toHaveClass('stat__icon--red');
    expect(tile?.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('defaults the icon tone to gray and omits the tile without an icon', () => {
    const { container, rerender } = render(<StatCard label="Rooms" value={6} icon="db" />);
    expect(container.querySelector('.stat__icon')).toHaveClass('stat__icon--gray');
    rerender(<StatCard label="Rooms" value={6} />);
    expect(container.querySelector('.stat__icon')).toBeNull();
    expect(screen.getAllByRole('definition')).toHaveLength(1);
  });

  it('renders the compact layout with label still first in the DOM', () => {
    const { container } = render(
      <StatCard compact label="Students" value={120} sub="ignored" icon="db" />,
    );
    expect(container.firstElementChild).toHaveClass('stat', 'stat--compact');
    expect(screen.getByRole('term')).toHaveTextContent('Students');
    expect(screen.getByRole('definition')).toHaveTextContent('120');
    expect(screen.queryByText('ignored')).toBeNull();
    expect(container.querySelector('.stat__icon')).toBeNull();
  });

  it('accepts text values such as a 24-hour time', () => {
    render(<StatCard label="Next class" value="Mon 08:30" sub="SE-361 · Lab 2" />);
    expect(screen.getByText('Mon 08:30')).toHaveClass('stat__value');
  });

  it('renders a zero value and sub but skips an empty sub', () => {
    const { container, rerender } = render(
      <StatCard label="Unresolved conflicts" value={0} sub={0} />,
    );
    const defs = screen.getAllByRole('definition');
    expect(defs).toHaveLength(2);
    expect(defs[0]).toHaveTextContent('0');
    rerender(<StatCard label="Unresolved conflicts" value={0} sub="" />);
    expect(container.querySelector('.stat__sub')).toBeNull();
  });

  it('is memoised with a readable display name', () => {
    expect(StatCard.displayName).toBe('StatCard');
  });
});

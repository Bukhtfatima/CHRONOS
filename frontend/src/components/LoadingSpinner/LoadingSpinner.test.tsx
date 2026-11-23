import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LoadingSpinner } from './LoadingSpinner';

describe('LoadingSpinner', () => {
  it('is a status region with a visually hidden default label', () => {
    render(<LoadingSpinner />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Loading…');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveClass('spinner--block', 'spinner--md');
    expect(screen.getByText('Loading…')).toHaveClass('sr-only');
  });

  it('can show a custom visible label', () => {
    render(<LoadingSpinner label="Loading timetable…" showLabel />);
    const label = screen.getByText('Loading timetable…');
    expect(label).toHaveClass('spinner__label');
    expect(label).not.toHaveClass('sr-only');
  });

  it('supports inline and size variants', () => {
    render(<LoadingSpinner inline size="sm" />);
    expect(screen.getByRole('status')).toHaveClass('spinner--inline', 'spinner--sm');
  });

  it('hides the decorative ring from assistive technology', () => {
    const { container } = render(<LoadingSpinner size="lg" />);
    expect(container.querySelector('.spinner__ring')).toHaveAttribute('aria-hidden', 'true');
  });
});

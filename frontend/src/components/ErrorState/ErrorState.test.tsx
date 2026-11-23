import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, NETWORK_ERROR_MESSAGE } from '@/api/client';
import { DEFAULT_ERROR_MESSAGE, DEFAULT_ERROR_TITLE, ErrorState } from './ErrorState';

describe('ErrorState', () => {
  it('renders an alert with the default generic text', () => {
    render(<ErrorState />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(DEFAULT_ERROR_TITLE);
    expect(alert).toHaveTextContent(DEFAULT_ERROR_MESSAGE);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('never renders the message of an arbitrary Error', () => {
    const raw = new Error('psycopg2 stack trace');
    raw.stack = 'Traceback (most recent call last): File "db.py", line 42';
    render(<ErrorState error={raw} />);
    const alert = screen.getByRole('alert');
    expect(alert).not.toHaveTextContent('psycopg2');
    expect(alert).not.toHaveTextContent('Traceback');
    expect(alert).toHaveTextContent(DEFAULT_ERROR_MESSAGE);
  });

  it('ignores non-Error values such as raw response bodies', () => {
    render(<ErrorState error={{ detail: 'relation "users" does not exist' }} />);
    expect(screen.getByRole('alert')).not.toHaveTextContent('relation');
    render(<ErrorState error="SELECT * FROM users" />);
    expect(screen.queryByText(/SELECT/)).toBeNull();
  });

  it('shows the user-safe message of an ApiError but not its body', () => {
    const err = new ApiError(403, { detail: 'internal: role check failed at line 9' });
    render(<ErrorState error={err} />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('You do not have permission to do that.');
    expect(alert).not.toHaveTextContent('internal');
  });

  it('falls back to the given message for a generic ApiError', () => {
    render(
      <ErrorState error={new ApiError(500, null)} message="We could not load the timetable." />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('We could not load the timetable.');
  });

  it('uses a custom title and message', () => {
    render(
      <ErrorState
        title="Incorrect email or password."
        message="Please check your details and try again."
      />,
    );
    expect(screen.getByText('Incorrect email or password.')).toHaveClass('error-state__title');
    expect(screen.getByText('Please check your details and try again.')).toBeInTheDocument();
  });

  it('calls onRetry from the Try again button', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<ErrorState onRetry={onRetry} />);
    const button = screen.getByRole('button', { name: 'Try again' });
    await user.click(button);
    expect(onRetry).toHaveBeenCalledTimes(1);
    button.focus();
    await user.keyboard('{Enter}');
    expect(onRetry).toHaveBeenCalledTimes(2);
  });

  it('prefers a specific ApiError message over the message prop', () => {
    render(
      <ErrorState
        error={new ApiError(0, undefined, NETWORK_ERROR_MESSAGE, 'NETWORK')}
        message="We could not load the timetable."
      />,
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    expect(alert).not.toHaveTextContent('We could not load the timetable.');
  });

  it('does not render the message of an Error subclass that is not an ApiError', () => {
    class DbError extends Error {}
    render(<ErrorState error={new DbError('duplicate key value violates unique constraint')} />);
    expect(screen.getByRole('alert')).not.toHaveTextContent('duplicate key');
  });

  it('uses a custom retry label', () => {
    render(<ErrorState onRetry={() => undefined} retryLabel="Reload timetable" />);
    expect(screen.getByRole('button', { name: 'Reload timetable' })).toBeInTheDocument();
  });
});

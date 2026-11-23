import type { ReactNode } from 'react';
import { ApiError, GENERIC_ERROR_MESSAGE } from '@/api/client';
import { cn } from '@/utils/cn';
import { Button } from '../Button/Button';
import { Icon } from '../Icon/Icon';
import './ErrorState.css';

export const DEFAULT_ERROR_TITLE = 'Something went wrong.';
export const DEFAULT_ERROR_MESSAGE =
  'Please try again. If the problem continues, contact your department administrator.';

export interface ErrorStateProps {
  /** Bold first line. Defaults to "Something went wrong." */
  title?: ReactNode;
  /** Generic explanation used when the error has no user-safe message. */
  message?: ReactNode;
  /**
   * The caught error. Only an `ApiError` message is shown (it is always
   * user-safe) and it takes precedence over `message`. Any other error object
   * is ignored so raw server text or stack traces are never rendered.
   */
  error?: unknown;
  /** Shows a small "Try again" button that calls this function. */
  onRetry?: () => void;
  /** Label of the retry button. Defaults to "Try again". */
  retryLabel?: string;
  className?: string;
}

/** Picks the text to show: a specific ApiError message, else the generic one. */
function resolveMessage(error: unknown, fallback: ReactNode): ReactNode {
  if (error instanceof ApiError && error.message && error.message !== GENERIC_ERROR_MESSAGE) {
    return error.message;
  }
  return fallback;
}

/** Red alert box (.alert in docs/chronos.html) for failed loads and actions. */
export function ErrorState({
  title = DEFAULT_ERROR_TITLE,
  message = DEFAULT_ERROR_MESSAGE,
  error,
  onRetry,
  retryLabel = 'Try again',
  className,
}: ErrorStateProps) {
  return (
    <div role="alert" className={cn('error-state', className)}>
      <Icon name="warn" className="error-state__icon" />
      <div className="error-state__body">
        <p className="error-state__title">{title}</p>
        <p className="error-state__message">{resolveMessage(error, message)}</p>
        {onRetry && (
          <Button variant="danger" size="sm" className="error-state__retry" onClick={onRetry}>
            {retryLabel}
          </Button>
        )}
      </div>
    </div>
  );
}

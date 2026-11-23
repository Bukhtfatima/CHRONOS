import { cn } from '@/utils/cn';
import './LoadingSpinner.css';

export type LoadingSpinnerSize = 'sm' | 'md' | 'lg';

export interface LoadingSpinnerProps {
  /** Text announced to screen readers (and shown when `showLabel`). Defaults to "Loading…". */
  label?: string;
  /** Show the label next to the ring instead of hiding it visually. */
  showLabel?: boolean;
  /** Ring size: sm 16px, md 24px (default), lg 36px. */
  size?: LoadingSpinnerSize;
  /**
   * Inline spinner that sits in a line of text. When false (default) the
   * spinner is a centred block with padding, for page or section loading.
   */
  inline?: boolean;
  className?: string;
}

/** Animated ring in the brand colour with a polite live-region label. */
export function LoadingSpinner({
  label = 'Loading…',
  showLabel = false,
  size = 'md',
  inline = false,
  className,
}: LoadingSpinnerProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'spinner',
        inline ? 'spinner--inline' : 'spinner--block',
        `spinner--${size}`,
        className,
      )}
    >
      <span className="spinner__ring" aria-hidden="true" />
      <span className={showLabel ? 'spinner__label' : 'sr-only'}>{label}</span>
    </div>
  );
}

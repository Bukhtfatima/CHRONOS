import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/utils/cn';
import { Icon, type IconName } from '../Icon/Icon';
import './Button.css';

/**
 * Button variants from docs/chronos.html:
 * - secondary: white with border (.btn)
 * - primary:   brand blue (.btn.pri)
 * - success:   green, e.g. Approve / Accept (.btn.green)
 * - danger:    red outline, e.g. Reject (.btn.red)
 * - ghost:     muted grey, e.g. locked "Publish" (.btn.ghost)
 */
export type ButtonVariant = 'primary' | 'secondary' | 'success' | 'danger' | 'ghost';
export type ButtonSize = 'md' | 'sm';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Full width, 44px tall (.btn.full). */
  fullWidth?: boolean;
  /**
   * Shows a spinner, sets aria-busy and ignores clicks. Uses aria-disabled instead of the native
   * `disabled` attribute, so a focused button keeps keyboard focus while its action runs.
   */
  loading?: boolean;
  /** Text shown while loading, e.g. "Signing in…". Defaults to the children. */
  loadingText?: ReactNode;
  /** Icon shown before the label. */
  icon?: IconName;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size = 'md',
    fullWidth = false,
    loading = false,
    loadingText,
    icon,
    type = 'button',
    className,
    disabled,
    children,
    onClick,
    ...rest
  },
  ref,
) {
  const busy = loading && !disabled;
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'btn',
        `btn--${variant}`,
        size === 'sm' && 'btn--sm',
        fullWidth && 'btn--full',
        loading && 'btn--loading',
        className,
      )}
      disabled={disabled}
      aria-disabled={busy || undefined}
      aria-busy={loading || undefined}
      {...rest}
      onClick={(event) => {
        if (loading) {
          event.preventDefault(); // Also stops a form submit.
          return;
        }
        onClick?.(event);
      }}
    >
      {loading ? (
        <span className="btn__spinner" aria-hidden="true" />
      ) : (
        icon && <Icon name={icon} />
      )}
      {loading && loadingText !== undefined ? loadingText : children}
    </button>
  );
});

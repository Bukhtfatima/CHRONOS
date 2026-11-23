import { forwardRef, type InputHTMLAttributes, type MouseEvent, type ReactNode } from 'react';
import { cn } from '@/utils/cn';
import { Icon, type IconName } from '../Icon/Icon';
import { isAriaInvalid } from './ariaInvalid';
import './FormField.css';

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  /** Shows the error style (.err). Defaults to the `aria-invalid` value passed by FormField. */
  invalid?: boolean;
  /** Decorative icon inside the field on the left, e.g. "search". */
  leadingIcon?: IconName;
  /** Element inside the field on the right, e.g. an icon button. */
  trailing?: ReactNode;
  /** Class for the visible box (wrapper). */
  className?: string;
  /** Class for the native <input>. */
  inputClassName?: string;
}

/**
 * Text input styled like .input in the design. Forwards its ref to the native
 * <input>, so it works with react-hook-form's register().
 */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { invalid, leadingIcon, trailing, className, inputClassName, type = 'text', disabled, ...rest },
  ref,
) {
  const isInvalid = invalid ?? isAriaInvalid(rest['aria-invalid']);
  const hasTrailing = trailing !== undefined && trailing !== null && trailing !== false;

  // The visible box is larger than the native input (padding, icon). A press
  // there focuses the input, as a plain text field would.
  function handleBoxMouseDown(event: MouseEvent<HTMLDivElement>) {
    if (disabled || !(event.target instanceof Element)) return;
    if (event.target.closest('input, button, a, select, textarea, label')) return;
    event.preventDefault();
    event.currentTarget.querySelector('input')?.focus();
  }

  return (
    <div
      onMouseDown={handleBoxMouseDown}
      className={cn(
        'input',
        isInvalid && 'input--invalid',
        disabled && 'input--disabled',
        className,
      )}
    >
      {leadingIcon && <Icon name={leadingIcon} className="input__icon" />}
      <input
        ref={ref}
        type={type}
        disabled={disabled}
        className={cn('input__control', inputClassName)}
        {...rest}
        aria-invalid={isInvalid || undefined}
      />
      {hasTrailing && <span className="input__trailing">{trailing}</span>}
    </div>
  );
});

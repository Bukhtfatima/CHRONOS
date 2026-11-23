import { forwardRef, type SelectHTMLAttributes } from 'react';
import { cn } from '@/utils/cn';
import { Icon } from '../Icon/Icon';
import { isAriaInvalid } from '../FormField/ariaInvalid';
import './Select.css';

/** One option of a Select. */
export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'children'> {
  /** Options to show, in order. */
  options: readonly SelectOption[];
  /** Text of a disabled, empty first option, e.g. "Select a room". */
  placeholder?: string;
  /** Shows the error style (.err). Defaults to the `aria-invalid` value passed by FormField. */
  invalid?: boolean;
  /** Class for the visible box (wrapper). */
  className?: string;
  /** Class for the native <select>. */
  selectClassName?: string;
}

/**
 * Native <select> styled like .input.chev in the design. Forwards its ref to the
 * native element, so it works with react-hook-form's register().
 */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    options,
    placeholder,
    invalid,
    className,
    selectClassName,
    disabled,
    value,
    defaultValue,
    multiple,
    ...rest
  },
  ref,
) {
  const isInvalid = invalid ?? isAriaInvalid(rest['aria-invalid']);
  // Without a default the browser would pick the first enabled option,
  // so start on the placeholder when the caller gives no value.
  const initialValue =
    placeholder !== undefined && value === undefined && defaultValue === undefined && !multiple
      ? ''
      : defaultValue;

  return (
    <div
      className={cn(
        'select',
        isInvalid && 'select--invalid',
        disabled && 'select--disabled',
        multiple && 'select--multiple',
        className,
      )}
    >
      <select
        ref={ref}
        className={cn('select__control', selectClassName)}
        disabled={disabled}
        multiple={multiple}
        {...(value !== undefined ? { value } : { defaultValue: initialValue })}
        {...rest}
        aria-invalid={isInvalid || undefined}
      >
        {placeholder !== undefined && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
      {!multiple && <Icon name="chevronDown" className="select__chev" />}
    </div>
  );
});

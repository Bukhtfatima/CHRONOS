import { forwardRef, useId, useState } from 'react';
import { Icon } from '../Icon/Icon';
import { Input, type InputProps } from './Input';
import './FormField.css';

export interface PasswordInputProps extends Omit<InputProps, 'type' | 'trailing'> {
  /**
   * Accessible name of the toggle. It stays the same in both states; `aria-pressed`
   * tells screen readers whether the password is currently shown.
   */
  showLabel?: string;
}

/**
 * Password input with an eye button inside the field (login design).
 * The slashed eye is shown while the password is hidden, as in the design.
 */
export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  function PasswordInput(
    { showLabel = 'Show password', autoComplete = 'current-password', disabled, id, ...rest },
    ref,
  ) {
    const [visible, setVisible] = useState(false);
    const generatedId = useId();
    // The toggle's aria-controls needs an id even when used without FormField.
    const inputId = id ?? `password-${generatedId}`;
    return (
      <Input
        ref={ref}
        {...rest}
        id={inputId}
        type={visible ? 'text' : 'password'}
        autoComplete={autoComplete}
        autoCapitalize="none"
        spellCheck={false}
        disabled={disabled}
        trailing={
          <button
            type="button"
            className="input__toggle"
            aria-label={showLabel}
            aria-pressed={visible}
            aria-controls={inputId}
            disabled={disabled}
            onClick={() => setVisible((v) => !v)}
          >
            <Icon name={visible ? 'eye' : 'eyeOff'} />
          </button>
        }
      />
    );
  },
);

import { useId } from 'react';
import { cn } from '@/utils/cn';
import './SegmentedControl.css';

export interface SegmentedOption<V extends string> {
  value: V;
  label: string;
  disabled?: boolean;
}

export interface SegmentedControlProps<V extends string> {
  /** Accessible group name, e.g. "Timetable type". Link a visible label with `labelledBy`. */
  label?: string;
  /** id of a visible label element (preferred over `label`). */
  labelledBy?: string;
  options: readonly SegmentedOption<V>[];
  value: V;
  onChange: (value: V) => void;
  /** Form field name for the radio inputs. Generated when omitted. */
  name?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Two-or-more option toggle (.seg in docs/chronos.html), e.g. "Regular class | Examination".
 * Built from native radio inputs, so arrow keys, Tab and screen readers work out of the box.
 */
export function SegmentedControl<V extends string>({
  label,
  labelledBy,
  options,
  value,
  onChange,
  name,
  disabled = false,
  className,
}: SegmentedControlProps<V>) {
  const generated = useId();
  const groupName = name ?? `seg-${generated}`;
  return (
    <div
      role="radiogroup"
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      aria-disabled={disabled || undefined}
      className={cn('seg', className)}
    >
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <label
            key={option.value}
            className={cn('seg__option', checked && 'seg__option--on')}
            data-disabled={disabled || option.disabled || undefined}
          >
            <input
              type="radio"
              className="seg__input"
              name={groupName}
              value={option.value}
              checked={checked}
              disabled={disabled || option.disabled}
              onChange={() => onChange(option.value)}
            />
            <span className="seg__text">{option.label}</span>
          </label>
        );
      })}
    </div>
  );
}

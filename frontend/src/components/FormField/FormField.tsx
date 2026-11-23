import { useId, type ReactNode } from 'react';
import { cn } from '@/utils/cn';
import './FormField.css';

/** Props that FormField passes to its control. Spread them onto Input, TextArea, Select, … */
export interface FormFieldControlProps {
  id: string;
  'aria-describedby': string | undefined;
  'aria-invalid': true | undefined;
  'aria-required': true | undefined;
}

export interface FormFieldProps {
  /** Visible label text (label.f in the design). */
  label: ReactNode;
  /**
   * Render prop that receives the id / aria props for the control, e.g.
   * `{(field) => <Input {...field} {...register('email')} />}`.
   */
  children: (field: FormFieldControlProps) => ReactNode;
  /** Validation message shown under the control in red. Must be a user-safe message. */
  error?: string;
  /** Helper text shown under the control in muted text. */
  hint?: ReactNode;
  /**
   * Muted, normal-weight text after the label, e.g. "(required to reject)".
   * Overrides the text added by `optional`.
   */
  labelNote?: ReactNode;
  /** Adds "(optional)" after the label. */
  optional?: boolean;
  /** Marks the control as required for assistive technology (aria-required). */
  required?: boolean;
  /** Keeps the label for screen readers only, e.g. for search boxes. */
  labelHidden?: boolean;
  /** Control id. Generated with useId when omitted. */
  id?: string;
  /** Extra class on the wrapper. */
  className?: string;
}

/**
 * Label + control + error/hint wrapper. Wires up `id`, `aria-describedby`,
 * `aria-invalid` and `aria-required` for the single control it renders.
 */
export function FormField({
  label,
  children,
  error,
  hint,
  labelNote,
  optional = false,
  required = false,
  labelHidden = false,
  id,
  className,
}: FormFieldProps) {
  const generatedId = useId();
  const controlId = id ?? `field-${generatedId}`;
  const errorId = `${controlId}-error`;
  const hintId = `${controlId}-hint`;
  const hasError = Boolean(error);
  const hasHint = hint !== undefined && hint !== null && hint !== false && hint !== '';
  const note = labelNote ?? (optional ? '(optional)' : undefined);

  const describedBy =
    [hasError ? errorId : null, hasHint ? hintId : null].filter(Boolean).join(' ') || undefined;

  const field: FormFieldControlProps = {
    id: controlId,
    'aria-describedby': describedBy,
    'aria-invalid': hasError || undefined,
    'aria-required': required || undefined,
  };

  return (
    <div className={cn('field', className)}>
      <label htmlFor={controlId} className={cn('field__label', labelHidden && 'sr-only')}>
        {label}
        {note !== undefined && <span className="field__note"> {note}</span>}
      </label>
      {children(field)}
      {hasError && (
        <p id={errorId} className="field__error" role="alert">
          {error}
        </p>
      )}
      {hasHint && (
        <p id={hintId} className="field__hint">
          {hint}
        </p>
      )}
    </div>
  );
}

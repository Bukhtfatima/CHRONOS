import { forwardRef, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/utils/cn';
import { isAriaInvalid } from './ariaInvalid';
import './FormField.css';

export interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  /** Shows the error style. Defaults to the `aria-invalid` value passed by FormField. */
  invalid?: boolean;
}

/** Multi-line input styled like .input.ta (min 70px tall, vertical resize). */
export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextArea(
  { invalid, className, ...rest },
  ref,
) {
  const isInvalid = invalid ?? isAriaInvalid(rest['aria-invalid']);
  return (
    <textarea
      ref={ref}
      className={cn('textarea', isInvalid && 'textarea--invalid', className)}
      {...rest}
      aria-invalid={isInvalid || undefined}
    />
  );
});

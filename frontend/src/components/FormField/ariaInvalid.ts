import type { AriaAttributes } from 'react';

/** True when an `aria-invalid` value means "this control has an error". */
export function isAriaInvalid(value: AriaAttributes['aria-invalid']): boolean {
  return value === true || value === 'true' || value === 'grammar' || value === 'spelling';
}

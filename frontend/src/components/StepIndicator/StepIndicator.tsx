import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';
import './StepIndicator.css';

export type StepState = 'done' | 'current' | 'upcoming';

export interface Step {
  title: string;
  description?: ReactNode;
  state: StepState;
}

export interface StepIndicatorProps {
  steps: readonly Step[];
  /** Accessible name of the list, e.g. "Approval progress". */
  label: string;
  className?: string;
}

const STATE_TEXT: Record<StepState, string> = {
  done: 'completed',
  current: 'current step',
  upcoming: 'not started',
};

/**
 * Numbered progress steps (.steps / .step in docs/chronos.html):
 * done = green, current = brand blue, upcoming = white with a grey ring.
 */
export function StepIndicator({ steps, label, className }: StepIndicatorProps) {
  return (
    <ol className={cn('steps', className)} aria-label={label}>
      {steps.map((step, index) => (
        <li
          key={step.title}
          className={cn('step', `step--${step.state}`)}
          aria-current={step.state === 'current' ? 'step' : undefined}
        >
          <span className="step__number" aria-hidden="true">
            {index + 1}
          </span>
          <span className="step__body">
            <b className="step__title">{step.title}</b>
            <span className="sr-only">, {STATE_TEXT[step.state]}</span>
            {step.description !== undefined && (
              <span className="step__description">{step.description}</span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/utils/cn';
import type { CorrectionStatus, ImportStatus, TimetableStatus } from '@/types';
import {
  CORRECTION_STATUS_LABELS,
  IMPORT_STATUS_LABELS,
  TIMETABLE_STATUS_LABELS,
} from '@/utils/labels';
import './Pill.css';

/** Colour tones from docs/chronos.html (.p-amber, .p-green, .p-red, .p-blue, .p-gray). */
export type PillTone = 'amber' | 'green' | 'red' | 'blue' | 'gray' | 'dark';

export interface PillProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: PillTone;
  children: ReactNode;
}

/** Small rounded status label. Also exported as `Badge`. */
export function Pill({ tone = 'gray', className, children, ...rest }: PillProps) {
  return (
    <span className={cn('pill', `pill--${tone}`, className)} {...rest}>
      {children}
    </span>
  );
}

export const Badge = Pill;

const TIMETABLE_STATUS_TONES: Record<TimetableStatus, PillTone> = {
  DRAFT: 'amber',
  PENDING_APPROVAL: 'amber',
  APPROVED: 'blue',
  REJECTED: 'red',
  PUBLISHED: 'green',
};

const CORRECTION_STATUS_TONES: Record<CorrectionStatus, PillTone> = {
  PENDING: 'amber',
  ACCEPTED: 'green',
  REJECTED: 'red',
};

const IMPORT_STATUS_TONES: Record<ImportStatus, PillTone> = {
  COMPLETED: 'green',
  NEEDS_FIXES: 'amber',
  REJECTED: 'red',
};

/** Pill with the correct colour and label for a timetable status. */
export function TimetableStatusPill({ status }: { status: TimetableStatus }) {
  return <Pill tone={TIMETABLE_STATUS_TONES[status]}>{TIMETABLE_STATUS_LABELS[status]}</Pill>;
}

/** Pill with the correct colour and label for a correction request status. */
export function CorrectionStatusPill({ status }: { status: CorrectionStatus }) {
  return <Pill tone={CORRECTION_STATUS_TONES[status]}>{CORRECTION_STATUS_LABELS[status]}</Pill>;
}

/** Pill with the correct colour and label for an Excel import status. */
export function ImportStatusPill({ status }: { status: ImportStatus }) {
  return <Pill tone={IMPORT_STATUS_TONES[status]}>{IMPORT_STATUS_LABELS[status]}</Pill>;
}

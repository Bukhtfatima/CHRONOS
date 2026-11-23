import { z } from 'zod';
import { CORRECTION_CHANGE_TYPES } from '@/types';

/** Minimum reason length; the API rejects shorter descriptions too. */
export const MIN_CORRECTION_REASON_LENGTH = 10;

/** Correction request form (FR-61): entry, what needs to change, reason (required). */
export const correctionRequestSchema = z.object({
  entry_id: z.string().min(1, 'Choose the timetable entry.'),
  change_type: z.enum(CORRECTION_CHANGE_TYPES, { message: 'Choose what needs to change.' }),
  description: z
    .string()
    .trim()
    .min(1, 'Tell the Department Head why this change is needed.')
    .min(
      MIN_CORRECTION_REASON_LENGTH,
      `Write at least ${MIN_CORRECTION_REASON_LENGTH} characters so the reason is clear.`,
    )
    .max(1000, 'Keep the reason under 1000 characters.'),
});

export type CorrectionRequestFormValues = z.input<typeof correctionRequestSchema>;

import { z } from 'zod';
import { TIMETABLE_TYPES, type GenerateTimetableRequest, type IsoDate } from '@/types';
import { isDateAfter, parseIsoDate, toIsoDate } from '@/utils/date';

/** Semesters a department can schedule ("Semester 1" … "Semester 8"). */
export const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export const DEFAULT_SEMESTER = 6;

/** Examination lengths the Department Head can choose (FR-25), in minutes. */
export const EXAM_DURATIONS = [90, 120, 180] as const;
export const DEFAULT_EXAM_DURATION = 180;

export const END_DATE_AFTER_START_MESSAGE = 'End date must be after the start date.';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real calendar date in "YYYY-MM-DD" form (rejects e.g. 2026-02-31). */
export function isValidIsoDate(value: string): boolean {
  return ISO_DATE_PATTERN.test(value) && toIsoDate(parseIsoDate(value)) === value;
}

const isoDateField = (requiredMessage: string) =>
  z
    .string()
    .trim()
    .min(1, requiredMessage)
    .refine(isValidIsoDate, { message: 'Enter a valid date.', abort: true });

/**
 * Generate Timetable settings (FR-30 – FR-34). Values stay strings because they come from
 * native selects and date inputs; `toGenerateRequest` converts them for the API.
 * The server validates the request again.
 */
export const generateSchema = z
  .object({
    timetable_type: z.enum(TIMETABLE_TYPES),
    department_id: z.string().regex(/^\d+$/, 'Choose a department.'),
    semester: z.string().refine((value) => SEMESTERS.some((s) => String(s) === value), {
      message: 'Choose a semester.',
    }),
    start_date: isoDateField('Enter a start date.'),
    end_date: isoDateField('Enter an end date.'),
    /** Length of every paper in minutes; only sent for examination timetables (FR-25). */
    exam_duration: z.string().refine((value) => EXAM_DURATIONS.some((d) => String(d) === value), {
      message: 'Choose an exam duration.',
    }),
  })
  .refine(
    (values) =>
      !isValidIsoDate(values.start_date) ||
      !isValidIsoDate(values.end_date) ||
      isDateAfter(values.end_date, values.start_date),
    { path: ['end_date'], message: END_DATE_AFTER_START_MESSAGE },
  );

export type GenerateFormValues = z.infer<typeof generateSchema>;

/**
 * Body of POST /timetables/generate as sent by the settings form. Examination timetables
 * add the length of each paper, so the engine schedules exam-length slots (FR-25).
 */
export type GenerateRequest = GenerateTimetableRequest & { exam_duration_minutes?: number };

export function toGenerateRequest(values: GenerateFormValues): GenerateRequest {
  return {
    timetable_type: values.timetable_type,
    department_id: Number(values.department_id),
    semester: Number(values.semester),
    start_date: values.start_date,
    end_date: values.end_date,
    ...(values.timetable_type === 'EXAMINATION'
      ? { exam_duration_minutes: Number(values.exam_duration) }
      : {}),
  };
}

export interface DateRange {
  start_date: IsoDate;
  end_date: IsoDate;
}

import { ApiError, GENERIC_ERROR_MESSAGE } from '@/api/client';

/**
 * A user-safe message for any caught error (toasts, inline alerts).
 * ApiError messages are generic by construction; anything else becomes the generic text,
 * so raw server errors and stack traces are never shown (project security rule).
 */
export function errorMessage(error: unknown, fallback: string = GENERIC_ERROR_MESSAGE): string {
  return error instanceof ApiError ? error.message : fallback;
}

/** Messages for status codes that need wording specific to an action. */
export function actionErrorMessage(
  error: unknown,
  byStatus: Partial<Record<number, string>>,
  fallback?: string,
): string {
  if (error instanceof ApiError) return byStatus[error.status] ?? error.message;
  return fallback ?? GENERIC_ERROR_MESSAGE;
}

/**
 * Conflict descriptions the server sent with a 409 (e.g. a refused timetable edit). These are
 * scheduling messages written by the backend ("Room 112 is booked for SE-361 …"), never raw
 * errors. They are rendered as plain text.
 */
export function serverConflicts(error: unknown): string[] {
  if (!(error instanceof ApiError) || error.status !== 409) return [];
  const conflicts = (error.body as { conflicts?: unknown } | undefined)?.conflicts;
  if (!Array.isArray(conflicts)) return [];
  return conflicts
    .map((c) => (c as { description?: unknown })?.description)
    .filter((d): d is string => typeof d === 'string' && d.length > 0 && d.length <= 300);
}

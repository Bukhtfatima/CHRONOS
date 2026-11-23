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

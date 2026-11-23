import { createContext } from 'react';

export type ToastTone = 'success' | 'error' | 'info';

/** What callers pass to toast.show(). */
export interface ToastOptions {
  tone: ToastTone;
  /** Bold first line. Must be a user-safe message (never a raw server error). */
  title: string;
  /** Optional second line. */
  message?: string;
  /**
   * Auto-dismiss delay in ms. Defaults to 5000 (8000 for errors).
   * Use 0 to keep the toast until the user dismisses it.
   */
  durationMs?: number;
}

/** A toast currently on screen. */
export interface ToastItem extends ToastOptions {
  id: string;
}

export interface ToastApi {
  /** Shows a toast and returns its id. */
  show: (options: ToastOptions) => string;
  /** Removes a toast by id. Unknown ids are ignored. */
  dismiss: (id: string) => void;
}

export const DEFAULT_TOAST_DURATION_MS = 5000;
export const DEFAULT_ERROR_TOAST_DURATION_MS = 8000;

export const ToastContext = createContext<ToastApi | null>(null);

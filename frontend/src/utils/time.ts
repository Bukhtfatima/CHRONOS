import type { Time24 } from '@/types';

const TIME_24_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** True when the value is a valid 24-hour "HH:MM" time. */
export function isTime24(value: string): value is Time24 {
  return TIME_24_PATTERN.test(value);
}

/** Converts "HH:MM" to minutes after midnight. Returns NaN for invalid input. */
export function toMinutes(time: Time24): number {
  const match = TIME_24_PATTERN.exec(time);
  if (!match) return Number.NaN;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Formats a time range in 24-hour form with an en dash, as in the designs:
 * formatTimeRange("08:30", "10:00") -> "08:30 – 10:00".
 */
export function formatTimeRange(start: Time24, end: Time24): string {
  return `${start} – ${end}`;
}

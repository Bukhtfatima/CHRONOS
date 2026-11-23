import { z } from 'zod';
import type { TimeSlot } from '@/components/TimetableGrid/timetableGridUtils';
import type { Availability, AvailabilitySlotInput, Weekday } from '@/types';
import { toMinutes } from '@/utils/time';

/** Identifies one cell of the availability grid, e.g. "MONDAY-08:30". */
export type SlotKey = `${Weekday}-${string}`;

/** The set of slots the teacher marked as available. */
export type AvailableSlots = ReadonlySet<SlotKey>;

/** Shown when the teacher tries to submit a grid with every slot busy. */
export const NO_AVAILABLE_SLOT_MESSAGE = 'Mark at least one slot as available.';

export function slotKey(day: Weekday, slot: TimeSlot): SlotKey {
  return `${day}-${slot.start}`;
}

/** True when an availability row of that day covers the whole slot. */
export function isSlotCovered(
  rows: readonly Pick<Availability, 'day' | 'start_time' | 'end_time'>[],
  day: Weekday,
  slot: TimeSlot,
): boolean {
  const start = toMinutes(slot.start);
  const end = toMinutes(slot.end);
  return rows.some(
    (row) =>
      row.day === day && toMinutes(row.start_time) <= start && toMinutes(row.end_time) >= end,
  );
}

/** Builds the grid state from the teacher's saved availability rows. */
export function buildAvailableSlots(
  rows: readonly Pick<Availability, 'day' | 'start_time' | 'end_time'>[],
  days: readonly Weekday[],
  slots: readonly TimeSlot[],
): AvailableSlots {
  const available = new Set<SlotKey>();
  for (const day of days) {
    for (const slot of slots) {
      if (isSlotCovered(rows, day, slot)) available.add(slotKey(day, slot));
    }
  }
  return available;
}

/** Switches one slot between available and busy. Returns a new set. */
export function toggleSlot(available: AvailableSlots, key: SlotKey): AvailableSlots {
  const next = new Set(available);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

/** Number of available slots that are part of the grid. */
export function countAvailable(
  available: AvailableSlots,
  days: readonly Weekday[],
  slots: readonly TimeSlot[],
): number {
  let count = 0;
  for (const day of days) {
    for (const slot of slots) {
      if (available.has(slotKey(day, slot))) count += 1;
    }
  }
  return count;
}

/** True when both sets hold exactly the same slots. */
export function sameSlots(a: AvailableSlots, b: AvailableSlots): boolean {
  if (a.size !== b.size) return false;
  for (const key of a) {
    if (!b.has(key)) return false;
  }
  return true;
}

/** Every available slot as a PUT /availability slot, in day and time order. */
export function serializeAvailability(
  available: AvailableSlots,
  days: readonly Weekday[],
  slots: readonly TimeSlot[],
): AvailabilitySlotInput[] {
  const result: AvailabilitySlotInput[] = [];
  for (const day of days) {
    for (const slot of slots) {
      if (available.has(slotKey(day, slot))) {
        result.push({ day, start_time: slot.start, end_time: slot.end });
      }
    }
  }
  return result;
}

/** Client-side check before submitting (FR-60); the server validates again. */
export const availabilitySubmissionSchema = z
  .array(
    z.object({
      day: z.string().min(1),
      start_time: z.string().regex(/^\d{2}:\d{2}$/),
      end_time: z.string().regex(/^\d{2}:\d{2}$/),
    }),
  )
  .min(1, NO_AVAILABLE_SLOT_MESSAGE);

export interface GridPosition {
  row: number;
  col: number;
}

/**
 * Next focused cell for a key press in the grid (arrow keys, Home/End, Ctrl+Home/End).
 * Returns null for keys the grid does not handle. Movement stops at the edges.
 */
export function nextGridPosition(
  position: GridPosition,
  key: string,
  rows: number,
  cols: number,
  ctrlKey = false,
): GridPosition | null {
  const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max - 1);
  const { row, col } = position;
  switch (key) {
    case 'ArrowRight':
      return { row, col: clamp(col + 1, cols) };
    case 'ArrowLeft':
      return { row, col: clamp(col - 1, cols) };
    case 'ArrowDown':
      return { row: clamp(row + 1, rows), col };
    case 'ArrowUp':
      return { row: clamp(row - 1, rows), col };
    case 'Home':
      return ctrlKey ? { row: 0, col: 0 } : { row, col: 0 };
    case 'End':
      return ctrlKey ? { row: rows - 1, col: cols - 1 } : { row, col: cols - 1 };
    default:
      return null;
  }
}

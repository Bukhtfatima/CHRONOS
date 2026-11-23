import { describe, expect, it } from 'vitest';
import { DEFAULT_DAYS, DEFAULT_TIME_SLOTS } from '@/components/TimetableGrid/timetableGridUtils';
import type { Weekday } from '@/types';
import {
  NO_AVAILABLE_SLOT_MESSAGE,
  availabilitySubmissionSchema,
  buildAvailableSlots,
  countAvailable,
  isSlotCovered,
  nextGridPosition,
  sameSlots,
  serializeAvailability,
  slotKey,
  toggleSlot,
} from './availabilitySlots';

const DAYS = DEFAULT_DAYS;
const SLOTS = DEFAULT_TIME_SLOTS;
const [S1, S2, S3, S4] = SLOTS as [
  (typeof SLOTS)[number],
  (typeof SLOTS)[number],
  (typeof SLOTS)[number],
  (typeof SLOTS)[number],
];

const row = (day: Weekday, start_time: string, end_time: string) => ({ day, start_time, end_time });

/** Every slot of the week except Thursday 12:00 and 13:30 (Dr. Rabia Abro in the mock). */
const RABIA_ROWS = DAYS.flatMap((day) =>
  SLOTS.filter((s) => !(day === 'THURSDAY' && (s.start === '12:00' || s.start === '13:30'))).map(
    (s) => row(day, s.start, s.end),
  ),
);

describe('isSlotCovered', () => {
  it('needs a row of the same day that covers the whole slot', () => {
    expect(isSlotCovered([row('MONDAY', '08:30', '10:00')], 'MONDAY', S1)).toBe(true);
    expect(isSlotCovered([row('MONDAY', '08:00', '11:30')], 'MONDAY', S2)).toBe(true);
    expect(isSlotCovered([row('MONDAY', '09:00', '10:00')], 'MONDAY', S1)).toBe(false);
    expect(isSlotCovered([row('MONDAY', '08:30', '09:45')], 'MONDAY', S1)).toBe(false);
    expect(isSlotCovered([row('TUESDAY', '08:30', '10:00')], 'MONDAY', S1)).toBe(false);
    expect(isSlotCovered([], 'MONDAY', S1)).toBe(false);
  });
});

describe('buildAvailableSlots / countAvailable', () => {
  it('marks 18 of 20 slots available for the mock teacher', () => {
    const available = buildAvailableSlots(RABIA_ROWS, DAYS, SLOTS);
    expect(countAvailable(available, DAYS, SLOTS)).toBe(18);
    expect(available.has(slotKey('THURSDAY', S3))).toBe(false);
    expect(available.has(slotKey('THURSDAY', S4))).toBe(false);
    expect(available.has(slotKey('THURSDAY', S1))).toBe(true);
  });

  it('lets one long row cover several slots', () => {
    const available = buildAvailableSlots([row('FRIDAY', '08:30', '15:00')], DAYS, SLOTS);
    expect(countAvailable(available, DAYS, SLOTS)).toBe(4);
  });

  it('ignores slots outside the grid when counting', () => {
    const available = new Set([slotKey('SATURDAY', S1), slotKey('MONDAY', S1)]);
    expect(countAvailable(available, DAYS, SLOTS)).toBe(1);
  });
});

describe('toggleSlot / sameSlots', () => {
  it('switches a slot and returns a new set', () => {
    const start = buildAvailableSlots(RABIA_ROWS, DAYS, SLOTS);
    const key = slotKey('MONDAY', S1);
    const busy = toggleSlot(start, key);
    expect(busy).not.toBe(start);
    expect(busy.has(key)).toBe(false);
    expect(start.has(key)).toBe(true);
    expect(sameSlots(start, busy)).toBe(false);
    expect(sameSlots(start, toggleSlot(busy, key))).toBe(true);
  });

  it('compares content, not order', () => {
    const a = new Set([slotKey('MONDAY', S1), slotKey('FRIDAY', S2)]);
    const b = new Set([slotKey('FRIDAY', S2), slotKey('MONDAY', S1)]);
    expect(sameSlots(a, b)).toBe(true);
    expect(sameSlots(a, new Set([slotKey('MONDAY', S1)]))).toBe(false);
  });
});

describe('serializeAvailability', () => {
  it('sends every available slot in day and time order', () => {
    const available = new Set([
      slotKey('FRIDAY', S4),
      slotKey('MONDAY', S2),
      slotKey('MONDAY', S1),
    ]);
    expect(serializeAvailability(available, DAYS, SLOTS)).toEqual([
      { day: 'MONDAY', start_time: '08:30', end_time: '10:00' },
      { day: 'MONDAY', start_time: '10:00', end_time: '11:30' },
      { day: 'FRIDAY', start_time: '13:30', end_time: '15:00' },
    ]);
  });

  it('round-trips with buildAvailableSlots', () => {
    const available = buildAvailableSlots(RABIA_ROWS, DAYS, SLOTS);
    const slots = serializeAvailability(available, DAYS, SLOTS);
    expect(slots).toHaveLength(18);
    expect(sameSlots(buildAvailableSlots(slots, DAYS, SLOTS), available)).toBe(true);
  });
});

describe('availabilitySubmissionSchema', () => {
  it('needs at least one available slot', () => {
    const result = availabilitySubmissionSchema.safeParse([]);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(NO_AVAILABLE_SLOT_MESSAGE);
    expect(
      availabilitySubmissionSchema.safeParse([
        { day: 'MONDAY', start_time: '08:30', end_time: '10:00' },
      ]).success,
    ).toBe(true);
  });
});

describe('nextGridPosition', () => {
  const at = { row: 1, col: 2 };

  it('moves with the arrow keys and stops at the edges', () => {
    expect(nextGridPosition(at, 'ArrowRight', 4, 5)).toEqual({ row: 1, col: 3 });
    expect(nextGridPosition(at, 'ArrowLeft', 4, 5)).toEqual({ row: 1, col: 1 });
    expect(nextGridPosition(at, 'ArrowDown', 4, 5)).toEqual({ row: 2, col: 2 });
    expect(nextGridPosition(at, 'ArrowUp', 4, 5)).toEqual({ row: 0, col: 2 });
    expect(nextGridPosition({ row: 0, col: 4 }, 'ArrowRight', 4, 5)).toEqual({ row: 0, col: 4 });
    expect(nextGridPosition({ row: 0, col: 0 }, 'ArrowUp', 4, 5)).toEqual({ row: 0, col: 0 });
    expect(nextGridPosition({ row: 3, col: 0 }, 'ArrowDown', 4, 5)).toEqual({ row: 3, col: 0 });
  });

  it('supports Home / End and Ctrl+Home / Ctrl+End', () => {
    expect(nextGridPosition(at, 'Home', 4, 5)).toEqual({ row: 1, col: 0 });
    expect(nextGridPosition(at, 'End', 4, 5)).toEqual({ row: 1, col: 4 });
    expect(nextGridPosition(at, 'Home', 4, 5, true)).toEqual({ row: 0, col: 0 });
    expect(nextGridPosition(at, 'End', 4, 5, true)).toEqual({ row: 3, col: 4 });
  });

  it('ignores other keys', () => {
    expect(nextGridPosition(at, 'Enter', 4, 5)).toBeNull();
    expect(nextGridPosition(at, ' ', 4, 5)).toBeNull();
  });
});

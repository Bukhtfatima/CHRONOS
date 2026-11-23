import { memo, useCallback, useRef, useState, type KeyboardEvent } from 'react';
import type { TimeSlot } from '@/components/TimetableGrid/timetableGridUtils';
import type { Weekday } from '@/types';
import { cn } from '@/utils/cn';
import { WEEKDAY_LABELS } from '@/utils/labels';
import { formatTimeRange } from '@/utils/time';
import {
  nextGridPosition,
  slotKey,
  type AvailableSlots,
  type GridPosition,
  type SlotKey,
} from './availabilitySlots';

export interface AvailabilityGridProps {
  days: readonly Weekday[];
  slots: readonly TimeSlot[];
  available: AvailableSlots;
  onToggle: (key: SlotKey) => void;
  /** Accessible name of the grid. */
  label: string;
  disabled?: boolean;
}

/**
 * Clickable 5 × 4 availability grid (availability() in docs/chronos.html). Each cell is a
 * toggle button (aria-pressed = available). Arrow keys, Home and End move between cells;
 * only one cell is in the tab order (roving tabindex).
 */
export const AvailabilityGrid = memo(function AvailabilityGrid({
  days,
  slots,
  available,
  onToggle,
  label,
  disabled = false,
}: AvailabilityGridProps) {
  const [focus, setFocus] = useState<GridPosition>({ row: 0, col: 0 });
  const cells = useRef<(HTMLButtonElement | null)[]>([]);
  const cols = days.length;

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>, position: GridPosition) => {
      // Leave browser and screen reader shortcuts (Alt+Left = back, etc.) alone.
      if (event.altKey || event.metaKey || event.shiftKey) return;
      const next = nextGridPosition(position, event.key, slots.length, cols, event.ctrlKey);
      if (!next) return;
      event.preventDefault();
      setFocus(next);
      cells.current[next.row * cols + next.col]?.focus();
    },
    [slots.length, cols],
  );

  return (
    <div role="grid" aria-label={label} className="avail-grid">
      <div role="row" className="avail-grid__row">
        <div role="columnheader" className="avail-grid__corner">
          <span className="sr-only">Time</span>
        </div>
        {days.map((day) => (
          <div key={day} role="columnheader" className="avail-grid__day">
            {WEEKDAY_LABELS[day]}
          </div>
        ))}
      </div>
      {slots.map((slot, row) => {
        const range = formatTimeRange(slot.start, slot.end);
        return (
          <div key={slot.start} role="row" className="avail-grid__row">
            <div role="rowheader" className="avail-grid__time">
              {range}
            </div>
            {days.map((day, col) => {
              const key = slotKey(day, slot);
              const isAvailable = available.has(key);
              const statusText = isAvailable ? 'Available' : 'Busy';
              const isFocusTarget = focus.row === row && focus.col === col;
              return (
                <div key={day} role="gridcell" className="avail-grid__cell">
                  <button
                    ref={(node) => {
                      cells.current[row * cols + col] = node;
                    }}
                    type="button"
                    className={cn('av-slot', isAvailable ? 'av-slot--yes' : 'av-slot--no')}
                    aria-label={`${WEEKDAY_LABELS[day]} ${range}, ${statusText}`}
                    aria-pressed={isAvailable}
                    tabIndex={isFocusTarget ? 0 : -1}
                    disabled={disabled}
                    onClick={() => onToggle(key)}
                    onFocus={() => {
                      if (!isFocusTarget) setFocus({ row, col });
                    }}
                    onKeyDown={(event) => handleKeyDown(event, { row, col })}
                  >
                    {statusText}
                  </button>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
});

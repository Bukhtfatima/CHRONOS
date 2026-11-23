import { memo, useCallback, useLayoutEffect, useMemo, useRef, type CSSProperties } from 'react';
import type { TimetableEntry, Weekday } from '@/types';
import { cn } from '@/utils/cn';
import { WEEKDAY_LABELS } from '@/utils/labels';
import { formatTimeRange } from '@/utils/time';
import {
  DEFAULT_BREAKS,
  DEFAULT_DAYS,
  DEFAULT_TIME_SLOTS,
  breakText,
  buildGridRows,
  buildSlotLookup,
  deriveCourseColorIndex,
  getCourseColor,
  slotAccessibleName,
  slotKey,
  type TimeSlot,
  type TimetableBreak,
} from './timetableGridUtils';
import './TimetableGrid.css';

export interface TimetableGridProps {
  /** Entries to place on the grid, matched by `day` and `start_time` == a slot start. */
  entries: readonly TimetableEntry[];
  /** Columns. Defaults to Monday – Friday. */
  days?: readonly Weekday[];
  /** Teaching periods (rows). Defaults to the four periods in the design. */
  timeSlots?: readonly TimeSlot[];
  /** Break rows. Defaults to "11:30 – 12:00 · Break" after the second period. */
  breaks?: readonly TimetableBreak[];
  /** Shows the teacher name under the course title. */
  showTeacher?: boolean;
  /** Text in empty slots. Defaults to "Free"; `false` leaves empty slots blank (My Timetable). */
  freeLabel?: string | false;
  /** When given, entries for other courses are shown as free slots (teacher "only my courses"). */
  highlightCourseCodes?: readonly string[];
  /** entry_id of the selected entry (outlined). */
  selectedEntryId?: number | null;
  /** Makes entries buttons (with aria-pressed) and reports the chosen entry. */
  onSelectEntry?: (entry: TimetableEntry) => void;
  /** Colour (1–6) per course code. Derived from the sorted course codes when omitted. */
  courseColorIndex?: Readonly<Record<string, number>>;
  /** Accessible name of the grid, e.g. "Class timetable, Semester 6". */
  caption?: string;
  /** Extra class on the scroll wrapper. */
  className?: string;
}

interface TimetableCellProps {
  day: Weekday;
  slot: TimeSlot;
  entry: TimetableEntry | undefined;
  selected: boolean;
  showTeacher: boolean;
  /** Visible text for a free slot ('' for blank). */
  freeText: string;
  /** Spoken text for a free slot. */
  freeName: string;
  colorIndex: number;
  interactive: boolean;
  onSelect: (entry: TimetableEntry) => void;
}

/** One slot of the grid. Memoized so selecting an entry only re-renders the cells that change. */
const TimetableCell = memo(function TimetableCell({
  day,
  slot,
  entry,
  selected,
  showTeacher,
  freeText,
  freeName,
  colorIndex,
  interactive,
  onSelect,
}: TimetableCellProps) {
  const name = slotAccessibleName(day, slot, entry, { showTeacher, freeText: freeName });

  if (!entry) {
    return (
      <div role="cell" className="tt__cell" aria-label={name}>
        <div className="tt-slot tt-slot--free" aria-hidden="true">
          {freeText}
        </div>
      </div>
    );
  }

  const className = cn(
    'tt-slot',
    `tt-slot--c${colorIndex}`,
    selected && 'tt-slot--sel',
    interactive && 'tt-slot--button',
  );
  const content = (
    <>
      <b className="tt-slot__code">{entry.course_code}</b>
      <span className="tt-slot__name">{entry.course_title}</span>
      {showTeacher && <span className="tt-slot__teacher">{entry.teacher_name}</span>}
      <span className="tt-slot__room">{entry.room_name}</span>
    </>
  );

  if (interactive) {
    return (
      <div role="cell" className="tt__cell">
        <button
          type="button"
          className={className}
          aria-label={name}
          aria-pressed={selected}
          onClick={() => onSelect(entry)}
        >
          {content}
        </button>
      </div>
    );
  }

  // Plain (non-button) cells have no aria-pressed, so announce the selection in the name.
  return (
    <div role="cell" className="tt__cell" aria-label={selected ? `${name} (selected)` : name}>
      <div className={className}>{content}</div>
    </div>
  );
});

/**
 * Weekly timetable grid (`.tt` in docs/chronos.html): days across, time slots down,
 * a break row, course colours, free slots and an optional selected slot.
 * Uses ARIA table roles so screen readers can move by row and column.
 */
export const TimetableGrid = memo(function TimetableGrid({
  entries,
  days = DEFAULT_DAYS,
  timeSlots = DEFAULT_TIME_SLOTS,
  breaks = DEFAULT_BREAKS,
  showTeacher = false,
  freeLabel = 'Free',
  highlightCourseCodes,
  selectedEntryId,
  onSelectEntry,
  courseColorIndex,
  caption = 'Weekly timetable',
  className,
}: TimetableGridProps) {
  const lookup = useMemo(() => buildSlotLookup(entries), [entries]);
  const rows = useMemo(() => buildGridRows(timeSlots, breaks), [timeSlots, breaks]);
  const colors = useMemo(
    () => courseColorIndex ?? deriveCourseColorIndex(entries),
    [courseColorIndex, entries],
  );
  const highlighted = useMemo(
    () => (highlightCourseCodes ? new Set(highlightCourseCodes) : null),
    [highlightCourseCodes],
  );

  // Keep a stable callback for the memoized cells even if the parent passes a new function.
  const onSelectRef = useRef(onSelectEntry);
  useLayoutEffect(() => {
    onSelectRef.current = onSelectEntry;
  });
  const handleSelect = useCallback((entry: TimetableEntry) => onSelectRef.current?.(entry), []);

  const interactive = Boolean(onSelectEntry);
  const freeText = freeLabel === false ? '' : freeLabel;
  const freeName = freeLabel === false || freeLabel.trim() === '' ? 'Free' : freeLabel;
  const style = { '--tt-days': Math.max(1, days.length) } as CSSProperties;

  return (
    <div className={cn('tt-scroll', className)}>
      <div className="tt" role="table" aria-label={caption} style={style}>
        <div role="row" className="tt__row">
          <div role="columnheader" className="tt__corner">
            <span className="sr-only">Time</span>
          </div>
          {days.map((day) => (
            <div key={day} role="columnheader" className="tt__dh">
              {WEEKDAY_LABELS[day]}
            </div>
          ))}
        </div>

        {rows.map((row) => {
          if (row.kind === 'break') {
            return (
              <div key={row.key} role="row" className="tt__row">
                <div role="cell" className="tt__brk" aria-colspan={days.length + 1}>
                  {breakText(row.item)}
                </div>
              </div>
            );
          }
          const { slot } = row;
          return (
            <div key={row.key} role="row" className="tt__row">
              <div role="rowheader" className="tt__tm">
                {formatTimeRange(slot.start, slot.end)}
              </div>
              {days.map((day) => {
                const found = lookup.get(slotKey(day, slot.start));
                const entry =
                  found && (!highlighted || highlighted.has(found.course_code)) ? found : undefined;
                return (
                  <TimetableCell
                    key={day}
                    day={day}
                    slot={slot}
                    entry={entry}
                    selected={
                      entry !== undefined &&
                      selectedEntryId !== undefined &&
                      selectedEntryId !== null &&
                      entry.entry_id === selectedEntryId
                    }
                    showTeacher={showTeacher}
                    freeText={freeText}
                    freeName={freeName}
                    colorIndex={entry ? getCourseColor(entry.course_code, colors) : 1}
                    interactive={interactive}
                    onSelect={handleSelect}
                  />
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
});

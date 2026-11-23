import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TimetableEntry } from '@/types';
import { TimetableGrid } from './TimetableGrid';
import * as utils from './timetableGridUtils';

// Count cell renders: every TimetableCell render computes its accessible name once.
// A plain counter is used (not vi.fn) because the config sets restoreMocks.
const renders = vi.hoisted(() => ({ count: 0 }));
vi.mock('./timetableGridUtils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./timetableGridUtils')>();
  return {
    ...actual,
    slotAccessibleName: (...args: Parameters<typeof actual.slotAccessibleName>) => {
      renders.count += 1;
      return actual.slotAccessibleName(...args);
    },
  };
});

function entry(id: number, day: TimetableEntry['day'], start: string, code: string) {
  const slot = utils.DEFAULT_TIME_SLOTS.find((s) => s.start === start);
  return {
    entry_id: id,
    timetable_id: 1,
    course_id: id,
    teacher_id: `T-${id}`,
    room_id: 'R-1',
    date: '2026-09-07',
    day,
    start_time: start,
    end_time: slot?.end ?? '10:00',
    course_code: code,
    course_title: `Course ${code}`,
    teacher_name: `Teacher ${id}`,
    room_name: 'Room 112',
  } satisfies TimetableEntry;
}

const ENTRIES: TimetableEntry[] = [
  entry(1, 'MONDAY', '08:30', 'SE-361'),
  entry(2, 'TUESDAY', '10:00', 'CS-363'),
  entry(3, 'FRIDAY', '13:30', 'SE-365'),
];
const TOTAL_CELLS = 20;

describe('TimetableGrid memoization', () => {
  beforeEach(() => {
    renders.count = 0;
  });

  it('re-renders only the cells whose selection changes', () => {
    const { rerender } = render(<TimetableGrid entries={ENTRIES} onSelectEntry={() => {}} />);
    expect(renders.count).toBe(TOTAL_CELLS);

    renders.count = 0;
    rerender(<TimetableGrid entries={ENTRIES} onSelectEntry={() => {}} selectedEntryId={1} />);
    expect(renders.count).toBe(1);

    renders.count = 0;
    rerender(<TimetableGrid entries={ENTRIES} onSelectEntry={() => {}} selectedEntryId={2} />);
    // Entry 1 is deselected and entry 2 is selected.
    expect(renders.count).toBe(2);

    expect(screen.getByRole('button', { name: /^Tuesday 10:00/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: /^Monday 08:30/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('does not re-render cells when the parent re-renders with equal props', () => {
    const { rerender } = render(<TimetableGrid entries={ENTRIES} showTeacher />);
    renders.count = 0;
    rerender(<TimetableGrid entries={ENTRIES} showTeacher highlightCourseCodes={undefined} />);
    expect(renders.count).toBe(0);
  });
});

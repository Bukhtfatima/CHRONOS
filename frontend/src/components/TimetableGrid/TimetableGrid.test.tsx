import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { TimetableEntry, Weekday } from '@/types';
import { TimetableGrid } from './TimetableGrid';
import { DEFAULT_DAYS, DEFAULT_TIME_SLOTS } from './timetableGridUtils';

/** Same data as the TT / C constants in docs/chronos.html. */
const COURSES: Record<string, [title: string, teacher: string]> = {
  'SE-361': ['Software Construction', 'Engr. Amir Mal'],
  'CS-363': ['Database Systems', 'Engr. Imran Chandio'],
  'SE-365': ['Web Engineering', 'Dr. Sana Memon'],
  'SE-362': ['Project Management', 'Ms. Hina Soomro'],
  'CS-364': ['Computer Networks', 'Mr. Zeeshan Leghari'],
  'HU-366': ['Technical Writing', 'Ms. Nida Rajput'],
};
const DESIGN_COLORS: Record<string, number> = {
  'SE-361': 1,
  'CS-363': 2,
  'SE-365': 3,
  'SE-362': 4,
  'CS-364': 5,
  'HU-366': 6,
};
type Cell = [code: string, room: string] | null;
const TT: Cell[][] = [
  [
    ['SE-361', 'Lab 2'],
    ['CS-363', 'Room 112'],
    ['SE-365', 'Room 204'],
    ['SE-362', 'Room 204'],
    ['CS-364', 'Room 112'],
  ],
  [
    ['CS-364', 'Room 112'],
    ['SE-361', 'Lab 2'],
    ['CS-363', 'Room 112'],
    ['HU-366', 'Room 301'],
    ['SE-365', 'Room 204'],
  ],
  [
    ['SE-365', 'Room 204'],
    ['SE-362', 'Room 204'],
    ['SE-361', 'Lab 2'],
    ['CS-364', 'Room 112'],
    null,
  ],
  [
    ['HU-366', 'Room 301'],
    null,
    ['SE-362', 'Room 204'],
    ['CS-363', 'Room 112'],
    ['SE-361', 'Lab 2'],
  ],
];

function buildEntries(): TimetableEntry[] {
  const entries: TimetableEntry[] = [];
  let id = 1;
  TT.forEach((row, ri) => {
    const slot = DEFAULT_TIME_SLOTS[ri];
    row.forEach((cell, di) => {
      const day = DEFAULT_DAYS[di] as Weekday;
      if (!cell || !slot) return;
      const [code, room] = cell;
      const [title, teacher] = COURSES[code] ?? ['', ''];
      entries.push({
        entry_id: id++,
        timetable_id: 1,
        course_id: id,
        teacher_id: `T-${code}`,
        room_id: room,
        date: '2026-09-07',
        day,
        start_time: slot.start,
        end_time: slot.end,
        course_code: code,
        course_title: title,
        teacher_name: teacher,
        room_name: room,
      });
    });
  });
  return entries;
}

const ENTRIES = buildEntries();
const MONDAY_FIRST = ENTRIES[0] as TimetableEntry; // SE-361, Monday 08:30

describe('TimetableGrid', () => {
  it('renders an ARIA table with day headers, time row headers and a break row', () => {
    render(<TimetableGrid entries={ENTRIES} caption="Class timetable, Semester 6" />);
    const table = screen.getByRole('table', { name: 'Class timetable, Semester 6' });
    const headers = within(table).getAllByRole('columnheader');
    expect(headers.map((h) => h.textContent)).toEqual([
      'Time',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
    ]);
    expect(
      within(table)
        .getAllByRole('rowheader')
        .map((h) => h.textContent),
    ).toEqual(['08:30 – 10:00', '10:00 – 11:30', '12:00 – 13:30', '13:30 – 15:00']);
    // header + 4 periods + 1 break
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(6);
    const breakCell = within(rows[3] as HTMLElement).getByRole('cell');
    expect(breakCell).toHaveTextContent('11:30 – 12:00 · Break');
    expect(breakCell).toHaveAttribute('aria-colspan', '6');
  });

  it('places entries by day and start time with full accessible names', () => {
    render(<TimetableGrid entries={ENTRIES} />);
    const cell = screen.getByRole('cell', {
      name: 'Monday 08:30 – 10:00: SE-361 Software Construction, Lab 2',
    });
    expect(cell).toHaveTextContent('SE-361');
    expect(cell).toHaveTextContent('Software Construction');
    expect(cell).not.toHaveTextContent('Engr. Amir Mal');
    expect(
      screen.getByRole('cell', {
        name: 'Thursday 10:00 – 11:30: HU-366 Technical Writing, Room 301',
      }),
    ).toBeInTheDocument();
  });

  it('shows Free cells for empty slots', () => {
    render(<TimetableGrid entries={ENTRIES} />);
    const free = screen.getAllByRole('cell', { name: /: Free$/ });
    expect(free).toHaveLength(2);
    expect(screen.getByRole('cell', { name: 'Friday 12:00 – 13:30: Free' })).toHaveTextContent(
      'Free',
    );
    expect(screen.getByRole('cell', { name: 'Tuesday 13:30 – 15:00: Free' })).toBeInTheDocument();
  });

  it('leaves free cells blank when freeLabel is false but still names them', () => {
    render(<TimetableGrid entries={ENTRIES} freeLabel={false} />);
    const cell = screen.getByRole('cell', { name: 'Friday 12:00 – 13:30: Free' });
    expect(cell).toHaveTextContent('');
  });

  it('shows teacher names only when showTeacher is set', () => {
    const { rerender } = render(<TimetableGrid entries={ENTRIES} />);
    expect(screen.queryByText('Engr. Amir Mal')).not.toBeInTheDocument();
    rerender(<TimetableGrid entries={ENTRIES} showTeacher />);
    expect(screen.getAllByText('Engr. Amir Mal')).toHaveLength(4);
    expect(
      screen.getByRole('cell', {
        name: 'Monday 08:30 – 10:00: SE-361 Software Construction, Engr. Amir Mal, Lab 2',
      }),
    ).toBeInTheDocument();
  });

  it('shows only highlighted courses and renders others as free', () => {
    render(<TimetableGrid entries={ENTRIES} highlightCourseCodes={['SE-361']} />);
    expect(screen.getAllByText('SE-361')).toHaveLength(4);
    expect(screen.queryByText('CS-363')).not.toBeInTheDocument();
    expect(screen.getAllByRole('cell', { name: /: Free$/ })).toHaveLength(20 - 4);
  });

  it('applies course colours from courseColorIndex and keeps them stable when derived', () => {
    const { container, rerender } = render(
      <TimetableGrid entries={ENTRIES} courseColorIndex={DESIGN_COLORS} />,
    );
    const monday = screen.getByRole('cell', { name: /^Monday 08:30/ });
    expect(monday.querySelector('.tt-slot--c1')).not.toBeNull();
    expect(container.querySelectorAll('.tt-slot--c6')).toHaveLength(2);

    rerender(<TimetableGrid entries={ENTRIES} />);
    // Derived colours follow first appearance on the grid, which reproduces the design.
    const seSlots = [...container.querySelectorAll('.tt-slot')].filter((el) =>
      el.textContent?.startsWith('SE-361'),
    );
    expect(seSlots).toHaveLength(4);
    seSlots.forEach((el) => expect(el).toHaveClass('tt-slot--c1'));
    expect(container.querySelectorAll('.tt-slot--c6')).toHaveLength(2);
  });

  it('renders plain cells (no buttons) without onSelectEntry', () => {
    render(<TimetableGrid entries={ENTRIES} selectedEntryId={MONDAY_FIRST.entry_id} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    const cell = screen.getByRole('cell', { name: /^Monday 08:30/ });
    expect(cell.querySelector('.tt-slot--sel')).not.toBeNull();
    // Plain cells have no aria-pressed, so the selection is part of the name.
    expect(cell).toHaveAccessibleName(
      'Monday 08:30 – 10:00: SE-361 Software Construction, Lab 2 (selected)',
    );
    expect(document.querySelectorAll('.tt-slot--sel')).toHaveLength(1);
  });

  it('places entries whose API times include seconds', () => {
    const withSeconds = ENTRIES.map((e) => ({
      ...e,
      start_time: `${e.start_time}:00`,
      end_time: `${e.end_time}:00`,
    }));
    render(<TimetableGrid entries={withSeconds} />);
    expect(
      screen.getByRole('cell', {
        name: 'Monday 08:30 – 10:00: SE-361 Software Construction, Lab 2',
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('cell', { name: /: Free$/ })).toHaveLength(2);
  });

  it('only makes highlighted courses selectable', () => {
    render(
      <TimetableGrid entries={ENTRIES} highlightCourseCodes={['SE-361']} onSelectEntry={vi.fn()} />,
    );
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(4);
    buttons.forEach((b) => expect(b).toHaveAccessibleName(/SE-361 Software Construction/));
  });

  it('does not select a hidden (non-highlighted) entry', () => {
    const cs363 = ENTRIES.find((e) => e.course_code === 'CS-363') as TimetableEntry;
    const { container } = render(
      <TimetableGrid
        entries={ENTRIES}
        highlightCourseCodes={['SE-361']}
        selectedEntryId={cs363.entry_id}
      />,
    );
    expect(container.querySelector('.tt-slot--sel')).toBeNull();
  });

  it('makes entries pressable buttons and selects them with the keyboard', async () => {
    const user = userEvent.setup();
    const onSelectEntry = vi.fn();
    const { rerender } = render(<TimetableGrid entries={ENTRIES} onSelectEntry={onSelectEntry} />);
    // 18 entries become buttons; free slots stay plain cells.
    expect(screen.getAllByRole('button')).toHaveLength(18);

    const first = screen.getByRole('button', {
      name: 'Monday 08:30 – 10:00: SE-361 Software Construction, Lab 2',
    });
    expect(first).toHaveAttribute('aria-pressed', 'false');

    await user.tab();
    expect(first).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onSelectEntry).toHaveBeenCalledWith(MONDAY_FIRST);

    await user.tab();
    await user.keyboard(' ');
    expect(onSelectEntry).toHaveBeenLastCalledWith(ENTRIES[1]);

    rerender(
      <TimetableGrid
        entries={ENTRIES}
        onSelectEntry={onSelectEntry}
        selectedEntryId={MONDAY_FIRST.entry_id}
      />,
    );
    expect(first).toHaveAttribute('aria-pressed', 'true');
    expect(first).toHaveClass('tt-slot--sel');
  });

  it('calls the latest onSelectEntry after the parent passes a new function', async () => {
    const user = userEvent.setup();
    const firstHandler = vi.fn();
    const secondHandler = vi.fn();
    const { rerender } = render(<TimetableGrid entries={ENTRIES} onSelectEntry={firstHandler} />);
    rerender(<TimetableGrid entries={ENTRIES} onSelectEntry={secondHandler} />);
    await user.click(screen.getByRole('button', { name: /^Monday 08:30/ }));
    expect(firstHandler).not.toHaveBeenCalled();
    expect(secondHandler).toHaveBeenCalledWith(MONDAY_FIRST);
  });

  it('supports custom days, slots and no breaks', () => {
    render(
      <TimetableGrid
        entries={ENTRIES}
        days={['MONDAY', 'SATURDAY']}
        timeSlots={[{ start: '08:30', end: '10:00' }]}
        breaks={[]}
      />,
    );
    expect(screen.getAllByRole('row')).toHaveLength(2);
    expect(screen.getByRole('columnheader', { name: 'Saturday' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Saturday 08:30 – 10:00: Free' })).toBeInTheDocument();
    expect(screen.queryByText(/Break/)).not.toBeInTheDocument();
  });

  it('renders an all-free grid when there are no entries', () => {
    render(<TimetableGrid entries={[]} />);
    expect(screen.getAllByRole('cell', { name: /: Free$/ })).toHaveLength(20);
  });
});

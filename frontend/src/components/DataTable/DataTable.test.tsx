import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DataTable, type DataTableColumn } from './DataTable';

interface StudentRow {
  id: string;
  roll: string;
  name: string;
}

const ROWS: StudentRow[] = [
  { id: 'S-1001', roll: '22SW01', name: 'Ali Raza' },
  { id: 'S-1002', roll: '22SW02', name: 'Ayesha Khan' },
  { id: 'S-1003', roll: '22SW03', name: 'Bilal Ahmed' },
];

const COLUMNS: Array<DataTableColumn<StudentRow>> = [
  { key: 'id', header: 'Student ID', render: (r) => r.id, nowrap: true },
  { key: 'roll', header: 'Roll Number', render: (r) => r.roll },
  { key: 'name', header: 'Name', render: (r) => <b>{r.name}</b>, width: '40%' },
  {
    key: 'actions',
    header: 'Actions',
    srOnlyHeader: true,
    align: 'right',
    render: (r) => (
      <button type="button" aria-label={`Edit ${r.name}`}>
        Edit
      </button>
    ),
  },
];

function renderTable(props: Partial<Parameters<typeof DataTable<StudentRow>>[0]> = {}) {
  return render(
    <DataTable<StudentRow>
      columns={COLUMNS}
      rows={ROWS}
      getRowKey={(r) => r.id}
      caption="Students"
      {...props}
    />,
  );
}

describe('DataTable', () => {
  it('renders a captioned table with column headers and rows', () => {
    renderTable();
    const table = screen.getByRole('table', { name: 'Students' });
    const headers = within(table).getAllByRole('columnheader');
    expect(headers.map((h) => h.textContent)).toEqual([
      'Student ID',
      'Roll Number',
      'Name',
      'Actions',
    ]);
    expect(headers[3]?.querySelector('.sr-only')).toHaveTextContent('Actions');
    expect(headers[2]).toHaveStyle({ width: '40%' });
    // 1 header row + 3 data rows
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(screen.getByRole('cell', { name: 'Ayesha Khan' })).toBeInTheDocument();
  });

  it('renders text as plain text, not HTML', () => {
    render(
      <DataTable
        columns={[{ key: 'n', header: 'Name', render: (r: { n: string }) => r.n }]}
        rows={[{ n: '<img src=x onerror=alert(1)>' }]}
        getRowKey={(r) => r.n}
        caption="Plain"
      />,
    );
    expect(screen.getByRole('cell')).toHaveTextContent('<img src=x onerror=alert(1)>');
    expect(document.querySelector('img')).toBeNull();
  });

  it('shows a busy loading row instead of data', () => {
    renderTable({ isLoading: true });
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.getByRole('status').closest('tr')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByText('Ali Raza')).not.toBeInTheDocument();
  });

  it('shows a generic error with a retry button', async () => {
    const onRetry = vi.fn();
    renderTable({ isError: true, onRetry });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Something went wrong while loading this data.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows the error without a retry button when onRetry is missing', () => {
    renderTable({ isError: true, errorMessage: 'Could not load students.' });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load students.');
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('shows the empty message spanning all columns', () => {
    renderTable({ rows: [] });
    const cell = screen.getByRole('cell', { name: 'No records found.' });
    expect(cell).toHaveAttribute('colspan', '4');
  });

  it('supports a custom empty message', () => {
    renderTable({ rows: [], emptyMessage: 'No students yet.' });
    expect(screen.getByText('No students yet.')).toBeInTheDocument();
  });

  it('renders a footer note row', () => {
    renderTable({ footerNote: 'Showing 3 of 18 entries' });
    const note = screen.getByRole('cell', { name: 'Showing 3 of 18 entries' });
    expect(note).toHaveAttribute('colspan', '4');
    expect(note.closest('tfoot')).not.toBeNull();
  });

  it('does not make rows focusable without onRowClick', () => {
    renderTable();
    const row = screen.getByRole('cell', { name: 'Ali Raza' }).closest('tr');
    expect(row).not.toHaveAttribute('tabindex');
    expect(row).not.toHaveAttribute('aria-selected');
  });

  it('activates clickable rows with mouse, Enter and Space', async () => {
    const user = userEvent.setup();
    const onRowClick = vi.fn();
    renderTable({ onRowClick, selectedRowKey: 'S-1002' });

    const first = screen.getByRole('cell', { name: 'Ali Raza' }).closest('tr');
    const second = screen.getByRole('cell', { name: 'Ayesha Khan' }).closest('tr');
    expect(first).toHaveAttribute('tabindex', '0');
    expect(first).toHaveAttribute('aria-selected', 'false');
    expect(second).toHaveAttribute('aria-selected', 'true');

    await user.tab();
    expect(first).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onRowClick).toHaveBeenLastCalledWith(ROWS[0]);

    // Tab moves to the Edit button inside the first row, then to the second row.
    await user.tab();
    await user.tab();
    expect(second).toHaveFocus();
    await user.keyboard(' ');
    expect(onRowClick).toHaveBeenLastCalledWith(ROWS[1]);

    await user.click(screen.getByRole('cell', { name: 'Bilal Ahmed' }));
    expect(onRowClick).toHaveBeenLastCalledWith(ROWS[2]);
    expect(onRowClick).toHaveBeenCalledTimes(3);
  });

  it('ignores clicks and keys on controls inside a clickable row', async () => {
    const user = userEvent.setup();
    const onRowClick = vi.fn();
    renderTable({ onRowClick });
    const edit = screen.getByRole('button', { name: 'Edit Ali Raza' });
    await user.click(edit);
    edit.focus();
    await user.keyboard('{Enter}');
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('renders pagination below the table', async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    renderTable({
      pagination: { page: 1, pageSize: 3, total: 120, onPageChange, itemLabel: 'students' },
    });
    expect(screen.getByText('Showing 1–3 of 120 students')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });
  it('does not render an empty footer row for a false or empty footer note', () => {
    const { container, rerender } = render(
      <DataTable<StudentRow>
        columns={COLUMNS}
        rows={ROWS}
        getRowKey={(r) => r.id}
        caption="Students"
        footerNote={false}
      />,
    );
    expect(container.querySelector('tfoot')).toBeNull();
    rerender(
      <DataTable<StudentRow>
        columns={COLUMNS}
        rows={ROWS}
        getRowKey={(r) => r.id}
        caption="Students"
        footerNote=""
      />,
    );
    expect(container.querySelector('tfoot')).toBeNull();
  });

  it('hides the footer note while loading or on error', () => {
    const { container, rerender } = renderTable({ footerNote: 'Showing 3 of 18 entries' });
    expect(container.querySelector('tfoot')).not.toBeNull();
    rerender(
      <DataTable<StudentRow>
        columns={COLUMNS}
        rows={ROWS}
        getRowKey={(r) => r.id}
        caption="Students"
        footerNote="Showing 3 of 18 entries"
        isLoading
      />,
    );
    expect(screen.queryByText('Showing 3 of 18 entries')).not.toBeInTheDocument();
  });

  it('prefers loading over error and error over empty', () => {
    const { rerender } = renderTable({ rows: [], isLoading: true, isError: true });
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    rerender(
      <DataTable<StudentRow>
        columns={COLUMNS}
        rows={[]}
        getRowKey={(r) => r.id}
        caption="Students"
        isError
      />,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('No records found.')).not.toBeInTheDocument();
  });

  it('still activates rows when the table sits inside an interactive ancestor', async () => {
    const user = userEvent.setup();
    const onRowClick = vi.fn();
    render(
      <div role="button" tabIndex={-1} aria-label="Wrapper">
        <DataTable<StudentRow>
          columns={COLUMNS.slice(0, 3)}
          rows={ROWS}
          getRowKey={(r) => r.id}
          caption="Students"
          onRowClick={onRowClick}
        />
      </div>,
    );
    await user.click(screen.getByRole('cell', { name: 'Ali Raza' }));
    expect(onRowClick).toHaveBeenCalledWith(ROWS[0]);
  });

  it('marks the selected row with a class even when rows are not clickable', () => {
    renderTable({ selectedRowKey: 'S-1003' });
    const row = screen.getByRole('cell', { name: 'Bilal Ahmed' }).closest('tr');
    expect(row).toHaveClass('dt__row--selected');
    expect(row).not.toHaveAttribute('aria-selected');
  });

  it('applies column alignment and nowrap to cells', () => {
    renderTable();
    const idCell = screen.getByRole('cell', { name: 'S-1001' });
    expect(idCell).toHaveClass('dt__nowrap');
    const actionCell = screen.getByRole('button', { name: 'Edit Ali Raza' }).closest('td');
    expect(actionCell).toHaveStyle({ textAlign: 'right' });
  });

  it('renders no pagination when the prop is omitted', () => {
    renderTable();
    expect(screen.queryByRole('navigation', { name: 'Pagination' })).not.toBeInTheDocument();
  });
});

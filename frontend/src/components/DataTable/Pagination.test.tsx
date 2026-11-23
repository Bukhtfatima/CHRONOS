import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Pagination } from './Pagination';

describe('Pagination', () => {
  it('shows the range summary in a polite live region', () => {
    render(
      <Pagination page={1} pageSize={5} total={120} onPageChange={vi.fn()} itemLabel="students" />,
    );
    const summary = screen.getByText('Showing 1–5 of 120 students');
    expect(summary).toHaveAttribute('aria-live', 'polite');
  });

  it('puts Previous and Next inside a labelled nav', () => {
    render(<Pagination page={2} pageSize={5} total={120} onPageChange={vi.fn()} />);
    const nav = screen.getByRole('navigation', { name: 'Pagination' });
    expect(within(nav).getByRole('button', { name: 'Previous' })).toBeEnabled();
    expect(within(nav).getByRole('button', { name: 'Next' })).toBeEnabled();
  });

  it('disables Previous on the first page and Next on the last page', () => {
    const { rerender } = render(
      <Pagination page={1} pageSize={5} total={12} onPageChange={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();

    rerender(<Pagination page={3} pageSize={5} total={12} onPageChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    expect(screen.getByText('Showing 11–12 of 12 entries')).toBeInTheDocument();
  });

  it('handles an empty list', () => {
    render(
      <Pagination page={1} pageSize={10} total={0} onPageChange={vi.fn()} itemLabel="students" />,
    );
    expect(screen.getByText('Showing 0 of 0 students')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('requests the previous and next pages', async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    render(<Pagination page={3} pageSize={10} total={100} onPageChange={onPageChange} />);
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(onPageChange).toHaveBeenLastCalledWith(2);
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(onPageChange).toHaveBeenLastCalledWith(4);
  });

  it('clamps an out-of-range page', () => {
    render(<Pagination page={99} pageSize={10} total={25} onPageChange={vi.fn()} />);
    expect(screen.getByText('Showing 21–25 of 25 entries')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('moves focus to Previous when Next reaches the last page (focus is not lost)', async () => {
    const user = userEvent.setup();
    function Controlled() {
      const [page, setPage] = useState(1);
      return <Pagination page={page} pageSize={10} total={20} onPageChange={setPage} />;
    }
    render(<Controlled />);
    const next = screen.getByRole('button', { name: 'Next' });
    next.focus();
    await user.keyboard('{Enter}');
    expect(next).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Previous' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(next).toHaveFocus();
  });
});

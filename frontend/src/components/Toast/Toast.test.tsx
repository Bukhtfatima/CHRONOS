import { useEffect } from 'react';
import { act, render, renderHook, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from './Toast';
import type { ToastApi } from './ToastContext';
import { useToast } from './useToast';

let api: ToastApi | null = null;

function Capture() {
  const toast = useToast();
  useEffect(() => {
    api = toast;
  }, [toast]);
  return null;
}

function setup(maxToasts?: number) {
  render(
    <ToastProvider maxToasts={maxToasts}>
      <Capture />
    </ToastProvider>,
  );
  if (!api) throw new Error('toast api not captured');
  return api;
}

afterEach(() => {
  vi.useRealTimers();
  api = null;
});

describe('Toast', () => {
  it('renders both live regions on mount, empty', () => {
    setup();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByRole('alert')).toHaveAttribute('aria-live', 'assertive');
  });

  it('puts success/info in the polite region and errors in the assertive region', () => {
    const toast = setup();
    act(() => {
      toast.show({ tone: 'success', title: 'Timetable saved', message: 'Draft v4 updated.' });
      toast.show({ tone: 'info', title: 'Import running' });
      toast.show({ tone: 'error', title: 'Could not save' });
    });
    const status = screen.getByRole('status');
    const alert = screen.getByRole('alert');
    expect(within(status).getByText('Timetable saved')).toBeInTheDocument();
    expect(within(status).getByText('Draft v4 updated.')).toBeInTheDocument();
    expect(within(status).getByText('Import running')).toBeInTheDocument();
    expect(within(alert).getByText('Could not save')).toBeInTheDocument();
    expect(within(status).queryByText('Could not save')).not.toBeInTheDocument();
  });

  it('auto-dismisses after 5000ms by default and 8000ms for errors', () => {
    vi.useFakeTimers();
    const toast = setup();
    act(() => {
      toast.show({ tone: 'success', title: 'Saved' });
      toast.show({ tone: 'error', title: 'Failed' });
    });
    act(() => vi.advanceTimersByTime(4999));
    expect(screen.getByText('Saved')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();
    expect(screen.getByText('Failed')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.queryByText('Failed')).not.toBeInTheDocument();
  });

  it('honours a custom duration and keeps durationMs 0 until dismissed', () => {
    vi.useFakeTimers();
    const toast = setup();
    act(() => {
      toast.show({ tone: 'info', title: 'Quick', durationMs: 1000 });
      toast.show({ tone: 'info', title: 'Sticky', durationMs: 0 });
    });
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.queryByText('Quick')).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByText('Sticky')).toBeInTheDocument();
  });

  it('dismisses with the button and with dismiss(id)', async () => {
    const user = userEvent.setup();
    const toast = setup();
    let id = '';
    act(() => {
      toast.show({ tone: 'success', title: 'First' });
      id = toast.show({ tone: 'info', title: 'Second' });
    });
    expect(screen.getAllByRole('button', { name: 'Dismiss notification' })).toHaveLength(2);
    const first = screen.getByText('First').closest('.toast');
    if (!(first instanceof HTMLElement)) throw new Error('toast not found');
    await user.click(within(first).getByRole('button', { name: 'Dismiss notification' }));
    expect(screen.queryByText('First')).not.toBeInTheDocument();
    expect(screen.getByText('Second')).toBeInTheDocument();

    act(() => toast.dismiss(id));
    expect(screen.queryByText('Second')).not.toBeInTheDocument();
    act(() => toast.dismiss('unknown'));
  });

  it('returns unique ids and limits how many toasts are shown', () => {
    const toast = setup(2);
    const ids: string[] = [];
    act(() => {
      ids.push(toast.show({ tone: 'info', title: 'One' }));
      ids.push(toast.show({ tone: 'info', title: 'Two' }));
      ids.push(toast.show({ tone: 'info', title: 'Three' }));
    });
    expect(new Set(ids).size).toBe(3);
    expect(screen.queryByText('One')).not.toBeInTheDocument();
    expect(screen.getByText('Two')).toBeInTheDocument();
    expect(screen.getByText('Three')).toBeInTheDocument();
  });

  it('clears the timer of a toast dropped by the limit', () => {
    vi.useFakeTimers();
    const toast = setup(1);
    act(() => {
      toast.show({ tone: 'success', title: 'Old' });
    });
    expect(vi.getTimerCount()).toBe(1);
    act(() => {
      toast.show({ tone: 'success', title: 'New' });
    });
    expect(screen.queryByText('Old')).not.toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(1);
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.queryByText('New')).not.toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('renders text as plain text', () => {
    const toast = setup();
    act(() => {
      toast.show({ tone: 'error', title: '<b>bold</b>' });
    });
    expect(screen.getByText('<b>bold</b>')).toBeInTheDocument();
  });

  it('clears timers on unmount', () => {
    vi.useFakeTimers();
    const { unmount } = render(
      <ToastProvider>
        <Capture />
      </ToastProvider>,
    );
    act(() => {
      api?.show({ tone: 'success', title: 'Saved' });
    });
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('useToast throws a clear error outside the provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // Keep jsdom from printing the expected error.
    const silence = (event: ErrorEvent) => event.preventDefault();
    window.addEventListener('error', silence);
    try {
      expect(() => renderHook(() => useToast())).toThrow(
        'useToast must be used inside <ToastProvider>.',
      );
    } finally {
      window.removeEventListener('error', silence);
    }
  });
});

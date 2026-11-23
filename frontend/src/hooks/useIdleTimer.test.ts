import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_CHANNEL_NAME, type SessionMessage } from './sessionChannel';
import { useIdleTimer } from './useIdleTimer';

describe('useIdleTimer', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('fires once after the timeout without activity', () => {
    const onIdle = vi.fn();
    renderHook(() => useIdleTimer({ onIdle, timeoutMs: 1_000 * 60, enabled: true }));
    vi.advanceTimersByTime(59_000);
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2_000);
    expect(onIdle).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(120_000);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it('activity resets the timer', () => {
    const onIdle = vi.fn();
    renderHook(() => useIdleTimer({ onIdle, timeoutMs: 60_000, enabled: true }));
    vi.advanceTimersByTime(50_000);
    window.dispatchEvent(new KeyboardEvent('keydown'));
    vi.advanceTimersByTime(50_000);
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(11_000);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it('does nothing while disabled', () => {
    const onIdle = vi.fn();
    renderHook(() => useIdleTimer({ onIdle, timeoutMs: 1_000, enabled: false }));
    vi.advanceTimersByTime(10_000);
    expect(onIdle).not.toHaveBeenCalled();
  });

  it('fires immediately on activity after the limit passed while the device slept', () => {
    const onIdle = vi.fn();
    renderHook(() => useIdleTimer({ onIdle, timeoutMs: 60_000, enabled: true }));
    // Move the wall clock forward without running timers (like a sleeping laptop).
    vi.setSystemTime(Date.now() + 120_000);
    window.dispatchEvent(new MouseEvent('mousedown'));
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  describe('across tabs (shared session cookie)', () => {
    /** Stands in for another open tab. */
    const otherTab = () => new BroadcastChannel(SESSION_CHANNEL_NAME);

    it('activity in another tab keeps this tab signed in', () => {
      const onIdle = vi.fn();
      renderHook(() => useIdleTimer({ onIdle, timeoutMs: 60_000, enabled: true }));
      const tab = otherTab();
      vi.advanceTimersByTime(50_000);
      tab.postMessage({ type: 'activity', at: Date.now() } satisfies SessionMessage);
      vi.advanceTimersByTime(50_000);
      expect(onIdle).not.toHaveBeenCalled();
      vi.advanceTimersByTime(11_000);
      expect(onIdle).toHaveBeenCalledTimes(1);
      tab.close();
    });

    it('tells other tabs about local activity', () => {
      renderHook(() => useIdleTimer({ onIdle: vi.fn(), timeoutMs: 60_000, enabled: true }));
      const tab = otherTab();
      const received: unknown[] = [];
      tab.onmessage = (event: MessageEvent) => received.push(event.data);
      vi.advanceTimersByTime(5_000);
      window.dispatchEvent(new KeyboardEvent('keydown'));
      expect(received).toEqual([{ type: 'activity', at: Date.now() }]);
      tab.close();
    });

    it('ignores malformed messages', () => {
      const onIdle = vi.fn();
      renderHook(() => useIdleTimer({ onIdle, timeoutMs: 60_000, enabled: true }));
      const tab = otherTab();
      vi.advanceTimersByTime(50_000);
      tab.postMessage({ type: 'activity', at: 'now' });
      tab.postMessage('activity');
      vi.advanceTimersByTime(11_000);
      expect(onIdle).toHaveBeenCalledTimes(1);
      tab.close();
    });
  });
});

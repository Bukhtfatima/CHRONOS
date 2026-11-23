import { useEffect, useRef } from 'react';
import { openSessionChannel } from './sessionChannel';

/** Log out after 15 minutes without activity (NFR-13). */
export const IDLE_TIMEOUT_MS = 15 * 60_000;

const ACTIVITY_EVENTS = [
  'mousemove',
  'mousedown',
  'keydown',
  'touchstart',
  'wheel',
  'scroll',
] as const;

/** Ignore activity events closer together than this, so mousemove does not reset the timer constantly. */
const THROTTLE_MS = 1_000;

interface IdleTimerOptions {
  /** Called once after `timeoutMs` without user activity. */
  onIdle: () => void;
  timeoutMs?: number;
  /** The timer only runs while enabled (e.g. while a user is signed in). */
  enabled: boolean;
}

/**
 * Calls `onIdle` after a period with no user activity.
 * Uses the wall clock as well as a timer, so a sleeping laptop or a throttled
 * background tab still logs out once it wakes up.
 * Activity is shared between open tabs (they share one session cookie), so working in one tab
 * keeps an untouched second tab from signing everybody out.
 */
export function useIdleTimer({ onIdle, timeoutMs = IDLE_TIMEOUT_MS, enabled }: IdleTimerOptions) {
  const onIdleRef = useRef(onIdle);
  useEffect(() => {
    onIdleRef.current = onIdle;
  }, [onIdle]);

  useEffect(() => {
    if (!enabled) return;

    let lastActivity = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let fired = false;

    const fire = () => {
      if (fired) return;
      fired = true;
      onIdleRef.current();
    };

    const check = () => {
      if (Date.now() - lastActivity >= timeoutMs) fire();
      else schedule();
    };

    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(check, Math.max(0, lastActivity + timeoutMs - Date.now()));
    }

    // Activity in another tab counts as activity here.
    const channel = openSessionChannel((message) => {
      if (message.type !== 'activity' || fired) return;
      const at = Math.min(message.at, Date.now());
      if (at <= lastActivity) return;
      lastActivity = at;
      schedule();
    });

    const onActivity = () => {
      const now = Date.now();
      if (now - lastActivity < THROTTLE_MS) return;
      if (now - lastActivity >= timeoutMs) {
        fire(); // Came back after the limit (e.g. laptop was asleep).
        return;
      }
      lastActivity = now;
      schedule();
      channel.post({ type: 'activity', at: now });
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') check();
    };

    ACTIVITY_EVENTS.forEach((event) =>
      window.addEventListener(event, onActivity, { passive: true }),
    );
    document.addEventListener('visibilitychange', onVisibility);
    schedule();

    return () => {
      clearTimeout(timer);
      channel.close();
      ACTIVITY_EVENTS.forEach((event) => window.removeEventListener(event, onActivity));
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled, timeoutMs]);
}

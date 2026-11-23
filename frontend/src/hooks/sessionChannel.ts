import type { SignOutReason } from './authContext';

/**
 * Keeps the session state of all open tabs in step. The session cookie is shared by every tab,
 * so activity in one tab must keep the others signed in (NFR-13), and signing out in one tab
 * must clear the cached data in the others (shared lab computers).
 *
 * Only plain event notices are sent: never tokens, passwords or user data.
 */
export const SESSION_CHANNEL_NAME = 'chronos-session';

export type SessionMessage =
  /** The user was active in another tab at `at` (epoch ms). */
  | { type: 'activity'; at: number }
  /** Another tab signed out. The receiving tab clears its session without calling the server. */
  | { type: 'logout'; reason: SignOutReason };

export interface SessionChannel {
  post: (message: SessionMessage) => void;
  close: () => void;
}

const SIGN_OUT_REASONS: readonly SignOutReason[] = ['user', 'idle', 'expired'];

/** Accepts only well-formed messages; anything else on the channel is ignored. */
function parseMessage(data: unknown): SessionMessage | null {
  if (typeof data !== 'object' || data === null) return null;
  const message = data as Record<string, unknown>;
  if (
    message.type === 'activity' &&
    typeof message.at === 'number' &&
    Number.isFinite(message.at)
  ) {
    return { type: 'activity', at: message.at };
  }
  if (message.type === 'logout' && SIGN_OUT_REASONS.includes(message.reason as SignOutReason)) {
    return { type: 'logout', reason: message.reason as SignOutReason };
  }
  return null;
}

const NOOP_CHANNEL: SessionChannel = { post: () => undefined, close: () => undefined };

/** Opens the cross-tab session channel. Falls back to a no-op where BroadcastChannel is missing. */
export function openSessionChannel(onMessage: (message: SessionMessage) => void): SessionChannel {
  if (typeof BroadcastChannel === 'undefined') return NOOP_CHANNEL;
  const channel = new BroadcastChannel(SESSION_CHANNEL_NAME);
  channel.onmessage = (event: MessageEvent<unknown>) => {
    const message = parseMessage(event.data);
    if (message) onMessage(message);
  };
  let closed = false;
  return {
    post: (message) => {
      if (closed) return;
      try {
        channel.postMessage(message);
      } catch {
        // Posting is best effort; each tab still has its own timer and 401 handling.
      }
    },
    close: () => {
      closed = true;
      channel.close();
    },
  };
}

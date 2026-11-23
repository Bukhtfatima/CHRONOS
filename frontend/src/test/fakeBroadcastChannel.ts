/**
 * In-memory BroadcastChannel for tests. Node's real BroadcastChannel reaches every worker thread,
 * so parallel test files could receive each other's session messages. This fake only connects
 * channels inside one test file and delivers messages synchronously (works with fake timers).
 * Like the browser, a channel never receives its own messages.
 */
import { SESSION_CHANNEL_NAME } from '@/hooks/sessionChannel';

const openChannels = new Set<FakeBroadcastChannel>();

export class FakeBroadcastChannel extends EventTarget {
  readonly name: string;
  onmessage: ((event: MessageEvent) => void) | null = null;
  private closed = false;

  constructor(name: string) {
    super();
    this.name = name;
    openChannels.add(this);
  }

  postMessage(data: unknown): void {
    if (this.closed) throw new DOMException('Channel is closed', 'InvalidStateError');
    const copy: unknown = structuredClone(data);
    for (const channel of [...openChannels]) {
      if (channel === this || channel.name !== this.name || channel.closed) continue;
      const event = new MessageEvent('message', { data: copy });
      channel.onmessage?.(event);
      channel.dispatchEvent(event);
    }
  }

  close(): void {
    this.closed = true;
    openChannels.delete(this);
  }
}

/** Closes the app's session channels a test left open (other libraries' channels stay open). */
export function resetBroadcastChannels(): void {
  openChannels.forEach((channel) => {
    if (channel.name === SESSION_CHANNEL_NAME) channel.close();
  });
}

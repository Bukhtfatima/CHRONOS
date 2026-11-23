import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { resetMocks } from '@/mocks/handlers';
import { server } from '@/mocks/server';
import { FakeBroadcastChannel, resetBroadcastChannels } from './fakeBroadcastChannel';

// Cross-tab session sync (hooks/sessionChannel.ts) uses an in-file fake, never Node's real one.
globalThis.BroadcastChannel = FakeBroadcastChannel as unknown as typeof BroadcastChannel;

// Lazy-loaded pages can take over 1 s to import on a cold run.
configure({ asyncUtilTimeout: 3000 });

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  cleanup();
  resetBroadcastChannels();
  server.resetHandlers();
  resetMocks();
});
afterAll(() => server.close());

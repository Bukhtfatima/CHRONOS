import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/index.css';

/**
 * MSW mock API: development only, and only when no real API is configured
 * (VITE_API_BASE_URL empty) or when started with `npm run dev:mock` (Vite mode "mock").
 * Never in production builds. `npm run dev` with VITE_API_BASE_URL=/api uses the real
 * FastAPI backend through the Vite proxy.
 *
 * Keep `import.meta.env.DEV` inline as the first check: it is the literal `false` in a
 * production build, so Vite drops the mock import (and MSW) from the bundle entirely.
 */
async function enableMocking(): Promise<void> {
  if (!import.meta.env.DEV) return;
  const realApi = Boolean(import.meta.env.VITE_API_BASE_URL?.trim());
  if (realApi && import.meta.env.MODE !== 'mock') return;
  const { worker } = await import('./mocks/browser');
  await worker.start({ onUnhandledFrame: 'bypass', quiet: true });
}

const container = document.getElementById('root');
if (!container) throw new Error('Root element #root not found');

void enableMocking().then(() => {
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});

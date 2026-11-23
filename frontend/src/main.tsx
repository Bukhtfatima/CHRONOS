import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/index.css';

/**
 * MSW mock API: development only (`npm run dev`). Never in production builds, and switched
 * off by `npm run dev:backend` (Vite mode "backend") to talk to the real FastAPI server.
 */
async function enableMocking(): Promise<void> {
  if (!import.meta.env.DEV || import.meta.env.MODE === 'backend') return;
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

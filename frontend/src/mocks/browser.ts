import { setupWorker } from 'msw/browser';
import { handlers } from './handlers';

/** Browser mock worker, started only in development (see main.tsx). */
export const worker = setupWorker(...handlers);

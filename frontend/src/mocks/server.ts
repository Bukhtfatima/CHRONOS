import { setupServer } from 'msw/node';
import { handlers } from './handlers';

/** Node mock server used by Vitest. */
export const server = setupServer(...handlers);

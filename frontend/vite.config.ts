/// <reference types="vitest/config" />
import { realpathSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Resolve to the true-case path. On Windows a shell can report the drive letter in lower case
 * ("d:\chronos"), while Vite resolves index.html's entry as "D:\chronos". Without the real path
 * every "@/..." import would form a second module graph and bundle React, React Router and
 * TanStack Query twice (and break hooks and contexts at runtime).
 */
const projectRoot = realpathSync.native(fileURLToPath(new URL('.', import.meta.url)));
const srcDir = resolve(projectRoot, 'src');

/** The MSW worker lives in public/ for `npm run dev` and must never be deployed. */
const MSW_WORKER_FILE = 'mockServiceWorker.js';

/** Build only: removes the MSW worker that Vite copies from public/ into the output folder. */
function stripMockServiceWorker(): Plugin {
  let outDir = '';
  return {
    name: 'chronos:strip-msw-worker',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      rmSync(resolve(outDir, MSW_WORKER_FILE), { force: true });
    },
  };
}

/** Build only: fails when one module is bundled twice under paths that differ only in case. */
function noDuplicateModules(): Plugin {
  return {
    name: 'chronos:no-duplicate-modules',
    apply: 'build',
    generateBundle(_options, bundle) {
      const seen = new Map<string, string>();
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk') continue;
        for (const id of Object.keys(output.modules)) {
          const key = id.toLowerCase();
          const previous = seen.get(key);
          if (previous !== undefined && previous !== id) {
            this.error(`Module bundled twice with different path casing: ${previous} / ${id}`);
          }
          seen.set(key, id);
        }
      }
    },
  };
}

/** NFR-20: a production build must talk to the API over HTTPS (or same origin, empty value). */
function assertHttpsApiUrl(apiBaseUrl: string | undefined): void {
  const value = apiBaseUrl?.trim() ?? '';
  if (value !== '' && !value.startsWith('https://')) {
    throw new Error(
      'VITE_API_BASE_URL must use https:// (or be empty for same origin) in a production build. ' +
        'Set it in .env.production (see .env.production.example).',
    );
  }
}

export default defineConfig(({ command, mode }) => {
  if (command === 'build') {
    assertHttpsApiUrl(loadEnv(mode, projectRoot, 'VITE_').VITE_API_BASE_URL);
  }

  return {
    root: projectRoot,
    plugins: [react(), stripMockServiceWorker(), noDuplicateModules()],
    resolve: {
      alias: { '@': srcDir },
    },
    build: {
      sourcemap: false,
      target: 'es2022',
    },
    test: {
      globals: true,
      environment: 'jsdom',
      // Serve the test page from the mock API origin. jsdom's XMLHttpRequest enforces CORS
      // (like a browser), while the real backend handles CORS itself.
      environmentOptions: { jsdom: { url: 'http://localhost:8000/' } },
      setupFiles: ['./src/test/setup.ts'],
      css: false,
      restoreMocks: true,
    },
  };
});

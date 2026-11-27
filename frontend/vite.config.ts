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

/**
 * Development proxy: the browser calls /api on the Vite origin and Vite forwards it to FastAPI,
 * so the httpOnly SameSite=Strict session cookie is first-party on localhost. Override the
 * target with the CHRONOS_API_PROXY environment variable (not a VITE_ variable, so it never
 * reaches the browser bundle).
 */
const API_PROXY_TARGET = process.env.CHRONOS_API_PROXY ?? 'http://127.0.0.1:8000';

/**
 * NFR-20: a production build must talk to the API over HTTPS: either an https:// URL or a
 * same-origin path such as /api (the page itself is served over HTTPS).
 */
function assertHttpsApiUrl(apiBaseUrl: string | undefined): void {
  const value = apiBaseUrl?.trim() ?? '';
  const sameOrigin = value === '' || (value.startsWith('/') && !value.startsWith('//'));
  if (!sameOrigin && !value.startsWith('https://')) {
    throw new Error(
      'VITE_API_BASE_URL must use https:// (or a same-origin path such as /api) in a production build. ' +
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
    server: {
      proxy: {
        '/api': { target: API_PROXY_TARGET, changeOrigin: false, xfwd: true },
      },
    },
    preview: {
      proxy: {
        '/api': { target: API_PROXY_TARGET, changeOrigin: false, xfwd: true },
      },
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
      // Page tests lazy-load real pages; on a busy machine (e.g. Docker running) the 5 s
      // default is too tight. Slow tests still fail, they just get more room.
      testTimeout: 15_000,
      maxWorkers: 4,
      // Tests always use the MSW mock API at this origin, whatever .env says.
      env: { VITE_API_BASE_URL: 'http://localhost:8000' },
      css: false,
      restoreMocks: true,
    },
  };
});

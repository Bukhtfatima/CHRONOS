// Runs Vitest from the true-case working directory.
//
// On Windows, VS Code and Git Bash can report the drive letter in lower case ("d:\chronos").
// Vitest then loads itself twice (once as "d:" and once as "D:") and fails with
// "Vitest failed to find the runner". Resolving the real path fixes the casing.
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const cwd = realpathSync.native(process.cwd());
const require = createRequire(join(cwd, 'package.json'));
const vitestBin = join(dirname(require.resolve('vitest/package.json')), 'vitest.mjs');

const result = spawnSync(process.execPath, [vitestBin, ...process.argv.slice(2)], {
  cwd,
  stdio: 'inherit',
});
process.exit(result.status ?? 1);

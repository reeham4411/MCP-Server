// Runs Vitest from the folder's true path. On Windows, a terminal opened at "c:\..."
// instead of "C:\..." makes Vitest load twice and fail with "failed to find the runner".
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';

const cwd = realpathSync.native(process.cwd());
const args = ['node_modules/vitest/vitest.mjs', ...process.argv.slice(2)];
const { status } = spawnSync(process.execPath, args, { cwd, stdio: 'inherit' });
process.exit(status ?? 1);

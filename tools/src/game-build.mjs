// Run before tsx or Vite loads, so a missing import or a killed child cannot leave the old page behind.
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import console from 'node:console';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

const [step, ...args] = process.argv.slice(2);
if (step !== 'bundle' && step !== 'build') throw new Error('Expected bundle or build.');

const root = new URL('../../', import.meta.url);
const game = new URL('game/', root);
const index = new URL('dist/index.html', game);
rmSync(index, { force: true });

const bundle = step === 'bundle';
const seats = bundle ? undefined : spawnSync(process.execPath, ['--import', 'tsx', 'tools/src/seat-build.ts'], {
  cwd: fileURLToPath(root),
  stdio: 'inherit',
});
const result = seats && seats.status !== 0 ? seats : spawnSync(bundle ? 'tsx' : 'vite', [
  ...(bundle ? ['tools/src/cli.ts', 'bundle'] : ['build']), ...args,
], {
  cwd: fileURLToPath(bundle ? root : game),
  stdio: 'inherit',
});

if (result.status !== 0) {
  rmSync(index, { force: true });
  if (result.error) console.error(result.error.message);
  if (result.signal) console.error(`Game ${step} stopped by ${result.signal}.`);
  process.exitCode = result.status ?? 1;
}

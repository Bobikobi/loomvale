/** Temporary, never lands: runs the fire of the painted house in software and leaves it in the build folder. */
import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';

test('flame', () => {
  const r = spawnSync('pnpm', ['exec', 'tsx', 'game/e2e/house-flame.ts', 'game/dist', 'game/dist/house-flame'], { encoding: 'utf8', timeout: 36 * 60_000, env: { ...process.env, E2E_SOFT: '1' } });
  console.log(r.stdout, r.stderr);
  expect(r.status).toBe(0);
}, 37 * 60_000);

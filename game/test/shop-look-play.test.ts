/** Temporary, never lands: looks at Pell behind the counter in software and leaves the picture in the build folder. */
import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';

test('shop', () => {
  const r = spawnSync('pnpm', ['exec', 'tsx', 'game/e2e/shop-look.ts', 'game/dist', 'game/dist/shop-look', 'pell'], { encoding: 'utf8', timeout: 36 * 60_000, env: { ...process.env, E2E_SOFT: '1', HOURS: '13', SPOT: 'counter' } });
  console.log(r.stdout, r.stderr);
  expect(r.status).toBe(0);
}, 37 * 60_000);

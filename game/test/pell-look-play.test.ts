/** A temporary branch's own: Pell's shop in software, the pictures left in the build's folder, which `pnpm remote` brings back. */
import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';

test('look', () => {
  const r = spawnSync('pnpm', ['exec', 'tsx', 'game/e2e/pell-look.ts', 'game/dist', 'game/dist/pell-look'], { encoding: 'utf8', timeout: 30 * 60_000, env: { ...process.env, E2E_SOFT: '1' } });
  console.log(r.stdout, r.stderr);
  expect(r.status).toBe(0);
}, 31 * 60_000);

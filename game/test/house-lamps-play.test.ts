/** A temporary branch's own: plays Maru's house in software and leaves the pictures in the build's folder, which `pnpm remote` brings back. */
import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';

test('lamps', () => {
  const r = spawnSync('pnpm', ['exec', 'tsx', 'game/e2e/house-look.ts', 'game/dist', 'game/dist/house-lamps', 'lamps'], { encoding: 'utf8', timeout: 36 * 60_000, env: { ...process.env, E2E_SOFT: '1' } });
  console.log(r.stdout, r.stderr);
  expect(r.status).toBe(0);
}, 37 * 60_000);

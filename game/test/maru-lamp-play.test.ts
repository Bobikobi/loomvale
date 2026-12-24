/** A temporary branch's own: Maru's evening and dawn, the pictures left in the build's folder, which `pnpm remote` brings back. */
import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';

test('Maru goes home and comes out', () => {
  const r = spawnSync('pnpm', ['exec', 'tsx', 'game/e2e/maru-lamp.ts', 'game/dist', 'game/dist/maru-lamp'], { encoding: 'utf8', timeout: 55 * 60_000, env: { ...process.env, E2E_SOFT: '1' } });
  console.log(r.stdout, r.stderr);
  expect(r.status).toBe(0);
}, 56 * 60_000);

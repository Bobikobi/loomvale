/** Temporary, never lands: proves the way-out script once in software, a build against itself, before a card runs it. */
import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';

test('way out', () => {
  const r = spawnSync('pnpm', ['exec', 'tsx', 'game/e2e/room-out.ts', 'compare', 'game/dist/room-out', 'game/dist', 'game/dist'], { encoding: 'utf8', timeout: 45 * 60_000, env: { ...process.env, E2E_SOFT: '1', E2E_NO_MAIN: '1', ROOMS: 'pell', CASES: 'hour' } });
  console.log(r.stdout, r.stderr);
  expect(r.status).toBe(0);
}, 46 * 60_000);

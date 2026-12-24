/** Temporary, never lands: runs the counts script once in software, to prove the script before a card runs it. */
import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';

test('counts', () => {
  const r = spawnSync('pnpm', ['exec', 'tsx', 'game/e2e/rooms-counts.ts', 'game/dist', 'game/dist/rooms-counts'], { encoding: 'utf8', timeout: 36 * 60_000, env: { ...process.env, E2E_SOFT: '1' } });
  console.log(r.stdout, r.stderr);
  expect(r.status).toBe(0);
}, 37 * 60_000);

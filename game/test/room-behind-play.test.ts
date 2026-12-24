/** Temporary, never lands: runs the count of what runs behind a room once in software, to prove the script before a card runs it. */
import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';

test('behind', () => {
  const r = spawnSync('pnpm', ['exec', 'tsx', 'game/e2e/room-behind.ts', 'game/dist', 'game/dist/room-behind'], { encoding: 'utf8', timeout: 36 * 60_000, env: { ...process.env, E2E_SOFT: '1' } });
  console.log(r.stdout, r.stderr);
  expect(r.status).toBe(0);
}, 37 * 60_000);

/** A temporary branch's own: the town's people and the player on one tile at three hours, the pictures left in the build's folder, which `pnpm remote` brings back. */
import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';

test.each(['kit', 'none'])('people in the light, maps %s', (maps) => {
  const r = spawnSync('pnpm', ['exec', 'tsx', 'game/e2e/people-light.ts', 'game/dist', `game/dist/people-light/${maps}`, maps], { encoding: 'utf8', timeout: 30 * 60_000, env: { ...process.env, E2E_SOFT: '1' } });
  console.log(r.stdout, r.stderr);
  expect(r.status).toBe(0);
}, 31 * 60_000);

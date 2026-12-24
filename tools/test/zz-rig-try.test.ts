// a rig's own try on GitHub's machine, never for landing
import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';
test('the night light count runs', () => {
  const r = spawnSync('pnpm', ['exec', 'tsx', 'tools/rig/night-light-count.ts', '.scratch/try', 'develop=game/dist', 'both=game/dist'], { env: { ...process.env, RIG_TRY: '1' }, encoding: 'utf8', timeout: 3_000_000 });
  console.log(r.stdout, r.stderr);
  expect([0, 1]).toContain(r.status);
}, 3_100_000);

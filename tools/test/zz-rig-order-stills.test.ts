// a rig's run on GitHub's machine, never for landing; its pictures go home inside the painted build
import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';
test('the man close beside a trunk', () => {
  const r = spawnSync('pnpm', ['exec', 'tsx', 'tools/rig/order-stills.ts', 'game/dist', 'game/dist/rig'], { encoding: 'utf8', timeout: 2_100_000 });
  console.log(r.stdout, r.stderr);
  expect(r.stdout).toContain('ORDER-STILLS DONE');
}, 2_200_000);

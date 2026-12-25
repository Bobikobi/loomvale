// a rig's run on GitHub's machine, never for landing; its pictures go home inside the painted build
import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';
test('the grass after a felling', () => {
  const r = spawnSync('pnpm', ['exec', 'tsx', 'tools/rig/grass-after-fell.ts', 'game/dist', 'game/dist/rig'], { encoding: 'utf8', timeout: 2_000_000 });
  console.log(r.stdout, r.stderr);
  expect(r.stdout).toContain('GRASS-AFTER-FELL DONE');
}, 2_100_000);

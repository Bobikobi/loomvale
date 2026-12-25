// a rig's run on GitHub's machine, never for landing; its pictures go home inside the painted build
import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';
test('the valley in stills, night, part 3', () => {
  const r = spawnSync('pnpm', ['exec', 'tsx', 'tools/rig/valley-views.ts', 'game/dist', 'game/dist/rig', 'night', '3'], { encoding: 'utf8', timeout: 2_100_000 });
  console.log(r.stdout, r.stderr);
  expect(r.stdout).toContain('VALLEY-VIEWS DONE');
}, 2_200_000);

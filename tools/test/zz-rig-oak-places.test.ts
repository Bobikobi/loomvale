// a rig's run on GitHub's machine, never for landing; its pictures go home inside the painted build
import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';
const run = (out: string, spots: string, env: Record<string, string>): void => {
  const only = spots.split(' ').map((s) => s.split(',')[0]).join(',');
  const r = spawnSync('pnpm', ['exec', 'tsx', 'tools/rig/oak-places.ts', 'game/dist', `game/dist/rig/${out}`, only], { encoding: 'utf8', timeout: 1_700_000, env: { ...process.env, SPOTS: spots, ...env } });
  console.log(out, r.stdout, r.stderr);
  expect(r.stdout).toContain('PROBE DONE');
};
test('edge', () => run('edge', 'x,0,0', {}), 1_800_000);

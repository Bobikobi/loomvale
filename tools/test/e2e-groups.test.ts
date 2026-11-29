/**
 * The CI browser groups while the 3D door is out (the owner, 29.11.2026; DECISIONS 2026-11-29): no group builds game/dist-3d (a group plays /play3d/ only then), and
 * the group that used to carry the door keeps its name, so its job still reports. Turning the door back on
 * is `DOOR_3D_IN_CI` in game/e2e/run.ts, and this test changes with it.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../src/load';

const groups = JSON.parse(execFileSync('pnpm', ['exec', 'tsx', 'game/e2e/run.ts', '--list'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim().split('\n').pop()!) as {
  group: string;
  minutes: number;
  build3d: boolean;
}[];

describe('the CI browser groups with the 3D door out', () => {
  it('builds the 3D door for no group', () => {
    expect(groups.filter((g) => g.build3d).map((g) => g.group)).toEqual([]);
  });

  it('keeps the group "3d-and-load" in the list, so its job name still reports', () => {
    expect(groups.map((g) => g.group)).toContain('3d-and-load');
  });
});

// a rig's run on GitHub's machine, never for landing; its pictures go home inside the painted build
import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';
test('chop', () => {
  const r = spawnSync('pnpm', ['exec', 'tsx', 'tools/rig/chop-film.ts', 'game/dist', '-', 'game/dist/rig', '--scenes', 'chop'], { encoding: 'utf8', timeout: 1_900_000, env: { ...process.env, SOFT: '1' } });
  console.log(r.stdout, r.stderr);
  expect(r.stdout).toContain('SOUND-FILM DONE');
}, 2_000_000);

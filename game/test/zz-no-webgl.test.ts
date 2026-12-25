// Carried for two runs on GitHub's machine only, where the build has the painted land; removed before the pull request.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

test('the browser script on the painted build', () => {
  const r = spawnSync('pnpm', ['exec', 'tsx', 'game/e2e/no-webgl.ts', 'game/dist/shots'], { cwd: fileURLToPath(new URL('../..', import.meta.url)), env: { ...process.env, E2E_SOFT: '1' }, encoding: 'utf8', timeout: 600_000 });
  console.log(r.stdout, r.stderr);
  expect(r.status).toBe(0);
}, 700_000);

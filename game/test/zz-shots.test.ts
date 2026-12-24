// temporary, never lands: the landscape e2e and window pictures drawn in software on a machine without a GPU
import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

it('proves the landscape phone', { timeout: 20 * 60_000 }, () => {
  const r = spawnSync('node_modules/.bin/tsx', ['game/e2e/landscape.ts'], { env: { ...process.env, E2E_SOFT: '1', E2E_GPU: '' }, stdio: 'inherit', timeout: 19 * 60_000 });
  expect(r.status).toBe(0);
});

it('takes the window pictures', { timeout: 30 * 60_000 }, () => {
  const env = { ...process.env, E2E_SOFT: '1', E2E_GPU: '', DIST: 'game/dist', CAP_UNTIL: String(Math.floor(Date.now() / 1000) + 26 * 60), ONLY: 'mphone' };
  const r = spawnSync('node_modules/.bin/tsx', ['shots-tmp/cap.ts', 'shots-tmp/plan.json', 'game/dist/shots'], { env, stdio: 'inherit', timeout: 29 * 60_000 });
  console.log(`cap exit ${r.status}`);
});

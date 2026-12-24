// temporary, never lands: a phone bag still and the bag window's e2e on a machine without a GPU
import { spawnSync } from 'node:child_process';
import { it } from 'vitest';

it('takes the window pictures', { timeout: 20 * 60_000 }, () => {
  const env = { ...process.env, E2E_SOFT: '1', E2E_GPU: '', DIST: 'game/dist', CAP_UNTIL: String(Math.floor(Date.now() / 1000) + 17 * 60), ONLY: 'phone' };
  const r = spawnSync('node_modules/.bin/tsx', ['shots-tmp/cap.ts', 'shots-tmp/plan.json', 'game/dist/shots'], { env, stdio: 'inherit', timeout: 19 * 60_000 });
  console.log(`cap exit ${r.status}`);
});

it('runs the bag window e2e (its words printed, never failing the job)', { timeout: 30 * 60_000 }, () => {
  const r = spawnSync('node_modules/.bin/tsx', ['game/e2e/bagwin.ts'], { env: { ...process.env, E2E_SOFT: '1', E2E_GPU: '' }, encoding: 'utf8', maxBuffer: 1 << 25, timeout: 29 * 60_000 });
  console.log(`E2E-OUT exit ${r.status}\n${(r.stdout ?? '').split('\n').filter((l) => /Over|FAIL|fail|✗/.test(l)).join('\n')}\nE2E-ERR\n${(r.stderr ?? '').slice(-2500)}`);
});

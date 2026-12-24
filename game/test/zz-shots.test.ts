// temporary, never lands: the tree's browser test on this branch with a probe at the wheel
import { spawnSync } from 'node:child_process';
import { it } from 'vitest';

it('probes the tree wheel', { timeout: 30 * 60_000 }, () => {
  const env = { ...process.env, E2E_SOFT: '1', E2E_GPU: '' };
  const r = spawnSync('node_modules/.bin/tsx', ['game/e2e/tree.ts', 'game/dist/shots'], { env, stdio: 'inherit', timeout: 29 * 60_000 });
  console.log(`tree exit ${r.status}`);
});

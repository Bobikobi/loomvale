// temporary, never lands: window pictures drawn in software on a machine without a GPU (layout and text only)
import { spawnSync } from 'node:child_process';
import { it } from 'vitest';

it('takes the window pictures', { timeout: 37 * 60_000 }, () => {
  const env = { ...process.env, E2E_SOFT: '1', E2E_GPU: '', DIST: 'game/dist', CAP_UNTIL: String(Math.floor(Date.now() / 1000) + 33 * 60), ONLY: 'mphone,mrooms,mdesk' };
  const r = spawnSync('node_modules/.bin/tsx', ['shots-tmp/cap.ts', 'shots-tmp/plan.json', 'game/dist/shots'], { env, stdio: 'inherit', timeout: 36 * 60_000 });
  console.log(`cap exit ${r.status}`);
});

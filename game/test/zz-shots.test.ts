// temporary, never lands: stills of the round buttons over bright ground, drawn in software
import { spawnSync } from 'node:child_process';
import { it } from 'vitest';

it('takes the button pictures', { timeout: 20 * 60_000 }, () => {
  const env = { ...process.env, E2E_SOFT: '1', E2E_GPU: '', DIST: 'game/dist', CAP_UNTIL: String(Math.floor(Date.now() / 1000) + 17 * 60), ONLY: 'mphone,mdesk' };
  const r = spawnSync('node_modules/.bin/tsx', ['shots-tmp/cap.ts', 'shots-tmp/plan.json', 'game/dist/shots'], { env, stdio: 'inherit', timeout: 19 * 60_000 });
  console.log(`cap exit ${r.status}`);
});

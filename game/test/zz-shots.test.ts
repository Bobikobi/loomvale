// temporary, never lands: the round buttons' stills on the branch, drawn in software, and its test
import { spawnSync } from 'node:child_process';
import { it } from 'vitest';

for (const only of ['mphone', 'mshort', 'mdesk'])
  it(`takes ${only}`, { timeout: 30 * 60_000 }, () => {
    const env = { ...process.env, E2E_SOFT: '1', E2E_GPU: '', DIST: 'game/dist', CAP_UNTIL: String(Math.floor(Date.now() / 1000) + 26 * 60), ONLY: only };
    const r = spawnSync('node_modules/.bin/tsx', ['shots-tmp/cap.ts', 'shots-tmp/plan.json', 'game/dist/shots'], { env, stdio: 'inherit', timeout: 29 * 60_000 });
    console.log(`cap exit ${r.status}`);
  });

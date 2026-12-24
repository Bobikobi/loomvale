// temporary, never lands: the tending script with its day summary opening late, old and mended
import { spawnSync } from 'node:child_process';
import { it } from 'vitest';

for (const which of ['old', 'new'])
  it(`plays ${which}`, { timeout: 12 * 60_000 }, () => {
    const env = { ...process.env, E2E_SOFT: '1', E2E_GPU: '' };
    const r = spawnSync('node_modules/.bin/tsx', [`game/e2e/zz-tend-${which}.ts`, `shots-tend-${which}`], { env, encoding: 'utf8', timeout: 11 * 60_000 });
    console.log(`TEND ${which} exit ${r.status}`);
    console.log(`TEND ${which} ${(r.stdout + r.stderr).split('\n').filter((l) => /stand|fail|passed|Error|no /i.test(l)).slice(0, 12).join('\nTEND ')}`);
  });

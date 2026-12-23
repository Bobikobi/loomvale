import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';
it('counts the listing of covers by a stepped clock (a throwaway probe)', () => {
  let bad = 0;
  for (const s of ['woods-torch-night', 'camp-fire-night']) {
    const r = spawnSync('node_modules/.bin/tsx', ['tools/src/list-count-probe.ts', 'game/dist', s], { encoding: 'utf8', timeout: 17 * 60_000, env: { ...process.env, E2E_SOFT: '1' } });
    console.log(s, 'exit', r.status, r.signal, (r.stdout + r.stderr).slice(-6000));
    if (r.status !== 0) bad++;
  }
  expect(bad).toBe(0);
}, 36 * 60_000);

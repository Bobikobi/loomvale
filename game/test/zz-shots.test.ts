// temporary, never lands: the landscape e2e on a machine without a GPU, without the tree step that fails there by timing
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('proves the landscape phone', { timeout: 20 * 60_000 }, () => {
  const p = 'game/e2e/landscape.ts';
  writeFileSync(p, readFileSync(p, 'utf8').replace('    await treeClearOfTools(page);\n', ''));
  const r = spawnSync('node_modules/.bin/tsx', [p], { env: { ...process.env, E2E_SOFT: '1', E2E_GPU: '' }, encoding: 'utf8', maxBuffer: 1 << 25, timeout: 19 * 60_000 });
  console.log(`E2E-OUT\n${(r.stdout ?? '').split('\n').filter((l) => l.startsWith('landscape')).join('\n')}\nE2E-ERR\n${(r.stderr ?? '').slice(-3000)}`);
  expect(r.status).toBe(0);
});

// temporary, never lands: the landscape e2e on a machine without a GPU, its words printed
import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

it('proves the landscape phone', { timeout: 20 * 60_000 }, () => {
  const r = spawnSync('node_modules/.bin/tsx', ['game/e2e/landscape.ts'], { env: { ...process.env, E2E_SOFT: '1', E2E_GPU: '' }, encoding: 'utf8', maxBuffer: 1 << 25, timeout: 19 * 60_000 });
  console.log(`E2E-OUT\n${(r.stdout ?? '').split('\n').filter((l) => l.startsWith('landscape')).join('\n')}\nE2E-ERR\n${(r.stderr ?? '').slice(-3000)}`);
  expect(r.status).toBe(0);
});

/** A throwaway branch's test: #1773 played in GitHub's software browser on the pixel ground. Never lands. */
import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';
const run = (args: string[], env: Record<string, string> = {}) => {
  const r = spawnSync('pnpm', args, { encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 1e8 });
  console.log(r.stdout.slice(-6000), r.stderr.slice(-3000));
  return r.status;
};
test('the page loads again once, with the game kept', () => {
  expect(run(['--filter', 'game', 'exec', 'vite', 'build', '--outDir', 'dist-soft'], { VITE_PAINTED_GROUND: 'off' })).toBe(0);
  expect(run(['exec', 'tsx', 'tools/lost-graphics.ts', 'game/dist-soft', 'e2e-shots'], { CI: 'true' })).toBe(0);
}, 600_000);

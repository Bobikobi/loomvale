/** A throwaway branch's test: #1794 and #1774's task box played in GitHub's software browser on the pixel ground. Never lands. */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
const run = (args: string[], env: Record<string, string> = {}) => {
  const r = spawnSync('pnpm', args, { encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 1e8 });
  console.log(r.stdout.slice(-6000), r.stderr.slice(-3000));
  return r.status;
};
const picture = (file: string) => existsSync(file) && console.log(`PICTURE ${file} ${readFileSync(file).toString('base64')} END`);
test('the task box on the phone, then the page that loads again', () => {
  expect(run(['--filter', 'game', 'exec', 'vite', 'build', '--outDir', 'dist-soft'], { VITE_PAINTED_GROUND: 'off' })).toBe(0);
  const look = run(['exec', 'tsx', 'tools/look-phone.ts', 'look-shots'], { CI: 'true', LOOK_DIST: 'game/dist-soft' });
  for (const f of ['phone', 'desktop', 'hud-phone-failed', 'hud-desktop-failed']) picture(`look-shots/${f}.png`);
  const lost = run(['exec', 'tsx', 'tools/lost-graphics.ts', 'game/dist-soft', 'e2e-shots'], { CI: 'true' });
  picture('e2e-shots/3-young.png');
  expect([look, lost]).toEqual([0, 0]);
}, 900_000);

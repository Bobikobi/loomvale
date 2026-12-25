// felled-row.ts <dist> <outdir>   a rig, not for landing: a kit oak is felled at noon on a stepped clock; pictures of it standing, trunk down, 1 s later, 5 s later, the young tree, grown back. Prints the shade's alpha and the tree's drawing at each.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { landIn, placeScript } from '../src/counter-record';
import { BUSY, FROZEN_CLOCK, MOVING_HOLDS, QUIET_ROLLS, SEEDED_RANDOM } from '../src/stepped-clock';
import { TWEEN_PIN } from '../src/pixel-compare';

const [dist, out] = process.argv.slice(2) as [string, string];
mkdirSync(out, { recursive: true });
process.env.E2E_NO_MAIN = '1';
const opening = (await import('../../game/e2e/opening')).IN_PAGE;
const local = await serve(resolve(dist));
const browser = await Browser.launch();
try {
  const page = await browser.newPage(DESKTOP_1080);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SEEDED_RANDOM });
  await wake(page, local.url, 'core/west-bank', `&sky=clear&cloud=0&hold=${[...MOVING_HOLDS, 'nomist'].join(',')}`);
  await page.eval(opening);
  await closeBoxes(page);
  await page.eval(QUIET_ROLLS);
  for (let k = 0; k < 120; k++) { await sleep(500); if ((await page.eval<number>(BUSY)) === 0 && k > 6) break; }
  await page.eval(FROZEN_CLOCK);
  const oaks = await page.eval<[string, number, number][]>(`(() => { const w = window.__game.world; return [...w.nodes].filter(([, s]) => /props\\/(tree_oak|oak_\\w+)$/.test(s.texture.key)).map(([id]) => [id, w.b.instances[id].x, w.b.instances[id].y]); })()`);
  console.log(`oaks: ${JSON.stringify(oaks)}`);
  const pick = process.env.OAK ? oaks.find((o) => o[0] === process.env.OAK) : oaks[0];
  if (!pick) throw new Error('no kit oak stands on this land');
  const [id, ox, oy] = pick;
  const at: [number, number] = [ox + 2, oy + 1];
  await page.eval(placeScript(at));
  await landIn(page, at, 'the oak');
  await page.eval('(window.__painted.setMinute(720), 1)');
  // 0.1 s a step, the longest the game takes whole: a step costs seconds on GitHub's software drawing
  const STEP_MS = 100;
  const t0 = Date.now();
  const run = async (ms: number): Promise<void> => { for (let t = 0; t < ms; t += STEP_MS) { await page.eval(`window.__step(${STEP_MS})`); await sleep(5); } };
  await run(500);
  // the game's tweens read Date.now, which the frozen clock sets back: without this the falling trunk never falls
  await page.eval(TWEEN_PIN);
  await run(1000);
  await closeBoxes(page);
  let n = 0;
  const shot = async (name: string): Promise<void> => {
    const f = await page.eval<{ x: number; y: number; key: string; shade: (number | string)[] }>(`(() => { const w = window.__game.world, s = w.nodes.get(${JSON.stringify(id)}), v = w.cameras.main.worldView, z = innerWidth / v.width;
      const q = (window.__painted.woods?.shades ?? []).filter((e) => Math.abs(e.x - s.x) < 6 && Math.abs(e.y - s.y) < 6);
      return { x: (s.x - v.x) * z, y: (s.y - v.y) * z, key: s.texture.key, shade: q.length ? q.map((e) => e.im.alpha) : ['none laid'] }; })()`);
    const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
    const clip = { x: Math.max(0, Math.min(1920 - 760, Math.round(f.x - 380))), y: Math.max(0, Math.min(1080 - 640, Math.round(f.y - 440))), width: 760, height: 640, scale: 1 };
    const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png', clip });
    writeFileSync(join(out, `${++n}-${name}.png`), Buffer.from(r.data, 'base64'));
    console.log(`${Math.round((Date.now() - t0) / 1000)} s ${name}: ${f.key}, the shade's alpha ${f.shade.join(' ')}`);
  };
  const till = (ms: number): string => `(() => { const s = window.__game.session; s.state.nodes[${JSON.stringify(id)}] = { ...(s.state.nodes[${JSON.stringify(id)}] ?? {}), readyAt: s.tick + ${ms} }; return 1; })()`;
  await shot('standing');
  // the game's own end of the work: the stump under a falling copy of the tree
  await page.eval(till(120_000));
  await page.eval(`(() => { const w = window.__game.world, s = window.__game.session; w.finishWork(s, { node: ${JSON.stringify(id)}, kind: 'fell', facing: 'left' }, true); return 1; })()`);
  await run(600);
  await shot('trunk-down');
  await run(1000);
  await shot('one-second-later');
  await run(4000);
  await shot('five-seconds-later');
  await page.eval(till(8000));
  await run(3000);
  await shot('young-tree');
  await page.eval(till(-1));
  await run(2000);
  await shot('grown-back');
  console.log('FELLED-ROW DONE');
} finally {
  await browser.close().catch(() => undefined);
  local.server.close();
}

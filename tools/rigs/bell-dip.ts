/** One stroke of the bell at the town's old lantern at 00:00, she beside it: what the pool fills over 180 stepped frames, with and without the stroke. E2E_GPU=1 pnpm exec tsx tools/rigs/bell-dip.ts DIST OUT */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadavg } from 'node:os';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { landIn, placeScript } from '../src/counter-record';
import { SKY_QUERY } from '../src/feel-scenes';
import { BUSY, FROZEN_CLOCK, MOVING_HOLDS, QUIET_ROLLS, SEEDED_RANDOM, STEP_MS } from '../src/stepped-clock';

const [dist, out] = [resolve(process.argv[2]!), resolve(process.argv[3]!)];
mkdirSync(out, { recursive: true });
const KEYS = ['boxCard', 'fill', 'casters', 'casterKept', 'steadyFill', 'steadyWait', 'redraw', 'rasterLaid', 'gpuFill'];
process.env.E2E_NO_MAIN = '1';
const { IN_PAGE } = await import('../../game/e2e/opening');
const local = await serve(dist);
const browser = await Browser.launch();
try {
  const page = await browser.newPage(DESKTOP_1080);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__realNow = performance.now.bind(performance);${SEEDED_RANDOM}` });
  await wake(page, local.url, 'core/west-bank', `${SKY_QUERY}&hold=${MOVING_HOLDS.join(',')}`);
  await page.eval(IN_PAGE);
  await closeBoxes(page);
  await page.eval(QUIET_ROLLS);
  for (let k = 0; k < 120; k++) { await sleep(500); if ((await page.eval<number>(BUSY)) === 0 && k > 6) break; }
  await page.eval(FROZEN_CLOCK);
  const step = (n: number) => page.eval(`(() => { for (let i = 0; i < ${n}; i++) window.__step(${STEP_MS}); return 1; })()`);
  const at: [number, number] = [22, 5];
  await page.eval(placeScript(at));
  await landIn(page, at, 'bell');
  await page.eval(`(window.__painted.setMinute(0), 1)`);
  for (let i = 0; i < 400; i++) { await step(1); await sleep(20); if (await page.eval<boolean>(`(() => { const d = Math.abs(window.__painted.litMinute) % 1440; return Math.min(d, 1440 - d) <= 6 && window.__game.world.night > 0.15; })()`)) break; if (i === 399) throw new Error('the hour did not come in'); }
  for (let i = 0; i < 60; i++) { await sleep(100); await step(3); }
  const lamps = await page.eval<string>(`JSON.stringify({ bell: window.__game.world.bellLamps.map((b) => [b.lamp.x, b.lamp.y, !!b.glow]), night: window.__game.world.night, pos: window.__game.session.pos, pool: !!window.__game.world.pool, lights: window.__game.world.pool.lastLights.length })`);
  console.log(lamps);
  const run = (stroke: boolean) => page.eval<{ rows: number[][] }>(`(() => {
    const w = window.__game.world, c = w.pool.counters, K = ${JSON.stringify(KEYS)}, rows = [];
    if (${stroke}) w.bellAt = w.time.now;
    for (let i = 0; i < 180; i++) {
      const was = K.map((k) => c[k]), t = window.__realNow();
      window.__step(${STEP_MS});
      const ms = window.__realNow() - t;
      const glow = w.bellLamps[0]?.lamp.keeps ?? 1;
      rows.push([...K.map((k, j) => c[k] - was[j]), ms, glow]);
    }
    return { rows };
  })()`);
  const all: Record<string, number[][]> = {};
  for (const n of [1, 2, 3]) for (const s of [false, true]) {
    const name = `${s ? 'stroke' : 'still'}${n}`;
    const { rows } = await run(s);
    all[name] = rows;
    const sum = KEYS.map((k, j) => `${k} ${rows.reduce((a, r) => a + r[j]!, 0)}`).join('  ');
    const ms = rows.map((r) => r[KEYS.length]!);
    const worst = ms.indexOf(Math.max(...ms));
    console.log(`${name}: ${sum}  bodies ${rows.reduce((a, r) => a + r[2]! - r[3]!, 0)}  longest ${ms[worst]!.toFixed(1)} ms at frame ${worst}  over50 ${ms.filter((m) => m > 50).length}  lowest ${Math.min(...rows.map((r) => r[KEYS.length + 1]!)).toFixed(2)}  load ${loadavg()[0]!.toFixed(1)}`);
    await sleep(500);
  }
  // the numbers first, so a broken film does not lose them
  writeFileSync(`${out}/rows.json`, JSON.stringify({ keys: [...KEYS, 'ms', 'keeps'], lamps: JSON.parse(lamps), all }));
  // the film: one stroke, 160 stepped frames (2.67 s) at the screen's own size, 1 frame = 1/60 s of game time; frame 000 is the lantern at rest, which is develop's picture
  mkdirSync(`${out}/frames`, { recursive: true });
  await page.screenshot(`${out}/frames/f000.png`);
  await page.eval(`(() => { const w = window.__game.world; w.bellAt = w.time.now; return 1; })()`);
  for (let f = 1; f <= 160; f++) { await step(1); await page.screenshot(`${out}/frames/f${String(f).padStart(3, '0')}.png`); }
} finally {
  await browser.close();
  local.server.close();
}

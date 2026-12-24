// soles-count.ts <base dist> <head dist> <outdir> [runs a side=3]   a rig, not for landing: the guard's count for a shade taken at the soles (#2039). The player beside the oak at 29,18, a fire at 30,18, 22:30, no hand light.
// The drawn body is led along one path in both builds, a step a frame: over the shade's edge at a walk (2.6 art px), slowly along the edge (0.3), and standing 180 frames at three places of the edge.
// Counts only, any load. Bars: on every leg the head's body fills, standing pieces' fills, redraws, framebuffers and keepCalls are no more than the base's most.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { resolve } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { ART_PX } from '../../game/src/walking';
import { SETTLED } from '../src/painted-gate';
import { BUSY, knownHolds } from '../src/pixel-compare';
import { pageQuery, readStills } from '../src/still-list';
import { stillSceneWrite } from '../src/still-scene';

const [base, head, outdir] = process.argv.slice(2) as [string, string, string];
const runs = Number(process.argv[5] ?? 3);
if (!outdir || ![base, head].every((d) => existsSync(resolve(d, 'index.html')))) { console.error('usage: soles-count.ts <base dist> <head dist> <outdir> [runs]'); process.exit(2); }
mkdirSync(outdir, { recursive: true });
type P = readonly [number, number];
const line = (a: P, b: P, px: number): P[] => { const n = Math.max(1, Math.round((Math.hypot(b[0] - a[0], b[1] - a[1]) * 64) / px)); return Array.from({ length: n }, (_, i) => [a[0] + ((b[0] - a[0]) * (i + 1)) / n, a[1] + ((b[1] - a[1]) * (i + 1)) / n]); };
const stand = (p: P): P[] => Array.from({ length: 180 }, () => p);
const over = [...line([29.5, 19.5], [29.5, 17.8], 2.6), ...line([29.5, 17.8], [29.5, 19.5], 2.6)];
const LEGS: [string, P[]][] = [
  ['over the edge at a walk', [...over, ...over]],
  ['slowly along the edge', line([28.5, 18.5], [30.5, 18.5], 0.3)],
  ['standing, near edge', stand([29.5, 18.5])],
  ['standing, just before it', stand([29.5, 18.7])],
  ['standing, far edge', stand([29.5, 17.95])],
];
/** a row a drawn frame of a leg: leg, body fills, standing pieces' fills, redraws, framebuffers, keepCalls. Between legs the body waits 40 frames at the next leg's start, not counted. */
const RECORD = `(() => {
  const G = window.__game.game, w = window.__game.world, gl = G.renderer.gl, legs = ${JSON.stringify(LEGS.map(([, p]) => p))};
  if (!w.pool) return 'no night pool'; const S = window.__c = { rows: [], done: false, fault: '' }; w.pool.why = true; let fbo = 0;
  const f = gl.createFramebuffer; gl.createFramebuffer = function (...a) { fbo++; return f.apply(this, a); };
  const sum = (p) => Object.values(p.bodyWho).reduce((a, b) => a + (b[0] || 0), 0);
  const step = G.loop.callback; if (typeof step !== 'function') return 'no game step';
  let leg = 0, k = -40;
  G.loop.callback = function (...a) {
    if (S.done) return step.apply(this, a);
    const at = legs[leg][Math.max(0, k)], p = w.pool, c = p.counters;
    w.body.x = at[0] * ${ART_PX}; w.body.y = at[1] * ${ART_PX}; w.drawBody();
    const n = sum(p), s = c.steadyFill || 0, r = c.redraw || 0, q = c.keepCalls || 0, b = fbo;
    try { return step.apply(this, a); }
    finally {
      if (Math.abs(w.body.x - at[0] * ${ART_PX}) + Math.abs(w.body.y - at[1] * ${ART_PX}) > 0.01) S.fault = 'the body left the path';
      if (k >= 0) S.rows.push([leg, sum(p) - n, (c.steadyFill || 0) - s, (c.redraw || 0) - r, fbo - b, (c.keepCalls || 0) - q]);
      if (++k >= legs[leg].length) { leg++; k = -40; if (leg >= legs.length) S.done = true; }
    }
  };
  return '';
})()`;
const WHAT = ['body fills', "standing pieces' fills", 'redraws', 'framebuffers', 'keepCalls'];
const got: { base: number[][][]; head: number[][][] } = { base: [], head: [] };
const servers = [await serve(resolve(base)), await serve(resolve(head))];
try {
  for (let n = 0; n < runs * 2; n++) {
    const side = ((n + 1) >> 1) % 2 ? 'head' : 'base';
    const browser = await Browser.launch(), stop = setTimeout(() => void browser.close(), 240_000);
    try {
      const page = await browser.newPage(DESKTOP_1080);
      const scene = readStills([{ name: 's', at: [29, 18], hour: '22:30', sky: 'clear', cloud: 0, fire: [30, 18], moving: true }], knownHolds())[0]!;
      await wake(page, servers[side === 'base' ? 0 : 1]!.url, 'core/west-bank', pageQuery(scene));
      await page.eval(`(() => { const g = window.__game, q = g.session, w = g.world; w.skyForce = 'clear'; q.pos = [29, 18]; q.report(q.pos, false, 'walk'); ${stillSceneWrite({ minute: 1350, fire: { at: [30, 18], lit: true } })}; w.refresh(); w.placePlayer(29, 18); return 1; })()`);
      let calm = 0;
      for (const end = Date.now() + 90_000; calm < 3; ) {
        if (Date.now() > end) throw new Error('did not settle');
        await sleep(500); await closeBoxes(page);
        calm = (await page.eval<boolean>(SETTLED)) && (await page.eval<number>(BUSY)) === 0 ? calm + 1 : 0;
      }
      const fault = await page.eval<string>(RECORD); if (fault) throw new Error(fault);
      for (const end = Date.now() + 120_000; !(await page.eval<boolean>('window.__c.done')); ) { if (Date.now() > end) throw new Error('the path did not end'); await sleep(500); }
      const c = await page.eval<{ rows: number[][]; fault: string }>('window.__c'); if (c.fault) throw new Error(c.fault);
      const sums = LEGS.map((_, l) => WHAT.map((__, m) => c.rows.filter((r) => r[0] === l).reduce((a, r) => a + r[m + 1]!, 0)));
      writeFileSync(`${outdir}/n${n + 1}-${side}.json`, JSON.stringify(c.rows)); got[side].push(sums);
      console.log(`run ${n + 1} ${side}: load ${loadavg()[0]!.toFixed(1)}, ${c.rows.length} frames; ${LEGS.map(([l], i) => `${l} ${sums[i]!.join('/')}`).join('; ')}`);
    } catch (e) { console.log(`run ${n + 1} ${side}: NOT VALID, ${String(e).slice(0, 300)}`); }
    finally { clearTimeout(stop); await browser.close().catch(() => {}); }
  }
} finally { for (const s of servers) s.server.close(); }
if (got.base.length < runs || got.head.length < runs) { console.log('NOT MEASURED: a run is missing'); process.exit(4); }
if ([...got.base, ...got.head].some((r) => r[0]![0] === 0)) { console.log('NOT MEASURED: a walk filled no body, so the pool did not light the player'); process.exit(4); }
let bad = 0;
LEGS.forEach(([l], i) => WHAT.forEach((w, m) => { const b = got.base.map((r) => r[i]![m]!), h = got.head.map((r) => r[i]![m]!), ok = Math.max(...h) <= Math.max(...b); if (!ok) bad++; console.log(`${l}, ${w}: develop ${b.join(' ')}, head ${h.join(' ')}: ${ok ? 'holds' : 'OVER'}`); }));
process.exit(bad ? 1 : 0);

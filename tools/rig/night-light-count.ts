/**
 * night-light-count.ts <outdir> <name>=<dist> [<name>=<dist> ...]   a rig, not for landing: the speed guard's counts for the jump of a crown's light (#2059) and the bars (#2062).
 *
 * Names it knows: develop, develop2 (the same build again: how far two runs of one build lie apart), light (#2059), shade (#2062), both, and light2, shade2, both2 (each the same build once more). Any subset in one command, in any order; each build's
 * numbers stay in <outdir>/<name>.json, and every command judges all the builds it finds in <outdir>. So: four commands one after another into one folder, or one command with all.
 *
 * Counts only, no milliseconds. The stepped clock and the seeded random: every build stands on the same steps. West bank, 22:00, clear, a torch in the hand; the body is led along one path
 * through the grove south of the ruin, 2.6 art px a step, then stands 180 steps (the first 60 are not counted). A row a step: draws, framebuffers, uploads and what each pool counter did.
 * Pictures: two rows of 24 steps in a row, where one tree's crown turned bright at once (trees 421 and 397), cut round that tree: <outdir>/<name>-a-NN.png and -b-NN.png.
 * RIG_TRY=1: a short try of the script itself (a tenth of the steps, two pictures a row, any renderer): its numbers judge nothing.
 * The last line is `NIGHT-LIGHT-COUNT DONE exit N`: 0 every bar held, 1 a bar was passed (the numbers stand), 2 bad use, 3 a build was not counted.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep, type Page } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { ART_PX } from '../../game/src/walking';
import { GROUND_IN, landIn, placeScript } from '../src/counter-record';
import { RECORDER } from '../src/feel-record';
import { BUSY, FROZEN_CLOCK, MOVING_HOLDS, QUIET_ROLLS, SEEDED_RANDOM, STEP_MS } from '../src/stepped-clock';

const NAMES = ['develop', 'develop2', 'light', 'light2', 'shade', 'shade2', 'both', 'both2'];
const [outdir, ...rest] = process.argv.slice(2);
const builds = rest.map((r) => [r.slice(0, r.indexOf('=')), r.slice(r.indexOf('=') + 1)] as [string, string]);
if (!outdir || !builds.length || builds.some(([n, d]) => !NAMES.includes(n) || !existsSync(resolve(d, 'index.html')))) {
  console.error(`usage: night-light-count.ts <outdir> <name>=<dist> ...   names: ${NAMES.join(', ')}; a dist holds index.html`);
  process.exit(2);
}
const TRY = process.env.RIG_TRY === '1';
if (!TRY) process.env.E2E_GPU ??= '1';
process.env.E2E_NO_MAIN = '1';
mkdirSync(outdir, { recursive: true });
const say = (line: string): void => {
  console.log(line);
  appendFileSync(join(outdir, 'log.txt'), `${line}\n`);
};

type P = [number, number];
/** The body's place in tiles for a foot at this art px of the painting: the painting starts one tile in, and the foot is drawn half a tile under the body. */
const tileAt = (x: number, y: number): P => [(x + 64) / 64, (y + 32) / 64];
const SPEED = TRY ? 26 : 2.6;
const TURNS: P[] = [[1710, 830], [1710, 1230], [1900, 1062], [1480, 1062], [1480, 850], [1860, 1180]];
const path: P[] = [TURNS[0]!];
const legAt: number[] = [];
for (let i = 1; i < TURNS.length; i++) {
  legAt.push(path.length);
  const [a, b] = [TURNS[i - 1]!, TURNS[i]!];
  const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / SPEED);
  for (let k = 1; k <= n; k++) path.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
}
const WALKED = path.length;
const STAND = TRY ? 18 : 180;
const STAND_SKIP = STAND / 3;
for (let k = 0; k < STAND; k++) path.push(TURNS.at(-1)!);
const ROW = TRY ? 2 : 24;
/** first step of each row of pictures, and the tree's middle in art px of the painting */
const near = (leg: number, x: number, y: number): number => {
  let best = legAt[leg]!;
  for (let k = best; k < (legAt[leg + 1] ?? WALKED); k++) if (Math.hypot(path[k]![0] - x, path[k]![1] - y) < Math.hypot(path[best]![0] - x, path[best]![1] - y)) best = k;
  return best - ROW / 2;
};
const ROWS: { id: string; from: number; tree: P }[] = [
  { id: 'a', from: near(0, 1710, 1128), tree: [1701, 1152] },
  { id: 'b', from: near(4, 1727, 1065), tree: [1770, 1076] },
];

interface Beat { draws: number; fbos: number; ups: number; off: number; pool: Record<string, number> }
interface Count { beats: Beat[]; renderer: string }

/** Leads the body: put on its place before every step of the game, the session's tile with it (the walk takes a body on another tile back to the session's), read again after it. */
const LEAD = `(() => {
  const G = window.__game.game, w = window.__game.world, step = G.loop.callback;
  if (typeof step !== 'function') throw new Error('no game step'); if (!w.pool) throw new Error('no night pool');
  window.__at = null;
  G.loop.callback = function (...a) { const p = window.__at; if (p) { const t = [Math.floor(p[0] / ${ART_PX}), Math.floor(p[1] / ${ART_PX})], q = window.__game.session; q.pos = t; q.state.player.at = [...t]; w.body.x = p[0]; w.body.y = p[1]; w.drawBody(); } return step.apply(this, a); };
  return 1;
})()`;
const beatAt = (p: P): string => {
  const [tx, ty] = tileAt(p[0], p[1]);
  return `(() => {
  const w = window.__game.world, T = window.__feelTotals, c = () => ({ ...w.pool.counters });
  const a = c(), d = T.calls, f = T.fbos, u = T.ups; window.__at = [${tx * ART_PX}, ${ty * ART_PX}];
  window.__step(${STEP_MS});
  const b = c(), pool = {};
  for (const k of Object.keys(b)) if (typeof b[k] === 'number' && !/Ms$/.test(k) && b[k] !== (a[k] || 0)) pool[k] = b[k] - (a[k] || 0);
  return { draws: T.calls - d, fbos: T.fbos - f, ups: T.ups - u, off: Math.abs(w.body.x - window.__at[0]) + Math.abs(w.body.y - window.__at[1]), pool };
})()`;
};

async function picture(page: Page, tree: P, file: string): Promise<void> {
  // the painting's art px on the screen, from the camera's own view (world px: four art px, one tile in)
  const box = await page.eval<[number, number, number]>(`(() => { const v = window.__game.world.cameras.main.worldView, z = innerWidth / v.width; return [(${(tree[0] + 64) / 4} - v.x) * z, (${(tree[1] + 64) / 4} - v.y) * z, innerWidth]; })()`);
  const [w, h] = [720, 600];
  const clip = { x: Math.max(0, Math.min(1920 - w, Math.round(box[0] - w / 2))), y: Math.max(0, Math.min(1080 - h, Math.round(box[1] - h / 2))), width: w, height: h, scale: 1 };
  const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
  const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png', clip });
  writeFileSync(file, Buffer.from(r.data, 'base64'));
}

async function count(name: string, dist: string): Promise<Count> {
  const openingInPage = (await import('../../game/e2e/opening')).IN_PAGE;
  const local = await serve(resolve(dist));
  let browser: Browser | undefined;
  let late = false;
  const stop = setTimeout(() => {
    late = true;
    void browser?.close().catch(() => undefined);
  }, TRY ? 2_400_000 : 420_000);
  try {
    browser = await Browser.launch();
    const page = await browser.newPage(DESKTOP_1080);
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SEEDED_RANDOM });
    await wake(page, local.url, 'core/west-bank', `&sky=clear&cloud=0&held=torch&hold=${MOVING_HOLDS.join(',')}`);
    const renderer = await page.eval<string>(`(() => { const g = window.__game.game.renderer.gl, e = g.getExtension('WEBGL_debug_renderer_info'); return e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'unknown'; })()`);
    if (process.env.E2E_GPU === '1' && /swiftshader|llvmpipe/i.test(renderer)) throw new Error(`the renderer is ${renderer}, not a graphics card`);
    await page.eval(openingInPage);
    await closeBoxes(page);
    await page.eval(QUIET_ROLLS);
    for (let k = 0; k < 120; k++) {
      await sleep(500);
      if ((await page.eval<number>(BUSY)) === 0 && k > 6) break;
    }
    await page.eval(FROZEN_CLOCK);
    const first = tileAt(...path[0]!);
    const at: P = [Math.floor(first[0]), Math.floor(first[1])];
    await page.eval(placeScript(at));
    await landIn(page, at, 'the grove');
    await page.eval('(window.__painted.setMinute(1320), 1)');
    const steps = async (n: number): Promise<void> => {
      for (let k = 0; k < n; k++) {
        await page.eval(`window.__step(${STEP_MS})`);
        await sleep(12);
      }
    };
    for (let k = 0; !(await page.eval<boolean>('Math.abs(window.__painted.litMinute - 1320) <= 6 && !!window.__game.world.pool')); k++) {
      if (k > 400) throw new Error('the light of 22:00 did not come');
      await steps(1);
    }
    await page.eval('(window.__game.world.lightLantern(), 1)');
    await steps(30);
    if (!(await page.eval<boolean>('window.__game.world.lanternFor !== undefined'))) throw new Error('no light in the hand');
    await closeBoxes(page);
    await page.eval(RECORDER);
    await page.eval(LEAD);
    // at the path's first place until nothing waits: 200 steps at least
    for (let k = 0; k < (TRY ? 20 : 200); k++) {
      await page.eval(beatAt(path[0]!));
      await sleep(15);
    }
    for (let k = 0; k < 60 && (await page.eval<number>(BUSY)) > 0; k++) {
      await page.eval(beatAt(path[0]!));
      await sleep(200);
    }
    const beats: Beat[] = [];
    for (let k = 0; k < path.length; k++) {
      beats.push(await page.eval<Beat>(beatAt(path[k]!)));
      const row = ROWS.find((r) => k >= r.from && k < r.from + ROW);
      if (row) await picture(page, row.tree, join(outdir!, `${name}-${row.id}-${String(k - row.from + 1).padStart(2, '0')}.png`));
      else await sleep(8);
    }
    const off = beats.findIndex((b) => b.off > 0.01);
    if (off >= 0) throw new Error(`the body left the path at step ${off}, by ${beats[off]!.off.toFixed(1)} art px, on ${beats.filter((b) => b.off > 0.01).length} steps of ${beats.length}`);
    if (!(await page.eval<boolean>('window.__game.world.lanternFor !== undefined'))) throw new Error('the light in the hand went out on the way');
    if (!(await page.eval<boolean>(GROUND_IN))) throw new Error('the land in the view is not all loaded');
    if (!beats.some((b) => b.pool.steadyFill)) throw new Error('no tree was lit on the walk');
    return { beats, renderer };
  } catch (err) {
    throw late ? new Error('stopped: the build took too long') : err;
  } finally {
    clearTimeout(stop);
    await browser?.close().catch(() => undefined);
    await new Promise<void>((ok) => local.server.close(() => ok()));
  }
}

let failed = 0;
for (const [name, dist] of builds) {
  const began = Date.now();
  try {
    const c = await count(name, dist);
    writeFileSync(join(outdir, `${name}.json`), JSON.stringify(c));
    say(`${name}: counted, ${c.beats.length} steps (${WALKED} walked, ${STAND} standing), ${((Date.now() - began) / 1000).toFixed(0)} s, ${c.renderer}`);
  } catch (err) {
    failed++;
    say(`${name}: NOT COUNTED, ${String((err as Error).message ?? err).slice(0, 600)}`);
  }
}

interface Sums { draws50: number; drawsMax: number; fbos: number; ups: number; pool: Record<string, number>; still: Record<string, number>; stillFbos: number; stillUps: number }
const add = (bs: Beat[]): Record<string, number> => {
  const o: Record<string, number> = {};
  for (const b of bs) for (const [k, v] of Object.entries(b.pool)) o[k] = (o[k] ?? 0) + v;
  return o;
};
const total = (bs: Beat[], k: 'fbos' | 'ups'): number => bs.reduce((n, b) => n + b[k], 0);
const got = new Map<string, Sums>();
for (const name of NAMES) {
  const file = join(outdir, `${name}.json`);
  if (!existsSync(file)) continue;
  const { beats } = JSON.parse(readFileSync(file, 'utf8')) as Count;
  const walk = beats.slice(0, WALKED), still = beats.slice(WALKED + STAND_SKIP);
  const d = walk.map((b) => b.draws).sort((a, b) => a - b);
  got.set(name, { draws50: d[d.length >> 1]!, drawsMax: d.at(-1)!, fbos: total(walk, 'fbos'), ups: total(walk, 'ups'), pool: add(walk), still: add(still), stillFbos: total(still, 'fbos'), stillUps: total(still, 'ups') });
}
const KEYS = ['steadyFill', 'steadyWait', 'steadyTurned', 'herCast', 'herFill', 'herReuse', 'redraw', 'fill'];
const list = (o: Record<string, number>): string => KEYS.map((k) => `${k} ${o[k] ?? 0}`).join(', ');
for (const [name, s] of got) {
  say(`${name} walk (${WALKED} steps): draws p50 ${s.draws50} max ${s.drawsMax}, framebuffers ${s.fbos}, uploads ${s.ups}; ${list(s.pool)}`);
  say(`${name} standing (${STAND - STAND_SKIP} steps): framebuffers ${s.stillFbos}, uploads ${s.stillUps}; ${list(s.still)}`);
}
writeFileSync(join(outdir, 'numbers.json'), JSON.stringify(Object.fromEntries(got), null, 1));

let over = 0;
const bar = (what: string, ok: boolean): void => {
  if (!ok) over++;
  say(`  ${ok ? 'PASS' : 'OVER'}  ${what}`);
};
const dev = got.get('develop');
const again = got.get('develop2');
if (dev) {
  /** develop's own most of its two runs */
  const most = (f: (s: Sums) => number): number => Math.max(f(dev), again ? f(again) : 0);
  /** "the same": two runs of one build lay up to 2.4% apart in uploads and 0.7% in shades (the try of 25.12, run 51688047571), so no more than 3% over develop's larger run */
  const SAME = 1.03;
  for (const name of ['light', 'light2', 'shade', 'shade2', 'both', 'both2']) {
    const s = got.get(name);
    if (!s) continue;
    say(`${name} against develop${again ? " (the larger of develop's two runs)" : ''}:`);
    const fills = most((d) => d.pool.steadyFill ?? 0);
    bar(`steady fills ${s.pool.steadyFill ?? 0} against ${fills} (at most +5%)`, (s.pool.steadyFill ?? 0) <= fills * 1.05);
    bar(`framebuffers ${s.fbos} against ${most((d) => d.fbos)} (no more)`, s.fbos <= most((d) => d.fbos));
    bar(`uploads ${s.ups} against ${most((d) => d.ups)} (the same: at most +3%, two runs of one build lie 2.4% apart)`, s.ups <= most((d) => d.ups) * SAME);
    if (!name.startsWith('shade')) {
      bar(`draws p50 ${s.draws50} against ${most((d) => d.draws50)} (at most +6)`, s.draws50 <= most((d) => d.draws50) + 6);
      bar(`draws max ${s.drawsMax} against ${most((d) => d.drawsMax)} (at most +16)`, s.drawsMax <= most((d) => d.drawsMax) + 16);
      bar(`standing: turned ${s.still.steadyTurned ?? 0} (0)`, !s.still.steadyTurned);
    }
    if (!name.startsWith('light')) bar(`shades made ${s.pool.herCast ?? 0} against ${most((d) => d.pool.herCast ?? 0)} (the same: at most +3%)`, (s.pool.herCast ?? 0) <= most((d) => d.pool.herCast ?? 0) * SAME);
    bar(`standing: steady fills ${s.still.steadyFill ?? 0} (no more than develop's ${most((d) => d.still.steadyFill ?? 0)})`, (s.still.steadyFill ?? 0) <= most((d) => d.still.steadyFill ?? 0));
  }
}
const code = failed ? 3 : over ? 1 : 0;
say(`NIGHT-LIGHT-COUNT DONE exit ${code}: ${builds.length - failed} of ${builds.length} builds counted now, ${got.size} in the folder, ${over} bars passed over`);
process.exit(code);

/**
 * storm-count.ts <base dist> <head dist> <outdir> [--part pair,coming,dry] [--runs 3]   a rig, not for landing: the speed guard's counts for a dark storm by day (#2046).
 *
 * Counts only, under the stepped clock (tools/src/counter-record.ts), so any load will do; it prints no milliseconds of a frame.
 *   pair    the head build alone: the town square in a storm at 12:00 (gloom 1) against 22:30 in the same downpour. Bars: draws, binds and framebuffers at most +10%.
 *   coming  the head build alone: the storm comes at noon, gloom 0 to 1 in steps of 0.05. For each step the pool's box fills beside the lights in view and what else it filled; the
 *           frame the first lamp lights and the frame the first pane shows, by themselves. Bars: no step fills more boxes than lights in view; the first pane's frame cuts no picture
 *           and uploads no more than the frames before it did.
 *   dry     both builds: the town square at 10:00 on a dry day. Bars: draws at most +20, binds at most +40, framebuffers no more than the base's (the counter gate's floor of 60 a 1000 frames).
 * Every number goes to <outdir>/log.txt and <outdir>/numbers.json. The last line is `STORM-COUNT DONE exit N`: 0 every bar held, 1 a bar was passed (the numbers stand), 2 bad use, 3 a run failed.
 */
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { FBO_FLOOR, medianRow, rowOf, type Row } from '../src/counter-gate';
import { GROUND_IN, landIn, placeScript, recordCounters } from '../src/counter-record';
import { RECORDER } from '../src/feel-record';
import { SCENES, type Scene, type SceneName } from '../src/feel-scenes';
import { BUSY, FROZEN_CLOCK, MOVING_HOLDS, QUIET_ROLLS, SEEDED_RANDOM, STEP_MS } from '../src/stepped-clock';

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? undefined : args.splice(i, 2)[1];
};
const parts = (flag('part') ?? 'pair,coming,dry').split(',');
const runs = Number(flag('runs') ?? 3);
const [base, head, outdir] = args as [string, string, string];
if (!outdir || !(runs >= 1) || parts.some((p) => !['pair', 'coming', 'dry'].includes(p)) || ![base, head].every((d) => existsSync(resolve(d, 'index.html')))) {
  console.error('usage: storm-count.ts <base dist> <head dist> <outdir> [--part pair,coming,dry] [--runs 3]');
  process.exit(2);
}
process.env.E2E_GPU ??= '1';
mkdirSync(outdir, { recursive: true });
const say = (line: string): void => {
  console.log(line);
  appendFileSync(join(outdir, 'log.txt'), `${line}\n`);
};
const numbers: Record<string, unknown> = {};
const keep = (k: string, v: unknown): void => {
  numbers[k] = v;
  writeFileSync(join(outdir, 'numbers.json'), JSON.stringify(numbers, null, 1));
};
let over = 0;
let failed = 0;
const bar = (what: string, ok: boolean): void => {
  if (!ok) over++;
  say(`  ${ok ? 'PASS' : 'OVER'}  ${what}`);
};

const FRAMES = 90;
const NOON = 720;
const LIT = `window.__game.world.stormLamps > 0`;
const scene = (name: string, minute: number, query: string, expects: Scene['expects']): string => {
  (SCENES as Record<string, Scene>)[name] = { ...SCENES['town-rain'], name: name as SceneName, about: name, minute, query, expects };
  return name;
};
const RAINING = { what: 'the rain', js: `window.__game.world.rainNow > 0.5` };
scene('storm-noon', NOON, '&sky=rain&cloud=0&gloom=1', [RAINING, { what: 'the lamps of a storm by day', js: LIT }, { what: "the storm's panes", js: `window.__painted.windows.entries.some((e) => e.storm && e.storm.visible)` }]);
scene('storm-night', 1350, '&sky=rain&cloud=0&gloom=1', [RAINING, { what: 'the lamps of the night', js: `window.__game.world.pool && window.__game.world.pool.litCount > 0` }]);
scene('dry-ten', 600, '&sky=clear&cloud=0', []);

const count = async (dist: string, name: string): Promise<Row> => rowOf((await recordCounters({ dist, scenes: [name], frames: FRAMES }))[name]!);
const show = (r: Row): string => `draws ${r.draws_p50}, binds ${r.binds_p50}, framebuffers ${r.fbo_per_kframe} a 1000 frames, uploads ${r.uploads_per_kframe} a 1000 frames (${r.upload_kb_per_frame} kB a frame)`;

/** Two sides counted in turn, `runs` times each, and their medians. */
async function sides(part: string, a: [string, string, string], b: [string, string, string]): Promise<[Row, Row]> {
  const got: [Row[], Row[]] = [[], []];
  for (let n = 0; n < runs; n++) {
    for (const k of n % 2 ? [1, 0] : [0, 1]) {
      const [label, dist, name] = k ? b : a;
      const r = await count(dist, name);
      got[k]!.push(r);
      say(`${part} run ${n + 1} ${label}: ${show(r)}`);
    }
  }
  const out: [Row, Row] = [medianRow(got[0]), medianRow(got[1])];
  say(`${part} median ${a[0]}: ${show(out[0])}`);
  say(`${part} median ${b[0]}: ${show(out[1])}`);
  keep(part, { [a[0]]: got[0], [b[0]]: got[1] });
  return out;
}

async function pair(): Promise<void> {
  const [night, noon] = await sides('pair', ['22:30', head, 'storm-night'], ['12:00', head, 'storm-noon']);
  for (const [k, what] of [['draws_p50', 'draws'], ['binds_p50', 'binds']] as const) bar(`${what} at noon ${noon[k]} against ${night[k]} at night (at most +10%)`, noon[k]! <= night[k]! * 1.1);
  bar(`framebuffers at noon ${noon.fbo_per_kframe} against ${night.fbo_per_kframe} at night, a 1000 frames (at most +10%, or the gate's floor of ${FBO_FLOOR})`, noon.fbo_per_kframe! <= Math.max(night.fbo_per_kframe! * 1.1, night.fbo_per_kframe! + FBO_FLOOR));
}

async function dry(): Promise<void> {
  const [was, now] = await sides('dry', ['base', base, 'dry-ten'], ['head', head, 'dry-ten']);
  bar(`draws at 10:00 ${now.draws_p50} against ${was.draws_p50} (at most +20)`, now.draws_p50! <= was.draws_p50! + 20);
  bar(`binds at 10:00 ${now.binds_p50} against ${was.binds_p50} (at most +40)`, now.binds_p50! <= was.binds_p50! + 40);
  bar(`framebuffers at 10:00 ${now.fbo_per_kframe} against ${was.fbo_per_kframe}, a 1000 frames (the gate's floor of ${FBO_FLOOR})`, now.fbo_per_kframe! <= was.fbo_per_kframe! + FBO_FLOOR);
}

/** One drawn frame of the storm as it comes, as the page counts it. */
interface Beat {
  storm: number;
  lamps: number;
  lights: number;
  panes: number;
  heads: number;
  /** pictures of panes and glass cut in the frame */
  cuts: number;
  uploads: number;
  /** what each of the pool's counters did in the frame, those that moved */
  pool: Record<string, number>;
}
/** The cuts are counted on the windows' own three methods; nothing of the game changes. */
const WRAP = `(() => { const v = window.__painted.windows; window.__cuts = 0; for (const k of ['rebuild', 'addStorm', 'cutHead']) { const was = v[k]; if (typeof was !== 'function') throw new Error('no ' + k); v[k] = function (...a) { window.__cuts++; return was.apply(this, a); }; } return 1; })()`;
const BEAT = `(() => {
  const P = window.__painted, w = window.__game.world, c = () => ({ ...(w.pool ? w.pool.counters : {}) });
  const a = c(), cuts = window.__cuts, ups = window.__feelTotals.ups;
  window.__step(${STEP_MS});
  const b = c(), pool = {};
  for (const k of Object.keys(b)) if (typeof b[k] === 'number' && !/Ms$/.test(k) && b[k] !== (a[k] || 0)) pool[k] = b[k] - (a[k] || 0);
  return { storm: P.storm, lamps: w.stormLamps, lights: w.pool ? w.pool.litCount : 0, panes: P.windows.entries.filter((e) => e.storm && e.storm.visible).length, heads: P.windows.heads.filter((e) => e.storm && e.storm.visible).length, cuts: window.__cuts - cuts, uploads: window.__feelTotals.ups - ups, pool };
})()`;
/** Frames a step of the gloom is held: over a game minute (50 frames), when the light is laid anew. The first is held longer: the pictures and the pools are made ahead in it. */
const HELD = 70;
const HELD_FIRST = 400;

async function coming(): Promise<void> {
  process.env.E2E_NO_MAIN = '1';
  const openingInPage = (await import('../../game/e2e/opening')).IN_PAGE;
  const local = await serve(resolve(head));
  let browser: Browser | undefined;
  try {
    browser = await Browser.launch();
    const page = await browser.newPage(DESKTOP_1080);
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SEEDED_RANDOM });
    await wake(page, local.url, 'core/west-bank', `&sky=rain&cloud=0&gloom=0&hold=${MOVING_HOLDS.join(',')}`);
    await page.eval(openingInPage);
    await closeBoxes(page);
    await page.eval(QUIET_ROLLS);
    for (let k = 0; k < 120; k++) {
      await sleep(500);
      if ((await page.eval<number>(BUSY)) === 0 && k > 6) break;
    }
    await page.eval(FROZEN_CLOCK);
    const at = await page.eval<[number, number]>(`(() => { const s = __e2e.slot('core/town-square'); return [s.x + Math.floor(s.w / 2), s.y + Math.floor(s.h / 2)]; })()`);
    await page.eval(placeScript(at));
    await landIn(page, at, 'the coming storm');
    await page.eval(`(window.__painted.setMinute(${NOON}), 1)`);
    await page.eval(RECORDER);
    await page.eval(WRAP);
    const beats: { gloom: number; beats: Beat[] }[] = [];
    for (let g = 0; g <= 20; g++) {
      const gloom = g / 20;
      await page.eval(`(window.__game.world.gloomForce = ${gloom}, 1)`);
      const held: Beat[] = [];
      for (let i = 0; i < (g <= 1 ? HELD_FIRST : HELD); i++) {
        held.push(await page.eval<Beat>(BEAT));
        await sleep(g <= 1 ? 20 : 8);
      }
      const last = held.at(-1)!;
      if (Math.abs(last.storm - gloom) > 1e-6) throw new Error(`the storm did not take: ${last.storm} on the land for a gloom of ${gloom}`);
      beats.push({ gloom, beats: held });
      const fills = held.map((b) => b.pool.fill ?? 0);
      const other: Record<string, number> = {};
      for (const b of held) for (const [k, v] of Object.entries(b.pool)) if (!['fill', 'frames'].includes(k)) other[k] = (other[k] ?? 0) + v;
      const most = Math.max(...held.map((b) => b.lights));
      say(`coming gloom ${gloom.toFixed(2)}: lamps' share ${last.lamps.toFixed(2)}, lights in view ${last.lights}, panes ${last.panes}, lamp glass ${last.heads}, cut ${held.reduce((n, b) => n + b.cuts, 0)} (most a frame ${Math.max(...held.map((b) => b.cuts))}); box fills ${fills.reduce((n, v) => n + v, 0)}, most a frame ${Math.max(...fills)}; the rest of the pool ${JSON.stringify(other)}`);
      if (last.lights > 0) bar(`box fills at gloom ${gloom.toFixed(2)}: ${fills.reduce((n, v) => n + v, 0)} for ${most} lights in view (no more than the lights)`, fills.reduce((n, v) => n + v, 0) <= most);
    }
    keep('coming', beats);
    if (!(await page.eval<boolean>(GROUND_IN))) throw new Error('the land in the view is not all loaded');
    const all = beats.flatMap((b) => b.beats.map((x, i) => ({ ...x, gloom: b.gloom, i })));
    const lamp = all.findIndex((b) => b.lights > 0);
    const pane = all.findIndex((b) => b.panes > 0);
    if (lamp < 0 || pane < 0) throw new Error(`the storm lit ${lamp < 0 ? 'no lamp' : 'no pane'}`);
    const first = all[lamp]!;
    say(`coming, the first lamp's frame (gloom ${first.gloom.toFixed(2)}, frame ${first.i}): lights ${first.lights}, uploads ${first.uploads}, pool ${JSON.stringify(first.pool)}`);
    const p = all[pane]!;
    const before = all.slice(Math.max(0, pane - HELD), pane).map((b) => b.uploads);
    say(`coming, the first pane's frame (gloom ${p.gloom.toFixed(2)}, frame ${p.i}): panes ${p.panes}, cut ${p.cuts}, uploads ${p.uploads}; the ${before.length} frames before it uploaded up to ${Math.max(...before)}; pool ${JSON.stringify(p.pool)}`);
    bar(`pictures cut in the first pane's frame: ${p.cuts} (0)`, p.cuts === 0);
    // the first lamp may light in the same frame: what its pool uploads is named above, so this bar is read beside it
    bar(`uploads in the first pane's frame: ${p.uploads} (no more than ${Math.max(...before)}, the most of the frames before)`, p.uploads <= Math.max(...before));
    bar(`pictures cut in any one frame: ${Math.max(...all.map((b) => b.cuts))} (at most 1)`, all.every((b) => b.cuts <= 1));
  } finally {
    await browser?.close().catch(() => undefined);
    await new Promise<void>((ok) => local.server.close(() => ok()));
  }
}

const PARTS: Record<string, () => Promise<void>> = { pair, coming, dry };
for (const p of parts) {
  try {
    await PARTS[p]!();
  } catch (err) {
    failed++;
    say(`${p}: NOT COUNTED, ${String((err as Error).message ?? err).slice(0, 600)}`);
  }
}
const code = failed ? 3 : over ? 1 : 0;
say(`STORM-COUNT DONE exit ${code}: ${parts.length - failed} of ${parts.length} parts counted, ${over} bars passed over`);
process.exit(code);

/**
 * The painted picture's gate (public #1013): is the valley a player sees the valley that was shipped?
 *
 *   pnpm painted:gate <https://.../play/ | dist:/abs/path/to/game/dist> [--out DIR] [--size 1920x1200] [--mobile]
 *   pnpm painted:gate <target> --golden [--out DIR]   the six golden screens' numbers (see painted-golden.ts), no verdict
 *
 * It opens the page in Chrome (E2E_GPU=1 for this machine's real GPU, as `pnpm e2e:local` does), wakes a new game, and takes one still at
 * the wake spot and one at the middle of every unit of the land. Each still is compared by code with the land composed outside the game from
 * the same deployment's own ground and wall files: once as painted, once with every unit turned over in place (what v0.1.15 showed: the units' layers
 * were uploaded from a plain bitmap, which the browser does not flip). A still passes when it matches the painted ground at MIN_MATCH or more
 * and leads the turned-over one (above MIN_LEAD_EACH, and by MIN_LEAD_MEAN on average over the stills: the lead of a symmetric unit is thin on a right frame). The HUD is hidden for the stills. Exit 0 when every still passes, 1 when one fails, 2 when the run itself broke.
 * The gate hides the valley's mist or lit fog for each still so the ground can be compared with the shipped painting.
 * GATE_SETTLE_MS (default 180000) is how long a wait for the land to settle may last: a GPU settles in seconds, a software renderer (CI, or E2E_SOFT=1) took 456-459 s.
 * After every production deploy `.github/workflows/post-deploy-gate.yml` runs it on the live page (tools/src/post-deploy-gate.ts), in software GL with 900 s.
 *
 * The gameplay tests cannot see this fault: the walk map and the pieces' positions are right under a wrong picture, and CI's browser groups
 * build with the painted ground off. This is the check that looks at the picture.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { PNG } from 'pngjs';
import { Browser, sleep, type Page } from '../../game/e2e/cdp';
import { serve, wake } from '../../game/e2e/frame-probe';
import { MIN_LEAD_EACH, MIN_LEAD_MEAN, MIN_MATCH, lumaGrid, match, meanLead, passes, passesTogether, type Luma } from './painted-match';
import { blockCount, figureGap, lapvarRatio, lumaAtArt, lumaPercentiles, type FigureGap, type Percentiles, type Rgba } from './painted-golden';
import { PAINTED_PLATE_LAYERS } from './painted-plate';
import { PAINTED_VIEW, type PaintedView } from './painted-view';

/** how long a wait for the land to settle may last: 180 s by default (a GPU settles in seconds); GATE_SETTLE_MS raises it for a software renderer, whose first settle took 456-459 s (the post-deploy job sets 900 s) */
const SETTLE_MS = Number(process.env.GATE_SETTLE_MS) > 0 ? Number(process.env.GATE_SETTLE_MS) : 180_000;

/** the comparison's grid: one cell is K x K painting pixels */
const K = 4;

type Unit = { ux: number; uy: number; x: number; y: number; w: number; h: number };
type Land = { w: number; h: number; units: Unit[]; plain: string; turned: string };
export { MIN_LEAD_EACH, MIN_LEAD_MEAN, MIN_MATCH };
export type GateRow = { still: string; units: string[]; painted: number; turned: number; pass: boolean };

/** In the page: the land's ground composed from the deployment's own files, as painted and with each unit turned over, as luma at 1/K. */
export const LAND = `(async () => {
  const p = window.__game.painted; const tiles = p.tiles; const K = ${K};
  const W = Math.ceil(p.scene.width / K), H = Math.ceil(p.scene.height / K);
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d', { willReadFrequently: true }); };
  const a = mk(), b = mk();
  for (const u of tiles.units) {
    // the ground, then the walls over it: the two layers that are whole pictures of the unit (the standing pieces are cut apart and are not composed here)
    for (const name of ${JSON.stringify(PAINTED_PLATE_LAYERS)}) {
      const layer = u.layers.find((l) => l.name === name);
      if (!layer) continue;
      const img = await createImageBitmap(await (await fetch(p.base + '/' + layer.file, { cache: 'no-store' })).blob(), 0, 0, layer.w, layer.h); // cut to its index size, as the game does (decodeLayer)
      a.drawImage(img, u.x / K, u.y / K, u.w / K, u.h / K);
      b.save(); b.translate(0, (2 * u.y + u.h) / K); b.scale(1, -1); b.drawImage(img, u.x / K, u.y / K, u.w / K, u.h / K); b.restore();
      img.close();
    }
  }
  const luma = (c) => { const d = c.getImageData(0, 0, W, H).data; let s = ''; for (let i = 0; i < d.length; i += 4) s += String.fromCharCode(Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])); return btoa(s); };
  return { w: W, h: H, units: tiles.units.map((u) => ({ ux: u.ux, uy: u.uy, x: u.x, y: u.y, w: u.w, h: u.h })), plain: luma(a), turned: luma(b) };
})()`;

/** In the page: the units in view are lit and nothing that changes their pictures is still on its way (the cover's bake follows the clock and never rests, so it is not waited for). */
export const SETTLED = `(() => { const p = window.__game.painted; return !!p && !!p.stream && p.stream.standingLit() && p.settled() && !p.bandJobs.size && !p.windJob && !p.alphaJob && !p.standingJob && !p.alphaQueue.length && !p.shadeQueue.length && !p.grassArriving?.(); })()`;

const fromBase64 = (s: string, w: number, h: number): Luma => ({ w, h, data: Float32Array.from(Buffer.from(s, 'base64')) });

/** In the page: hide the mist or fog quads, including any that are already hidden. */
export const HIDE_MIST = `(() => {
  const p = window.__game.painted;
  let found = false;
  p.fogQuads((quad) => { quad.setVisible(false); found = true; });
  const mistExpected = p.scene?.id === 'valley-v1' && !p.hold?.has('nomist');
  const fogExpected = p.tiles?.fog && (p.rows?.some((h) => h.fog) || p.hold?.has('fogland'));
  if ((p.mist && !p.mist.quad) || (!found && (p.mist || mistExpected || fogExpected))) {
    throw new Error('painted gate: expected mist or fog quad could not be found');
  }
  return found ? 'mist: taken off for the stills' : 'mist: none on this page';
})()`;

export const STOP = `(() => { const w = window.__game.world; w.game.loop.stop(); const r = w.game.renderer; r.preRender(); w.game.scene.render(r); r.postRender(); return 1; })()`;
export const GO = `(() => { const g = window.__game; g.world.game.loop.start(g.world.game.step.bind(g.world.game)); return 1; })()`;

async function still(page: Page, out: string, name: string, land: Land, plain: Luma, turned: Luma): Promise<GateRow> {
  await page.waitFor(SETTLED, `the land's work at ${name}`, SETTLE_MS, false);
  await sleep(1500);
  // the loop is stopped for the capture, so the camera cannot move between the picture and the box it is compared with
  const file = join(out, `${name}.png`);
  // Lighting can show the quads again, so hide them in the same page call that stops and redraws the frame.
  const mist = await page.eval<string>(`(() => { const mist = ${HIDE_MIST}; ${STOP}; return mist; })()`);
  if (name === 'wake') console.log(mist);
  let box: PaintedView['box'];
  try {
    ({ box } = await page.eval<PaintedView>(PAINTED_VIEW));
    await page.screenshot(file);
  } finally {
    await page.eval(GO);
  }
  const [x0, y0, x1, y1] = box.map((v) => Math.round(v / K)) as [number, number, number, number];
  const grid = lumaGrid(PNG.sync.read(readFileSync(file)), x1 - x0, y1 - y0);
  const painted = match(grid, plain, x0, y0);
  const turn = match(grid, turned, x0, y0);
  const units = land.units.filter((u) => u.x < box[2] && u.x + u.w > box[0] && u.y < box[3] && u.y + u.h > box[1]).map((u) => `${u.ux},${u.uy}`);
  return { still: name, units, painted: Math.round(painted * 100) / 100, turned: Math.round(turn * 100) / 100, pass: passes(painted, turn) };
}


/** The six golden screens: the gate's five (the wake spot and the middle of each unit) and the town door, at the two sizes the game is judged at. */
const GOLDEN_SIZES: { name: string; w: number; h: number; mobile: boolean }[] = [
  { name: 'desktop', w: 1920, h: 1080, mobile: false },
  { name: 'phone', w: 844, h: 390, mobile: true },
];
/** the town door, in painting pixels (the look the owner judges the figure against) */
const DOOR: [number, number] = [1562, 166];
/** the golden hour: 13:24 on a clear day, the clock and the motion held, so two runs of one build give one set of numbers */
const GOLDEN_MINUTE = 13 * 60 + 24;

export type GoldenRow = { screen: string; luma: Percentiles; detail: number | null; blocks: { kept: number; total: number }; figure: FigureGap | null };

/** In the page: the shipped ground and walls of the units, composed at one pixel per painting pixel over a box, as a PNG (transparent where no unit lies). */
export const paintingOf = (box: [number, number, number, number]): string => `(async () => {
  const p = window.__game.painted; const [x0, y0, x1, y1] = ${JSON.stringify(box)}; const W = x1 - x0, H = y1 - y0;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  for (const u of p.tiles.units) {
    if (!(u.x < x1 && u.x + u.w > x0 && u.y < y1 && u.y + u.h > y0)) continue;
    for (const name of ${JSON.stringify(PAINTED_PLATE_LAYERS)}) {
      const layer = u.layers.find((l) => l.name === name); if (!layer) continue;
      const img = await createImageBitmap(await (await fetch(p.base + '/' + layer.file)).blob(), 0, 0, layer.w, layer.h);
      g.drawImage(img, u.x - x0, u.y - y0, u.w, u.h); img.close();
    }
  }
  return c.toDataURL('image/png');
})()`;

/** In the page: her, her rim copies and her contact patch moved together to the middle of the view (a unit's middle has no figure in it otherwise). */
const placeFigure = (cx: number, cy: number): string => `(() => {
  const g = window.__game; const w = g.world; const p = w.player; const [ox, oy] = g.painted.origin; const art = 1 / [...g.painted.unitImgs.values()].flat()[0].scaleX;
  const nx = ox + ${cx} / art, ny = oy + ${cy} / art; const dx = nx - p.x, dy = ny - p.y;
  const same = w.children.list.filter((o) => o !== p && o.texture && o.texture.key === p.texture.key && Math.abs(o.x - p.x) < 2 && Math.abs(o.y - p.y) < 2);
  const patch = w.children.list.filter((o) => o.texture && /^painted:contact/.test(o.texture.key));
  const orig = [p, ...same, ...patch].map((o) => [o, o.x, o.y, o.depth]);
  for (const o of [...same, ...patch]) { o.x += dx; o.y += dy; o.setDepth(o.depth + dy); }
  p.x = nx; p.y = ny; p.setDepth(p.depth + dy); window.__fig = { p, same, patch, orig }; return same.length;
})()`;

/** her and her rim copies on or off; her contact patch stays, so the two stills differ by her body alone and the ground ring includes her own shadow */
const showFigure = (on: boolean): string => `(() => {
  const { p, same } = window.__fig; for (const o of [p, ...same]) o.setVisible(${on});
  const w = window.__game.world; const r = w.game.renderer; r.preRender(); w.game.scene.render(r); r.postRender(); return 1;
})()`;

const decode = (b64: string): Rgba => {
  const png = PNG.sync.read(Buffer.from(b64.replace(/^data:image\/png;base64,/, ''), 'base64'));
  return { width: png.width, height: png.height, data: png.data };
};

/** The golden screens' numbers at both sizes: written to DIR/golden.json with the stills beside it. Exit 0 when the run finished; the numbers carry no verdict. */
async function golden(target: string, out: string): Promise<number> {
  let server: { close(): void } | undefined;
  let url = target;
  if (target.startsWith('dist:')) {
    const s = await serve(target.slice(5));
    server = s.server;
    url = s.url;
  }
  const browser = await Browser.launch();
  const report: Record<string, { size: [number, number]; scale: number; rows: GoldenRow[] }> = {};
  let renderer = '';
  try {
    for (const sz of GOLDEN_SIZES) {
      const page = await browser.newPage({ width: sz.w, height: sz.h, mobile: sz.mobile });
      await wake(page, url, 'core/slid-bank', '&sky=clear');
      if (!(await page.eval<boolean>(`!!(window.__game.painted && window.__game.painted.stream)`))) throw new Error('this page has no streamed painted land to check');
      await page.waitFor(SETTLED, 'the land after waking', SETTLE_MS, false);
      renderer = await page.eval<string>(`(() => { const c = document.createElement('canvas').getContext('webgl'); const e = c && c.getExtension('WEBGL_debug_renderer_info'); return e ? String(c.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'unknown'; })()`);
      await page.eval(`(document.getElementById('ui').style.visibility = 'hidden', 1)`);
      await page.eval(`(() => { const p = window.__game.painted; const day = p.bundle.params.day_length_ms; const tick = ((${GOLDEN_MINUTE} * day / 1440 - day / 2) % day + day) % day; p.setHold('clock,wind,grass,water'); p.frozenTick = tick; p.session.tick = tick; return tick; })()`);
      const land = await page.eval<Land>(`(() => { const p = window.__game.painted; return { w: 0, h: 0, plain: '', turned: '', units: p.tiles.units.map((u) => ({ ux: u.ux, uy: u.uy, x: u.x, y: u.y, w: u.w, h: u.h })) }; })()`);
      const screens: { name: string; look?: [number, number] }[] = [
        { name: 'wake' },
        ...land.units.map((u) => ({ name: `unit-${u.ux}-${u.uy}`, look: [u.x + u.w / 2, u.y + u.h / 2] as [number, number] })),
        { name: 'door', look: DOOR },
      ];
      const rows: GoldenRow[] = [];
      let scale = 0;
      for (const sc of screens) {
        if (sc.look) await page.eval(`(window.__game.painted.lookAt(${sc.look[0]}, ${sc.look[1]}), 1)`);
        await sleep(1500);
        await page.waitFor(SETTLED, `the land's work at ${sc.name}`, SETTLE_MS, false);
        await sleep(2500);
        await page.eval(`(window.__game.world.game.loop.stop(), 1)`);
        const { box } = await page.eval<PaintedView>(PAINTED_VIEW);
        await page.eval(placeFigure((box[0] + box[2]) / 2, (box[1] + box[3]) / 2));
        await page.eval(showFigure(true));
        await sleep(300);
        const base = join(out, `${sz.name}-${sc.name}.png`);
        await page.screenshot(base);
        await page.eval(showFigure(false));
        await sleep(300);
        const bare = join(out, `${sz.name}-${sc.name}-nofig.png`);
        await page.screenshot(bare);
        // put her, her rim copies and her patch back where they were, then let the loop run again
        await page.eval(`(() => { const { p, same, orig } = window.__fig; for (const o of [p, ...same]) o.setVisible(true); for (const [o, x, y, d] of orig) { o.x = x; o.y = y; o.setDepth(d); } return 1; })()`);
        await page.eval(GO);
        const still = PNG.sync.read(readFileSync(base));
        const withFig: Rgba = { width: still.width, height: still.height, data: still.data };
        const bareImg = PNG.sync.read(readFileSync(bare));
        const x0 = Math.round(box[0]), y0 = Math.round(box[1]);
        const cols = Math.floor(box[2] - x0), rowsN = Math.floor(box[3] - y0);
        const painting = decode(await page.eval<string>(paintingOf([x0, y0, x0 + cols, y0 + rowsN])));
        const off: [number, number] = [x0 - box[0], y0 - box[1]];
        const span: [number, number] = [box[2] - box[0], box[3] - box[1]];
        scale = still.width / span[0];
        const stillArt = lumaAtArt(withFig, cols, rowsN, off, span);
        const paintArt = lumaAtArt(painting, cols, rowsN);
        const ratio = lapvarRatio(stillArt, paintArt, cols, rowsN);
        const gap = figureGap(withFig, { width: bareImg.width, height: bareImg.height, data: bareImg.data }, scale);
        rows.push({ screen: sc.name, luma: lumaPercentiles(withFig), detail: Number.isNaN(ratio) ? null : ratio, blocks: blockCount(paintArt, cols, rowsN), figure: gap ?? null });
      }
      report[sz.name] = { size: [sz.w, sz.h], scale: Math.round(scale * 100) / 100, rows };
      page.close();
    }
    writeFileSync(join(out, 'golden.json'), JSON.stringify({ target, renderer, hour: '13:24 clear, clock and motion held', note: 'luma BT.601 p5/p50/p95; detail = median 32x32 Laplacian variance, still over shipped ground+walls; figure.gap = ground ring luma minus her luma', report }, null, 1));
    console.log(`painted golden screens: ${target}, ${renderer}`);
    for (const [name, r] of Object.entries(report)) {
      console.log(`  ${name} ${r.size.join('x')} (${r.scale} device px per painting px)`);
      for (const row of r.rows) console.log(`    ${row.screen.padEnd(9)} luma ${row.luma.p5}/${row.luma.p50}/${row.luma.p95}  detail ${row.detail ?? 'n/a'} (${row.blocks.kept}/${row.blocks.total} blocks)  figure ${row.figure ? `${row.figure.figure} on ground ${row.figure.ground} (gap ${row.figure.gap})` : 'n/a'}`);
    }
    return 0;
  } finally {
    await browser.close();
    server?.close();
  }
}

async function main(): Promise<number> {
  const usage = 'usage: pnpm painted:gate <https://.../play/ | dist:/abs/path/to/game/dist> [--out DIR] [--size 1920x1200] [--mobile] [--golden]  (--golden takes its own two sizes and ignores --size and --mobile)';
  let parsed;
  try {
    parsed = parseArgs({ args: process.argv.slice(2), allowPositionals: true, options: { out: { type: 'string' }, size: { type: 'string' }, mobile: { type: 'boolean' }, golden: { type: 'boolean' } } });
  } catch (e) {
    console.error(`${(e as Error).message}\n${usage}`);
    return 2;
  }
  const target = parsed.positionals[0];
  const size = /^(\d+)x(\d+)$/.exec(parsed.values.size ?? '1920x1200');
  if (!target || parsed.positionals.length > 1 || !size || +size[1]! < 1 || +size[2]! < 1) {
    console.error(usage);
    return 2;
  }
  const out = parsed.values.out ?? join('.scratch', 'painted-gate');
  const [w, h] = [+size[1]!, +size[2]!];
  mkdirSync(out, { recursive: true });
  if (parsed.values.golden) return golden(target, out);
  let server: { close(): void } | undefined;
  let url = target;
  if (target.startsWith('dist:')) {
    const s = await serve(target.slice(5));
    server = s.server;
    url = s.url;
  }
  const browser = await Browser.launch();
  const rows: GateRow[] = [];
  try {
    const page = await browser.newPage({ width: w, height: h, mobile: !!parsed.values.mobile });
    page.errors.length = 0;
    await wake(page, url, 'core/slid-bank');
    const renderer = await page.eval<string>(`(() => { const c = document.createElement('canvas').getContext('webgl'); const e = c && c.getExtension('WEBGL_debug_renderer_info'); return e ? String(c.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'unknown'; })()`);
    if (!(await page.eval<boolean>(`!!(window.__game.painted && window.__game.painted.stream)`))) throw new Error('this page has no streamed painted land to check');
    await page.waitFor(SETTLED, 'the land after waking', SETTLE_MS, false);
    const land = await page.eval<Land>(LAND);
    // the gate reads the picture, not the page's frame: the HUD is DOM over the canvas and covers a third of a phone's frame
    await page.eval(`(document.getElementById('ui').style.visibility = 'hidden', 1)`);
    const plain = fromBase64(land.plain, land.w, land.h);
    const turned = fromBase64(land.turned, land.w, land.h);
    rows.push(await still(page, out, 'wake', land, plain, turned));
    for (const u of land.units) {
      await page.eval(`(window.__game.painted.lookAt(${u.x + u.w / 2}, ${u.y + u.h / 2}), 1)`);
      await sleep(1500);
      rows.push(await still(page, out, `unit-${u.ux}-${u.uy}`, land, plain, turned));
    }
    const ok = passesTogether(rows);
    const lead = Math.round(meanLead(rows) * 100) / 100;
    writeFileSync(join(out, 'gate.json'), JSON.stringify({ target, size: [w, h], renderer, minMatch: MIN_MATCH, minLeadEach: MIN_LEAD_EACH, minLeadMean: MIN_LEAD_MEAN, meanLead: lead, rows, pageErrors: page.errors.slice(0, 20), pass: ok }, null, 1));
    console.log(`painted gate: ${target} at ${w}x${h}, ${renderer}`);
    for (const r of rows) console.log(`  ${r.pass ? 'PASS' : 'FAIL'} ${r.still.padEnd(9)} units ${r.units.join(' ').padEnd(8)} as painted ${r.painted.toFixed(2)}  turned over ${r.turned.toFixed(2)}  ${join(out, `${r.still}.png`)}`);
    console.log(`  mean lead over the turned-over ground ${lead.toFixed(2)} (at least ${MIN_LEAD_MEAN})`);
    console.log(ok ? 'painted gate: PASS' : `painted gate: FAIL (a still must match the painted ground at ${MIN_MATCH} or more and lead the turned-over one, and the stills together by ${MIN_LEAD_MEAN} or more)`);
    return ok ? 0 : 1;
  } finally {
    await browser.close();
    server?.close();
  }
}

if (process.argv[1]?.endsWith('painted-gate.ts')) {
  main().then(
    (code) => process.exit(code),
    (e: unknown) => {
      console.error(e);
      process.exit(2);
    },
  );
}

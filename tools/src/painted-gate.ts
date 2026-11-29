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
 * and leads the turned-over one by MIN_LEAD or more. The HUD is hidden for the stills. Exit 0 when every still passes, 1 when one fails, 2 when the run itself broke.
 *
 * The gameplay tests cannot see this fault: the walk map and the pieces' positions are right under a wrong picture, and CI's browser groups
 * build with the painted ground off. This is the check that looks at the picture.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { Browser, sleep, type Page } from '../../game/e2e/cdp';
import { serve, wake } from '../../game/e2e/frame-probe';
import { figureGap, lapvarRatio, lumaAtArt, lumaPercentiles, type FigureGap, type Percentiles, type Rgba } from './painted-golden';

/** a still's match to the ground as painted, at least (a right frame measured 0.41 to 0.64 on 29.11, a turned-over one 0.18) */
export const MIN_MATCH = 0.3;
/** and its lead over the ground turned over, at least (right: 0.27 to 0.78; turned over: -0.48) */
export const MIN_LEAD = 0.15;
/** the comparison's grid: one cell is K x K painting pixels */
const K = 4;

type Luma = { w: number; h: number; data: Float32Array };
type Unit = { ux: number; uy: number; x: number; y: number; w: number; h: number };
type Land = { w: number; h: number; units: Unit[]; plain: string; turned: string };
type View = { box: [number, number, number, number] };
export type GateRow = { still: string; units: string[]; painted: number; turned: number; pass: boolean };

/** In the page: the land's ground composed from the deployment's own files, as painted and with each unit turned over, as luma at 1/K. */
const LAND = `(async () => {
  const p = window.__game.painted; const tiles = p.tiles; const K = ${K};
  const W = Math.ceil(p.scene.width / K), H = Math.ceil(p.scene.height / K);
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d', { willReadFrequently: true }); };
  const a = mk(), b = mk();
  for (const u of tiles.units) {
    // the ground, then the walls over it: the two layers that are whole pictures of the unit (the standing pieces are cut apart and are not composed here)
    for (const name of ['ground', 'walls']) {
      const layer = u.layers.find((l) => l.name === name);
      if (!layer) continue;
      const img = await createImageBitmap(await (await fetch(p.base + '/' + layer.file, { cache: 'no-store' })).blob());
      a.drawImage(img, u.x / K, u.y / K, u.w / K, u.h / K);
      b.save(); b.translate(0, (2 * u.y + u.h) / K); b.scale(1, -1); b.drawImage(img, u.x / K, u.y / K, u.w / K, u.h / K); b.restore();
      img.close();
    }
  }
  const luma = (c) => { const d = c.getImageData(0, 0, W, H).data; let s = ''; for (let i = 0; i < d.length; i += 4) s += String.fromCharCode(Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])); return btoa(s); };
  return { w: W, h: H, units: tiles.units.map((u) => ({ ux: u.ux, uy: u.uy, x: u.x, y: u.y, w: u.w, h: u.h })), plain: luma(a), turned: luma(b) };
})()`;

/** In the page: the camera's view as a box of painting pixels (the engine's own scale: a unit image is drawn at 1 / art pixels per world unit). */
const VIEW = `(() => {
  const g = window.__game; const p = g.painted; const v = g.world.cameras.main.worldView; const art = 1 / [...p.unitImgs.values()][0].scaleX;
  const [ox, oy] = p.origin; return { box: [(v.x - ox) * art, (v.y - oy) * art, (v.x + v.width - ox) * art, (v.y + v.height - oy) * art] };
})()`;

/** In the page: the units in view are lit and nothing that changes their pictures is still on its way (the cover's bake follows the clock and never rests, so it is not waited for). */
const SETTLED = `(() => { const p = window.__game.painted; return !!p && !!p.stream && p.stream.standingLit() && p.settled() && !p.bandJobs.size && !p.windJob && !p.alphaJob && !p.standingJob && !p.alphaQueue.length && !p.shadeQueue.length; })()`;

const fromBase64 = (s: string, w: number, h: number): Luma => ({ w, h, data: Float32Array.from(Buffer.from(s, 'base64')) });

/** A still's luma, box-averaged onto a grid of cols x rows. */
export function lumaGrid(png: { width: number; height: number; data: Uint8Array }, cols: number, rows: number): Luma {
  const out = new Float32Array(cols * rows);
  const n = new Uint32Array(cols * rows);
  for (let y = 0; y < png.height; y++) {
    const r = Math.min(rows - 1, Math.floor((y * rows) / png.height));
    for (let x = 0; x < png.width; x++) {
      const c = Math.min(cols - 1, Math.floor((x * cols) / png.width));
      const i = (y * png.width + x) * 4;
      out[r * cols + c]! += 0.299 * png.data[i]! + 0.587 * png.data[i + 1]! + 0.114 * png.data[i + 2]!;
      n[r * cols + c]!++;
    }
  }
  for (let i = 0; i < out.length; i++) out[i]! /= Math.max(1, n[i]!);
  return { w: cols, h: rows, data: out };
}

/** The correlation of a still's grid with the land's, over the part of the still's box that lies on the land (-1 to 1). */
export function match(still: Luma, land: Luma, x0: number, y0: number): number {
  const a: number[] = [];
  const b: number[] = [];
  for (let y = 0; y < still.h; y++) {
    const ly = y0 + y;
    if (ly < 0 || ly >= land.h) continue;
    for (let x = 0; x < still.w; x++) {
      const lx = x0 + x;
      if (lx < 0 || lx >= land.w) continue;
      a.push(still.data[y * still.w + x]!);
      b.push(land.data[ly * land.w + lx]!);
    }
  }
  if (a.length < 16) return 0;
  const mean = (v: number[]): number => v.reduce((s, q) => s + q, 0) / v.length;
  const ma = mean(a), mb = mean(b);
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < a.length; i++) {
    sab += (a[i]! - ma) * (b[i]! - mb);
    saa += (a[i]! - ma) ** 2;
    sbb += (b[i]! - mb) ** 2;
  }
  return saa && sbb ? sab / Math.sqrt(saa * sbb) : 0;
}

export const passes = (painted: number, turned: number): boolean => painted >= MIN_MATCH && painted - turned >= MIN_LEAD;

async function still(page: Page, out: string, name: string, land: Land, plain: Luma, turned: Luma): Promise<GateRow> {
  await page.waitFor(SETTLED, `the land's work at ${name}`, 180_000, false);
  await sleep(1500);
  const file = join(out, `${name}.png`);
  await page.screenshot(file);
  const { box } = await page.eval<View>(VIEW);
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

export type GoldenRow = { screen: string; luma: Percentiles; detail: number | null; figure: FigureGap | null };

/** In the page: the shipped ground and walls of the units, composed at one pixel per painting pixel over a box, as a PNG (transparent where no unit lies). */
const paintingOf = (box: [number, number, number, number]): string => `(async () => {
  const p = window.__game.painted; const [x0, y0, x1, y1] = ${JSON.stringify(box)}; const W = x1 - x0, H = y1 - y0;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  for (const u of p.tiles.units) {
    if (!(u.x < x1 && u.x + u.w > x0 && u.y < y1 && u.y + u.h > y0)) continue;
    for (const name of ['ground', 'walls']) {
      const layer = u.layers.find((l) => l.name === name); if (!layer) continue;
      const img = await createImageBitmap(await (await fetch(p.base + '/' + layer.file)).blob());
      g.drawImage(img, u.x - x0, u.y - y0, u.w, u.h); img.close();
    }
  }
  return c.toDataURL('image/png');
})()`;

/** In the page: her, her rim copies and her contact patch moved together to the middle of the view (a unit's middle has no figure in it otherwise). */
const placeFigure = (cx: number, cy: number): string => `(() => {
  const g = window.__game; const w = g.world; const p = w.player; const [ox, oy] = g.painted.origin; const art = 1 / [...g.painted.unitImgs.values()][0].scaleX;
  const nx = ox + ${cx} / art, ny = oy + ${cy} / art; const dx = nx - p.x, dy = ny - p.y;
  const same = w.children.list.filter((o) => o !== p && o.texture && o.texture.key === p.texture.key && Math.abs(o.x - p.x) < 2 && Math.abs(o.y - p.y) < 2);
  const patch = w.children.list.filter((o) => o.texture && /^painted:contact/.test(o.texture.key));
  for (const o of [...same, ...patch]) { o.x += dx; o.y += dy; o.setDepth(o.depth + dy); }
  p.x = nx; p.y = ny; p.setDepth(p.depth + dy); window.__fig = { p, same, patch }; return same.length;
})()`;

const showFigure = (on: boolean): string => `(() => {
  const { p, same, patch } = window.__fig; for (const o of [p, ...same, ...patch]) o.setVisible(${on});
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
      await page.waitFor(SETTLED, 'the land after waking', 180_000, false);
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
        await page.waitFor(SETTLED, `the land's work at ${sc.name}`, 180_000, false);
        await sleep(2500);
        await page.eval(`(window.__game.world.game.loop.stop(), 1)`);
        const { box } = await page.eval<View>(VIEW);
        await page.eval(placeFigure((box[0] + box[2]) / 2, (box[1] + box[3]) / 2));
        await page.eval(showFigure(true));
        await sleep(300);
        const base = join(out, `${sz.name}-${sc.name}.png`);
        await page.screenshot(base);
        await page.eval(showFigure(false));
        await sleep(300);
        const bare = join(out, `${sz.name}-${sc.name}-nofig.png`);
        await page.screenshot(bare);
        await page.eval(`(() => { const { p, same, patch } = window.__fig; for (const o of [p, ...same, ...patch]) o.setVisible(true); const g = window.__game; g.world.game.loop.start(g.world.game.step.bind(g.world.game)); return 1; })()`);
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
        rows.push({ screen: sc.name, luma: lumaPercentiles(withFig), detail: Number.isNaN(ratio) ? null : ratio, figure: gap ?? null });
      }
      report[sz.name] = { size: [sz.w, sz.h], scale: Math.round(scale * 100) / 100, rows };
      await page.close?.();
    }
    writeFileSync(join(out, 'golden.json'), JSON.stringify({ target, renderer, hour: '13:24 clear, clock and motion held', note: 'luma BT.601 p5/p50/p95; detail = median 32x32 Laplacian variance, still over shipped ground+walls; figure.gap = ground ring luma minus her luma', report }, null, 1));
    console.log(`painted golden screens: ${target}, ${renderer}`);
    for (const [name, r] of Object.entries(report)) {
      console.log(`  ${name} ${r.size.join('x')} (${r.scale} device px per painting px)`);
      for (const row of r.rows) console.log(`    ${row.screen.padEnd(9)} luma ${row.luma.p5}/${row.luma.p50}/${row.luma.p95}  detail ${row.detail ?? 'n/a'}  figure ${row.figure ? `${row.figure.figure} on ground ${row.figure.ground} (gap ${row.figure.gap})` : 'n/a'}`);
    }
    return 0;
  } finally {
    await browser.close();
    server?.close();
  }
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const target = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--out' && args[args.indexOf(a) - 1] !== '--size');
  if (!target) {
    console.error('usage: pnpm painted:gate <https://.../play/ | dist:/abs/path/to/game/dist> [--out DIR] [--size 1920x1200] [--mobile]');
    return 2;
  }
  const opt = (name: string): string | undefined => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const out = opt('--out') ?? join('.scratch', 'painted-gate');
  const [w, h] = (opt('--size') ?? '1920x1200').split('x').map(Number) as [number, number];
  mkdirSync(out, { recursive: true });
  if (args.includes('--golden')) return golden(target, out);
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
    const page = await browser.newPage({ width: w, height: h, mobile: args.includes('--mobile') });
    page.errors.length = 0;
    await wake(page, url, 'core/slid-bank');
    const renderer = await page.eval<string>(`(() => { const c = document.createElement('canvas').getContext('webgl'); const e = c && c.getExtension('WEBGL_debug_renderer_info'); return e ? String(c.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'unknown'; })()`);
    if (!(await page.eval<boolean>(`!!(window.__game.painted && window.__game.painted.stream)`))) throw new Error('this page has no streamed painted land to check');
    await page.waitFor(SETTLED, 'the land after waking', 180_000, false);
    const land = await page.eval<Land>(LAND);
    // the gate reads the picture, not the page's frame: the HUD is DOM over the canvas and covers a third of a phone's frame
    await page.eval(`(document.getElementById('ui').style.visibility = 'hidden', 1)`);
    const plain = fromBase64(land.plain, land.w, land.h);
    const turned = fromBase64(land.turned, land.w, land.h);
    rows.push(await still(page, out, 'wake', land, plain, turned));
    for (const u of land.units) {
      await page.eval(`(window.__game.painted.lookAt(${u.x + u.w / 2}, ${u.y + u.h / 2}), 1)`);
      await sleep(500);
      rows.push(await still(page, out, `unit-${u.ux}-${u.uy}`, land, plain, turned));
    }
    const ok = rows.every((r) => r.pass);
    writeFileSync(join(out, 'gate.json'), JSON.stringify({ target, size: [w, h], renderer, minMatch: MIN_MATCH, minLead: MIN_LEAD, rows, pageErrors: page.errors.slice(0, 20), pass: ok }, null, 1));
    console.log(`painted gate: ${target} at ${w}x${h}, ${renderer}`);
    for (const r of rows) console.log(`  ${r.pass ? 'PASS' : 'FAIL'} ${r.still.padEnd(9)} units ${r.units.join(' ').padEnd(8)} as painted ${r.painted.toFixed(2)}  turned over ${r.turned.toFixed(2)}  ${join(out, `${r.still}.png`)}`);
    console.log(ok ? 'painted gate: PASS' : `painted gate: FAIL (a still must match the painted ground at ${MIN_MATCH} or more and lead the turned-over one by ${MIN_LEAD} or more)`);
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

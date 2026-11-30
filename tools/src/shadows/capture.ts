/**
 * The shadows check's camera: engine frames of the painted valley at chosen hours, and what the page knows about every piece in view.
 *
 * For each view and each hour it writes, into the capture folder:
 *   <view>-<minute>-C.png   the frame as the engine draws it (casts and cover shade on), grade held off
 *   <view>-<minute>-K.png   the same frame with the shadow pass out and the cover's shade on (C minus K is the engine's cast alone)
 *   <view>-<minute>-N.png   the same frame with the cover's shade out too (the engine's `shadow` lever), what the plates alone carry
 *   <view>.json             the page's own sun table, the camera's box, and per hour: every piece in view with its box, its foot and its alpha as a bit mask
 * The measure (measure.ts) reads these files only, so it can be run again and again without a browser. The clock is held like painted-gate.ts holds its golden hour.
 *
 * The clouds' shade is taken out of every frame (it drifts with the wall clock, so no two frames would agree on it). The grade is held off for all of them: it is a colour pass over the whole frame, and a number about the light of the land should not move with a grade that is still being tuned.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Browser, sleep, type Page } from '../../../game/e2e/cdp';
import { serve, wake } from '../../../game/e2e/frame-probe';

/** how long a wait for the land to settle may last (see painted-gate.ts) */
const SETTLE_MS = Number(process.env.GATE_SETTLE_MS) > 0 ? Number(process.env.GATE_SETTLE_MS) : 180_000;

/**
 * the hours of the check, in minutes of the day: morning, the golden hour of the painted gate, and late afternoon; and 18:30, a fourth that only the calibration reads (the hours
 * the grade lane's shadow audit took its persistence from were 13:24 and 18:30)
 */
export const HOURS = [10 * 60, 13 * 60 + 24, 16 * 60, 18 * 60 + 30] as const;

/** the town door, in painting pixels (painted-gate.ts holds the same point; it is not exported there) */
const DOOR: [number, number] = [1562, 166];

export interface ViewSpec {
  name: string;
  /** painting pixels: a point, or a slot's middle plus an offset */
  look: [number, number] | { slot: string; dx: number; dy: number; mirror?: boolean };
}

export const VIEWS: ViewSpec[] = [
  { name: 'door', look: DOOR },
  { name: 'bridge', look: { slot: 'core/old-bridge', dx: 147, dy: 59 } },
  { name: 'pine', look: [773, 1199] },
];

const SETTLED = `(() => { const p = window.__game.painted; return !!p && !!p.stream && p.stream.standingLit() && p.settled() && !p.bandJobs.size && !p.windJob && !p.alphaJob && !p.standingJob && !p.alphaQueue.length && !p.shadeQueue.length; })()`;
const STOP = `(() => { const w = window.__game.world; w.game.loop.stop(); const r = w.game.renderer; r.preRender(); w.game.scene.render(r); r.postRender(); return 1; })()`;
const GO = `(() => { const g = window.__game; g.world.game.loop.start(g.world.game.step.bind(g.world.game)); return 1; })()`;
const RENDER = `(() => { const w = window.__game.world; const r = w.game.renderer; r.preRender(); w.game.scene.render(r); r.postRender(); return 1; })()`;

/** the camera's box in painting pixels, the zoom (frame px per painting px), and the page's sun table (a painted land replaces the bundle's with its own rows) */
const VIEW = `(() => {
  const g = window.__game; const p = g.painted; const w = g.world; const v = w.cameras.main.worldView; const art = 1 / [...p.unitImgs.values()][0].scaleX;
  const [ox, oy] = p.origin; const W = w.game.canvas.width;
  return { box: [(v.x - ox) * art, (v.y - oy) * art, (v.x + v.width - ox) * art, (v.y + v.height - oy) * art], zoom: W / (v.width * art), size: [W, w.game.canvas.height], sun: p.bundle.params.light.sun, minute: p.minuteNow(), castSun: w.cast.shadowsSun };
})()`;

/** her, her rim copies and her contact patch moved together to a point of the painting (as the gate stills do), and her shadow laid by one pass of the cast layer */
const placeFigure = (cx: number, cy: number): string => `(() => {
  const g = window.__game; const w = g.world; const p = w.player; const [ox, oy] = g.painted.origin; const art = 1 / [...g.painted.unitImgs.values()][0].scaleX;
  const nx = ox + ${cx} / art, ny = oy + ${cy} / art; const dx = nx - p.x, dy = ny - p.y;
  const same = w.children.list.filter((o) => o !== p && o.texture && o.texture.key === p.texture.key && Math.abs(o.x - p.x) < 2 && Math.abs(o.y - p.y) < 2);
  const patch = w.children.list.filter((o) => o.texture && /^painted:contact/.test(o.texture.key));
  const orig = [p, ...same, ...patch].map((o) => [o, o.x, o.y, o.depth]);
  for (const o of [...same, ...patch]) { o.x += dx; o.y += dy; o.setDepth(o.depth + dy); }
  p.x = nx; p.y = ny; p.setDepth(p.depth + dy); window.__fig = { p, same, patch, orig };
  return same.length;
})()`;
const restoreFigure = `(() => { const { p, same, orig } = window.__fig; for (const o of [p, ...same]) o.setVisible(true); for (const [o, x, y, d] of orig) { o.x = x; o.y = y; o.setDepth(d); } return 1; })()`;
/** one pass of the cast layer for the held minute, over the camera's view (the loop is stopped, so nothing else lays the shadow) */
const CAST_NOW = `(() => { const w = window.__game.world; w.cast.update(window.__game.painted.minuteNow(), w.cameras.main.worldView); return 1; })()`;
/** the shadow pass out of the frame, the cover's shade left on */
const CAST_OFF = `(() => { window.__game.world.cast.hide(); return 1; })()`;
/** the cover's shade out of the frame too (with CAST_OFF, what the engine's `shadow` lever does each frame): the plates alone */
const COVER_OFF = `(() => { const g = window.__game; if (g.painted.coverImg) g.painted.coverImg.setVisible(false); return 1; })()`;

/**
 * In the page: every standing thing in view that the cast pass knows or should know (the plate's pieces, the kit's props, the figure), as boxes in frame pixels
 * with the alpha as a bit mask (row-major, most significant bit first, base64): what the engine draws, thresholded as the cast pass reads it (alpha 128 or more).
 */
const PIECES = `(() => {
  const g = window.__game; const w = g.world; const p = g.painted; const cast = w.cast; const v = w.cameras.main.worldView;
  const W = w.game.canvas.width, H = w.game.canvas.height; const k = W / v.width;
  const sprIdx = new Map(p.sprites.map((s, i) => [s, i]));
  const casters = new Map(cast.casters.map((c) => [c.image, c]));
  const tmp = document.createElement('canvas'); const tctx = tmp.getContext('2d', { willReadFrequently: true });
  const out = []; const seen = new Set();
  const fig = window.__fig ? new Set([window.__fig.p, ...window.__fig.same]) : new Set();
  const note = (o, src) => {
    if (seen.has(o)) return; seen.add(o);
    if (!o.visible || !o.frame || !o.texture || o.alpha === 0) return;
    if (o.type !== 'Sprite' && o.type !== 'Image') return;
    const f = o.frame; const dw = f.cutWidth * Math.abs(o.scaleX) * k, dh = f.cutHeight * Math.abs(o.scaleY) * k;
    const left = (o.x - v.x) * k - o.originX * dw, top = (o.y - v.y) * k - o.originY * dh;
    if (left > W || top > H || left + dw < 0 || top + dh < 0) return;
    const tex = String(o.texture.key);
    const i = sprIdx.get(o); const obj = i === undefined ? null : p.spriteObj[i];
    let kind = obj ? 'piece' : o === w.player ? 'figure' : /kit/.test(tex) ? 'kit' : null;
    if (fig.has(o) && o !== w.player) return;
    if (!kind || /^cast[:-]/.test(tex)) return;
    // a thing that walks (an animal) is an actor, not a standing piece: the figure is the one actor the check keeps, as its control
    const c0 = casters.get(o);
    if (kind === 'kit' && (!c0 || c0.mode === 'moving')) return;
    const tw = Math.max(1, Math.ceil(dw)), th = Math.max(1, Math.ceil(dh));
    tmp.width = tw; tmp.height = th; tctx.imageSmoothingEnabled = false;
    tctx.save(); if (o.flipX) { tctx.translate(tw, 0); tctx.scale(-1, 1); } tctx.drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, dw, dh); tctx.restore();
    const a = tctx.getImageData(0, 0, tw, th).data; const bytes = new Uint8Array(Math.ceil(tw * th / 8));
    for (let j = 0; j < tw * th; j++) if (a[j * 4 + 3] >= 128) bytes[j >> 3] |= 128 >> (j & 7);
    let s = ''; for (let j = 0; j < bytes.length; j += 8192) s += String.fromCharCode.apply(null, bytes.subarray(j, j + 8192));
    const c = casters.get(o);
    out.push({ kind, id: obj ? obj.i : null, objKind: obj ? obj.kind : null, tex: kind === 'piece' ? tex.split('@')[0] : tex, box: [Math.round(left), Math.round(top), tw, th],
      depthRow: obj ? Math.round((o.depth - v.y) * k) : null, objBox: obj ? [obj.x0, obj.y0, obj.w, obj.h] : null, objFoot: obj ? [obj.fx, obj.fy] : null,
      mass: obj ? p.massOf(obj) : false, caster: c ? { mode: c.mode, enabled: c.enabled, layer: c.layer } : null, mask: btoa(s) });
  };
  for (const s of p.sprites) note(s, 'piece');
  for (const o of w.children.list) note(o, 'other');
  return JSON.stringify(out);
})()`;

export interface CapturedPiece {
  kind: 'piece' | 'kit' | 'figure';
  id: number | null;
  objKind: string | null;
  tex: string;
  /** frame pixels: left, top, width, height */
  box: [number, number, number, number];
  depthRow: number | null;
  objBox: [number, number, number, number] | null;
  objFoot: [number, number] | null;
  mass: boolean;
  caster: { mode: string; enabled: boolean; layer: string } | null;
  mask: string;
}

export interface CapturedView {
  view: string;
  box: [number, number, number, number];
  zoom: number;
  size: [number, number];
  sun: { alpha: number; cap: number; keys: { at: string; right: number; down: number }[] };
  hours: { minute: number; pageMinute: number; castSun: string; pieces: CapturedPiece[] }[];
  renderer: string;
}

async function lookOf(page: Page, spec: ViewSpec): Promise<[number, number]> {
  if (Array.isArray(spec.look)) return spec.look;
  const { slot, dx, dy } = spec.look;
  const r = await page.eval<number[]>(`(() => { const g = window.__game; const s = g.bundle.map.slots.find((x) => x.id === '${slot}'); const p = g.painted; return [s.x, s.y, s.w, s.h, p.x0, p.y0]; })()`);
  const [sx, sy, sw, sh, x0, y0] = r as [number, number, number, number, number, number];
  return [(sx + sw / 2 - x0) * 64 + dx, (sy + sh / 2 - y0) * 64 + dy];
}

/** Takes every view at every hour into `out`; returns the page's own record of each view. */
export async function captureViews(target: string, out: string, views: ViewSpec[] = VIEWS, hours: readonly number[] = HOURS): Promise<CapturedView[]> {
  mkdirSync(out, { recursive: true });
  let url = target;
  let server: { close(): void } | undefined;
  if (target.startsWith('dist:')) {
    const s = await serve(target.slice(5));
    server = s.server;
    url = s.url;
  }
  const browser = await Browser.launch();
  const result: CapturedView[] = [];
  try {
    const page = await browser.newPage({ width: 1920, height: 1080, mobile: false });
    await wake(page, url, 'core/slid-bank', '&sky=clear');
    await page.waitFor(SETTLED, 'the land after waking', SETTLE_MS, false);
    const renderer = await page.eval<string>(`(() => { const c = document.createElement('canvas').getContext('webgl'); const e = c && c.getExtension('WEBGL_debug_renderer_info'); return e ? String(c.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'unknown'; })()`);
    await page.eval(`(document.getElementById('ui').style.visibility = 'hidden', 1)`);
    // the clouds' shade drifts on the wall clock and is the sky's, not a piece's: it is taken out of every frame (the engine's `cloud` lever is read once at mount, so the pass is dropped here)
    await page.eval(`(() => { const p = window.__game.painted; if (p.cloudShade) { for (const i of p.cloudShade.images) i.setVisible(false); p.cloudShade = undefined; } return 1; })()`);
    for (const spec of views) {
      const look = await lookOf(page, spec);
      await page.eval(`(window.__game.painted.lookAt(${look[0]}, ${look[1]}), 1)`);
      const rec: CapturedView = { view: spec.name, box: [0, 0, 0, 0], zoom: 0, size: [0, 0], sun: { alpha: 0, cap: 0, keys: [] }, hours: [], renderer };
      for (const minute of hours) {
        await page.eval(`(() => { const p = window.__game.painted; const day = p.bundle.params.day_length_ms; const tick = ((${minute} * day / 1440 - day / 2) % day + day) % day; p.setHold('clock,wind,grass,water,grade,nofog,nomist'); p.frozenTick = tick; p.session.tick = tick; return tick; })()`);
        await sleep(1500);
        await page.waitFor(SETTLED, `the land's work at ${spec.name} ${minute}`, SETTLE_MS, false);
        await sleep(3000);
        await page.eval(STOP);
        // the figure stands in the middle of the view: the one thing in the frame that is an actor's cast, the measure's control
        const v0 = await page.eval<{ box: number[] }>(VIEW);
        await page.eval(placeFigure((v0.box[0]! + v0.box[2]!) / 2, (v0.box[1]! + v0.box[3]!) / 2));
        await page.eval(CAST_NOW);
        await page.eval(RENDER);
        await sleep(300);
        const v = await page.eval<{ box: [number, number, number, number]; zoom: number; size: [number, number]; sun: CapturedView['sun']; minute: number; castSun: string }>(VIEW);
        const pieces = JSON.parse(await page.eval<string>(PIECES)) as CapturedPiece[];
        await page.screenshot(join(out, `${spec.name}-${minute}-C.png`));
        // K: the shadow pass out, the cover's shade still on (what C minus K is: the engine's cast alone); N: the cover out too (what the plates carry)
        await page.eval(CAST_OFF);
        await page.eval(RENDER);
        await sleep(300);
        await page.screenshot(join(out, `${spec.name}-${minute}-K.png`));
        await page.eval(COVER_OFF);
        await page.eval(RENDER);
        await sleep(300);
        await page.screenshot(join(out, `${spec.name}-${minute}-N.png`));
        await page.eval(restoreFigure);
        await page.eval(GO);
        rec.box = v.box;
        rec.zoom = v.zoom;
        rec.size = v.size;
        rec.sun = v.sun;
        rec.hours.push({ minute, pageMinute: v.minute, castSun: v.castSun, pieces });
        console.log(`captured ${spec.name} ${minute}: ${pieces.length} pieces, page minute ${v.minute.toFixed(1)}, cast sun ${v.castSun}`);
      }
      writeFileSync(join(out, `${spec.name}.json`), JSON.stringify(rec));
      result.push(rec);
    }
    page.close();
    return result;
  } finally {
    await browser.close();
    server?.close();
  }
}

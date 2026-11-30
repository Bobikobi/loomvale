/**
 * The cast and the kit objects at the painted lands' size (lane valley-scale-59, DECISIONS 2026-11-29): the sheets of every figure, animal, prop and item are
 * reduced HERE, at bundle time, from their native drawing, by area with the colours locked to the sheet's own palette; the engine then shows them one sheet pixel to
 * one art pixel (`fit_permille` 1000), so no nearest scale of a picture ever runs on the screen.
 *
 * One factor for everything: `CAST_SCALE` = the figure's painted height over the height the kit draws the adult at (game/src/contact.ts: `FIGURE_ART_H` over
 * `FIGURE_DRAWN_ART_H`). A clip sheet shown at `fit_permille` 698 comes out at 0.698 x CAST_SCALE of its native size, a sheet shown at 1:1 at CAST_SCALE.
 * Each frame is reduced about the sprite's own origin (the clip's or stride's anchor, else the bottom middle of the frame), so the origin stays on a pixel edge (the drawn
 * picture keeps the ground point it had). A figure, an animal and an item keep their frame size and anchor; a prop's frame shrinks with its drawing (`shrinks`), so the
 * engine's reads of a prop's frame (a lamp's head, a glint) stay true. A clip's `hand` and `head` points are carried the same way. Two props are cut to a height by
 * hand (`CAST_OBJECT_ART_H` in contact.ts), the rest follow the one factor.
 *
 * The reduction, per output pixel: the source box it covers (fractional edges, area weights). Opaque when half the box is opaque. Its colour: where the box holds enough
 * of the ink (a dark pixel) the ink wins, a share of `INK.edge` on the figure's edge and `INK.inner` inside (an outline and an eye are one pixel wide and an average
 * would grey them out), else the area mean of the box's lit pixels; then snapped to the nearest colour of the sheet's own palette, so no colour appears that the
 * sheet did not have.
 *
 * Pure parts are tested alone (tools/test/cast-scale.test.ts); `writeCastScale` reads the kit files `pnpm bundle` has copied and writes the reduced ones beside them.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PNG } from 'pngjs';
import { CAST_OBJECT_ART_H, FIGURE_ART_H, FIGURE_DRAWN_ART_H } from '../../../game/src/contact';
import { readPng } from '../pngcache';
import { harmoniseSheet } from './harmonise';

/** the one factor: the figure's painted height over the height it is drawn at */
export const CAST_SCALE = FIGURE_ART_H / FIGURE_DRAWN_ART_H;

/** Whether a placed prop's reduced sheet is harmonised with the painting (tools/src/kit/harmonise.ts, F7). On unless `CAST_HARMONISE=0`, the switch the before stills are built with. */
export const CAST_HARMONISE = process.env.CAST_HARMONISE !== '0';

export interface Ink {
  /** a pixel this dark (luma, 0-255) is ink: an outline, an eye, a line of shade (the measure's own limit, SCALE_STOCK 1013 section C) */
  luma: number;
  /** the share of a box's lit area that must be ink for the ink to win, on the figure's edge and inside it */
  edge: number;
  inner: number;
}
export const INK: Ink = { luma: 75, edge: 0.2, inner: 0.35 };

/** the folders of the kit that are drawn in the world at the density of the painted lands (tiles and the 16 px stand-ins are not) */
export const CAST_GROUPS: readonly string[] = ['chars', 'creatures', 'props', 'items'];

export interface Rgba {
  /** the sheet's width and height in pixels */
  width: number;
  height: number;
  data: Uint8Array | Buffer;
}

const luma = (r: number, g: number, b: number): number => (r * 299 + g * 587 + b * 114) / 1000;

/** the distinct colours of the opaque pixels of a sheet, as `[r, g, b]` triples in a flat array */
export function paletteOf(img: Rgba): number[] {
  const seen = new Set<number>();
  const d = img.data;
  for (let i = 0; i < img.width * img.height; i++) {
    if ((d[i * 4 + 3] ?? 0) === 0) continue;
    seen.add(((d[i * 4] ?? 0) << 16) | ((d[i * 4 + 1] ?? 0) << 8) | (d[i * 4 + 2] ?? 0));
  }
  const out: number[] = [];
  for (const c of [...seen].sort((a, b) => a - b)) out.push((c >> 16) & 255, (c >> 8) & 255, c & 255);
  return out;
}

/** the nearest colour of a palette to a colour, in luma-weighted squared distance */
function snap(pal: readonly number[], r: number, g: number, b: number): [number, number, number] {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < pal.length; i += 3) {
    const dr = pal[i]! - r;
    const dg = pal[i + 1]! - g;
    const db = pal[i + 2]! - b;
    const d = 0.299 * dr * dr + 0.587 * dg * dg + 0.114 * db * db;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return [pal[best]!, pal[best + 1]!, pal[best + 2]!];
}

/**
 * One frame (a cell of `cw` x `ch` pixels at (`cx`, `cy`) of `src`) reduced by `ratio` about the point (`ox`, `oy`) of the cell, written into the same cell of `dst`
 * (which must be empty). The origin lands on itself, so a whole-pixel origin stays on a pixel edge.
 */
export interface Cell {
  /** the cell's corner in its sheet, its size, and the point of it the reduction holds fixed */
  cx: number;
  cy: number;
  w: number;
  h: number;
  ox: number;
  oy: number;
}

export function reduceCell(src: Rgba, dst: Rgba, cx: number, cy: number, cw: number, ch: number, ox: number, oy: number, ratio: number, pal: readonly number[], ink: Ink = INK, to: Cell = { cx, cy, w: cw, h: ch, ox, oy }): void {
  const tw = to.w;
  const th = to.h;
  const n = tw * th;
  const lit = new Float32Array(n); // lit area of the box, in source pixels
  const inkArea = new Float32Array(n);
  const mean = new Float32Array(n * 3); // area mean of the lit pixels that are not ink
  const meanW = new Float32Array(n);
  const inkMean = new Float32Array(n * 3);
  const inv = 1 / ratio;
  const boxArea = inv * inv;
  const s = src.data;
  for (let v = 0; v < th; v++) {
    const y0 = oy + (v - to.oy) * inv;
    const y1 = oy + (v + 1 - to.oy) * inv;
    for (let u = 0; u < tw; u++) {
      const x0 = ox + (u - to.ox) * inv;
      const x1 = ox + (u + 1 - to.ox) * inv;
      const k = v * tw + u;
      for (let j = Math.max(0, Math.floor(y0)); j < Math.min(ch, Math.ceil(y1)); j++) {
        const wy = Math.min(y1, j + 1) - Math.max(y0, j);
        if (wy <= 0) continue;
        for (let i = Math.max(0, Math.floor(x0)); i < Math.min(cw, Math.ceil(x1)); i++) {
          const wx = Math.min(x1, i + 1) - Math.max(x0, i);
          if (wx <= 0) continue;
          const p = ((cy + j) * src.width + cx + i) * 4;
          if ((s[p + 3] ?? 0) === 0) continue;
          const w = wx * wy;
          const r = s[p]!;
          const g = s[p + 1]!;
          const b = s[p + 2]!;
          lit[k] = lit[k]! + w;
          if (luma(r, g, b) < ink.luma) {
            inkArea[k] = inkArea[k]! + w;
            inkMean[k * 3] = inkMean[k * 3]! + r * w;
            inkMean[k * 3 + 1] = inkMean[k * 3 + 1]! + g * w;
            inkMean[k * 3 + 2] = inkMean[k * 3 + 2]! + b * w;
          } else {
            meanW[k] = meanW[k]! + w;
            mean[k * 3] = mean[k * 3]! + r * w;
            mean[k * 3 + 1] = mean[k * 3 + 1]! + g * w;
            mean[k * 3 + 2] = mean[k * 3 + 2]! + b * w;
          }
        }
      }
    }
  }
  const solid = (u: number, v: number): boolean => u >= 0 && v >= 0 && u < tw && v < th && lit[v * tw + u]! / boxArea >= 0.5;
  const d = dst.data;
  for (let v = 0; v < th; v++) {
    for (let u = 0; u < tw; u++) {
      const k = v * tw + u;
      if (!solid(u, v)) continue;
      const edge = !solid(u - 1, v) || !solid(u + 1, v) || !solid(u, v - 1) || !solid(u, v + 1);
      const share = inkArea[k]! / lit[k]!;
      const inked = inkArea[k]! > 0 && (share >= (edge ? ink.edge : ink.inner) || meanW[k]! === 0);
      let r: number;
      let g: number;
      let b: number;
      if (inked) {
        r = inkMean[k * 3]! / inkArea[k]!;
        g = inkMean[k * 3 + 1]! / inkArea[k]!;
        b = inkMean[k * 3 + 2]! / inkArea[k]!;
      } else {
        r = mean[k * 3]! / meanW[k]!;
        g = mean[k * 3 + 1]! / meanW[k]!;
        b = mean[k * 3 + 2]! / meanW[k]!;
      }
      const [pr, pg, pb] = snap(pal, r, g, b);
      const p = ((to.cy + v) * dst.width + to.cx + u) * 4;
      d[p] = pr;
      d[p + 1] = pg;
      d[p + 2] = pb;
      d[p + 3] = 255;
    }
  }
}

/** A whole sheet of `frames` cells in `cols` columns, each reduced about (`ox`, `oy`); the palette is the whole source sheet's. */
export function reduceSheet(src: Rgba, cw: number, ch: number, cols: number, frames: number, ox: number, oy: number, ratio: number, ink: Ink = INK): Rgba {
  const dst: Rgba = { width: src.width, height: src.height, data: new Uint8Array(src.width * src.height * 4) };
  const pal = paletteOf(src);
  for (let f = 0; f < frames; f++) reduceCell(src, dst, (f % cols) * cw, Math.floor(f / cols) * ch, cw, ch, ox, oy, ratio, pal, ink);
  return dst;
}

/** The size of a frame that shrinks with its drawing: the width an even number (the origin, the bottom middle, stays on a pixel edge), the height whole. */
export function shrunkSize(cw: number, ch: number, ratio: number): { w: number; h: number } {
  return { w: 2 * Math.ceil((cw * ratio) / 2), h: Math.ceil(ch * ratio) };
}

/**
 * A whole sheet with every frame reduced and the frame shrunk to `shrunkSize`, about the frame's bottom middle (the origin a prop is placed by). The frame's bottom middle
 * of the source (cw/2, ch) is the new frame's bottom middle, so the drawing stands where it stood and the frame is as tight as it was.
 */
export function shrinkSheet(src: Rgba, cw: number, ch: number, cols: number, frames: number, ratio: number, ink: Ink = INK): { img: Rgba; w: number; h: number } {
  const { w, h } = shrunkSize(cw, ch, ratio);
  const rows = Math.ceil(frames / cols);
  const dst: Rgba = { width: cols * w, height: rows * h, data: new Uint8Array(cols * w * rows * h * 4) };
  const pal = paletteOf(src);
  for (let f = 0; f < frames; f++) {
    const col = f % cols;
    const row = Math.floor(f / cols);
    reduceCell(src, dst, col * cw, row * ch, cw, ch, cw / 2, ch, ratio, pal, ink, { cx: col * w, cy: row * h, w, h, ox: w / 2, oy: h });
  }
  return { img: dst, w, h };
}

/** The tallest opaque drawing of any frame of a sheet, in rows. */
export function opaqueHeight(src: Rgba, cw: number, ch: number, cols: number, frames: number): number {
  let best = 0;
  for (let f = 0; f < frames; f++) {
    const x0 = (f % cols) * cw;
    const y0 = Math.floor(f / cols) * ch;
    let lo = ch;
    let hi = -1;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if ((src.data[((y0 + y) * src.width + x0 + x) * 4 + 3] ?? 0) > 0) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
    best = Math.max(best, hi - lo + 1);
  }
  return best;
}

/** A point of a frame carried by the reduction about the origin, to a whole pixel (the bundle holds integers). */
export function carryPoint(p: readonly [number, number], origin: readonly [number, number], ratio: number): [number, number] {
  return [Math.round(origin[0] + (p[0] - origin[0]) * ratio), Math.round(origin[1] + (p[1] - origin[1]) * ratio)];
}

/** What the bundle's sprite entry holds of a cast sprite (the fields this step reads and the ones it replaces). */
export interface CastSprite {
  url: string;
  w: number;
  h: number;
  frames: number;
  cols?: number;
  density: number;
  stride?: { travel_mpx: number; anchor: [number, number] };
  clip?: { anchor: [number, number]; fit_permille?: number; hand?: [number, number][] };
  creature_clip?: { anchor: [number, number]; fit_permille?: number; head?: [number, number] };
}

/** The reduced entry's replaced fields: what the painted page lays over the bundle's entry of the same ref. */
export interface CastOverlay {
  url: string;
  /** a prop's frame shrinks with its drawing: the new frame size (the sheet is cut by it) */
  w?: number;
  h?: number;
  /** a walk sheet's stride: its anchor stays, the travel of one cycle shrinks with the picture so the feet keep the ground (the manager's ruling, 29.11) */
  stride?: NonNullable<CastSprite['stride']>;
  clip?: NonNullable<CastSprite['clip']>;
  creature_clip?: NonNullable<CastSprite['creature_clip']>;
}

/** the kit-relative path of a bundle ref (`core/base-kit:chars/human_down` is `chars/human_down`) */
const pathOf = (ref: string): string => ref.slice(ref.indexOf(':') + 1);

/** Whether a sprite is part of the cast: a world sprite of the painted density, in one of the groups. */
export function inCast(ref: string, s: Pick<CastSprite, 'density'>): boolean {
  return s.density === 4 && CAST_GROUPS.includes(pathOf(ref).split('/')[0] ?? '');
}

/** The ratio a sprite is reduced by: its own fit (the share its sheet was shown at) times the one factor. */
export function ratioOf(s: CastSprite): number {
  const fit = (s.clip?.fit_permille ?? s.creature_clip?.fit_permille ?? 1000) / 1000;
  return fit * CAST_SCALE;
}

/** Whether a sprite's frame shrinks with its drawing: a placed prop (a bottom-middle origin, no clip, no stride). Figures, animals and items keep the frame they have. */
export function shrinks(ref: string, s: CastSprite): boolean {
  return pathOf(ref).startsWith('props/') && !s.clip && !s.creature_clip && !s.stride;
}

/** The height a hand-cut object is cut to (`core/base-kit:props/sign` is looked up as `props/sign`), or undefined for one that follows the figure's factor. */
export const cutHeightOf = (ref: string): number | undefined => CAST_OBJECT_ART_H[pathOf(ref)];

/**
 * The point a sprite's frame stands on: its clip's or stride's anchor (both coordinates: a creature stands off the frame's middle, `creatureX` in clips.ts shifts it by the
 * anchor's x, and the overlay keeps that anchor, so the reduction must hold it fixed), else the bottom middle of the frame (the origin every prop is placed by).
 */
export function originOf(s: CastSprite): [number, number] {
  const a = s.clip?.anchor ?? s.creature_clip?.anchor ?? s.stride?.anchor;
  return a ? [a[0], a[1]] : [s.w / 2, s.h];
}

/** The overlay entry of one sprite: where its reduced sheet lies, and its clip with the fit taken into the picture and the hand and head points carried. */
export function overlayOf(s: CastSprite, url: string, ratio = ratioOf(s), frame?: { w: number; h: number }): CastOverlay {
  const origin = originOf(s);
  const out: CastOverlay = { url };
  if (frame) {
    out.w = frame.w;
    out.h = frame.h;
  }
  if (s.stride) out.stride = { ...s.stride, travel_mpx: Math.round(s.stride.travel_mpx * ratio) };
  if (s.clip) {
    const { fit_permille: _fit, hand, ...rest } = s.clip;
    out.clip = { ...rest, ...(s.clip.fit_permille === undefined ? {} : { fit_permille: 1000 }), ...(hand ? { hand: hand.map((h) => carryPoint(h, origin, ratio)) } : {}) };
  }
  if (s.creature_clip) {
    const { fit_permille: _fit, head, ...rest } = s.creature_clip;
    out.creature_clip = { ...rest, ...(s.creature_clip.fit_permille === undefined ? {} : { fit_permille: 1000 }), ...(head ? { head: carryPoint(head, origin, ratio) } : {}) };
  }
  return out;
}

/** The url of a sprite's reduced sheet: beside the painted lands' kit, under `kit/cast`. */
export const castUrl = (url: string): string => url.replace(/^kit\//, 'kit/cast/');

export interface CastReport {
  sprites: number;
  files: number;
  skipped: string[];
}

/**
 * Reduces every cast sprite of the bundle's table: reads the kit file at `publicDir/<url>`, writes the reduced sheet at `publicDir/<castUrl>` (several refs may share one
 * file; it is written once) and returns the overlay by ref. A sprite whose sheet is not the size its frames say stops the build: it would be cut in the wrong cells.
 */
export function buildCast(sprites: Record<string, CastSprite>, publicDir: string): { overlay: Record<string, CastOverlay>; report: CastReport } {
  const overlay: Record<string, CastOverlay> = {};
  const written = new Set<string>();
  const skipped: string[] = [];
  const ratios = new Map<string, number>();
  for (const [ref, s] of Object.entries(sprites).sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (!inCast(ref, s)) continue;
    const to = castUrl(s.url);
    const png = readPng(join(publicDir, s.url));
    const cols = s.cols ?? s.frames;
    const rows = Math.ceil(s.frames / cols);
    if (png.width !== cols * s.w || png.height !== rows * s.h) throw new Error(`cast scale: ${ref} is ${png.width} x ${png.height}, its ${s.frames} frames of ${s.w} x ${s.h} in ${cols} columns need ${cols * s.w} x ${rows * s.h}`);
    // the one factor, or for a hand-cut object the height it is cut to over the tallest drawing of its sheet
    const cut = cutHeightOf(ref);
    const ratio = cut === undefined ? ratioOf(s) : cut / opaqueHeight(png, s.w, s.h, cols, s.frames);
    const frame = shrinks(ref, s) ? shrunkSize(s.w, s.h, ratio) : undefined;
    overlay[ref] = overlayOf(s, to, ratio, frame);
    if (written.has(to)) {
      if (ratios.get(to) !== ratio) throw new Error(`cast scale: ${ref} shares ${s.url} with a sprite reduced by another ratio`);
      continue;
    }
    written.add(to);
    ratios.set(to, ratio);
    const [ox, oy] = originOf(s);
    const out = frame ? shrinkSheet(png, s.w, s.h, cols, s.frames, ratio).img : reduceSheet(png, s.w, s.h, cols, s.frames, ox, oy, ratio);
    if (frame && CAST_HARMONISE) harmoniseSheet(out, frame.w, frame.h, cols, s.frames);
    const file = join(publicDir, to);
    mkdirSync(dirname(file), { recursive: true });
    const res = new PNG({ width: out.width, height: out.height });
    res.data = Buffer.from(out.data);
    writeFileSync(file, PNG.sync.write(res, { colorType: 6, deflateLevel: 9, filterType: -1 }));
  }
  return { overlay, report: { sprites: Object.keys(overlay).length, files: written.size, skipped } };
}

/**
 * The valley's patches of deep grass, which hide a figure's feet (the owner's yes, 23.12: `decisions/2026-12-23-deep-grass-patches.md`; `?deepgrass=0` takes them out, `all` fills the whole meadow, a
 * measure's), and one trial, off unless the address asks: a wave of wind one can see roll over the meadow (`?grasswave=1`, or `=rest` for gusts with a rest between them; `&grasstone=0.06`
 * lets the blades lighten by that share as it passes, `&grassat=20` stops the wave at that second, for a still). Pure: no Phaser, no browser. The grass's worker is told the same choice, so a blade is the same whichever thread makes it.
 */
import { hash, vnoise } from './painted-blades-core';

/** A patch of deep grass: its middle and its reach, art px from the picture's corner (a tile is 64, the picture starts one tile in). */
export interface DeepPlace {
  x: number;
  y: number;
  rx: number;
  ry: number;
}

export type Deep = 'off' | 'places' | 'all';

export interface GrassTrial {
  deep: Deep;
  wave?: { rest: number; tone: number; at?: number };
}

/** On the way of the first quests, in open meadow no tree's crown covers, clear of the road, the camp's slot and every item: from the axe down the west bank, from the camp to the road, and from the camp to the logs and herbs in the south-east. */
export const DEEP_PLACES: readonly DeepPlace[] = [
  { x: 214, y: 531, rx: 61, ry: 32 },
  { x: 930, y: 928, rx: 67, ry: 32 },
  { x: 1316, y: 934, rx: 70, ry: 48 },
];

/** the heights a deep blade stands, px: a few, for every height is a row of shapes on the sheet */
export const DEEP_H: readonly number[] = [13, 15, 17, 19];
/** the share of a deep blade's height that hides a body: the feet and no more (the owner's pick: 6 to 8 of the 50 px, both knees in view); the blades before it stand over the shin */
export const DEEP_HIDE = 0.45;
/** the narrowest piece of a body the deep grass's cut leaves hanging, art px */
export const DEEP_STRIP = 3;

/**
 * Takes the hanging strips off a body cut by the deep grass. Where the grass's edge falls between two blades just at a leg's own side, a strip of shin one or two px wide hung below the rest of the
 * cut. From the lowest row up: a piece of the body still in view that is under `least` px wide, where the body itself is wider, is cut from that row down, and so is the dark edge `side` px beside it.
 * `rows` holds the first hidden row of each column of the frame and is changed in place; `body` is the frame's drawn px. A part of the body that is narrow by itself stays.
 */
export function cutStrips(rows: Int32Array, body: Uint8Array, w: number, h: number, least: number, side: number): void {
  let from = h;
  for (let c = 0; c < w; c++) from = Math.min(from, rows[c]!);
  for (let y = h - 1; y >= from; y--) {
    const at = y * w;
    for (let c = 0; c < w; ) {
      if (!body[at + c]) {
        c++;
        continue;
      }
      let end = c;
      while (end < w && body[at + end]) end++;
      if (end - c >= least) {
        for (let k = c; k < end; ) {
          if (rows[k]! <= y) {
            k++;
            continue;
          }
          let to = k;
          while (to < end && rows[to]! > y) to++;
          if (to - k < least) for (let q = Math.max(0, k - side); q < Math.min(w, to + side); q++) rows[q] = Math.min(rows[q]!, y);
          k = to;
        }
      }
      c = end;
    }
  }
}

/** the widest piece of a foot, art px, that is not left lying by itself before a leg the grass has cut */
export const DEEP_CRUMB = 6;

/**
 * Takes off a crumb of the body that the cut has parted from the rest: at a patch's rim a toe's end lay alone in the open, 3 to 5 px before the leg it belongs to. Only the rows under the cut's highest
 * one are read: a piece still in view there that nothing joins to the body above, and that is `most` px wide or less, is hidden whole. `rows` is changed in place, as `cutStrips` does.
 */
export function cutCrumbs(rows: Int32Array, body: Uint8Array, w: number, h: number, most: number): void {
  let from = h;
  for (let c = 0; c < w; c++) from = Math.min(from, rows[c]!);
  if (from <= 0 || from >= h) return;
  const seen = new Uint8Array(w * (h - from));
  const open = (c: number, y: number): boolean => c >= 0 && c < w && y >= from && y < rows[c]! && y < h && !!body[y * w + c] && !seen[(y - from) * w + c];
  const crumbs: [number, number][] = [];
  for (let y0 = from; y0 < h; y0++) {
    for (let c0 = 0; c0 < w; c0++) {
      if (!open(c0, y0)) continue;
      const piece: [number, number][] = [[c0, y0]];
      seen[(y0 - from) * w + c0] = 1;
      let joined = false;
      let left = c0;
      let right = c0;
      for (let k = 0; k < piece.length; k++) {
        const [c, y] = piece[k]!;
        left = Math.min(left, c);
        right = Math.max(right, c);
        if (y === from && (body[(y - 1) * w + c] || (c > 0 && body[(y - 1) * w + c - 1]) || (c + 1 < w && body[(y - 1) * w + c + 1]))) joined = true;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (open(c + dx, y + dy)) {
          seen[(y + dy - from) * w + c + dx] = 1;
          piece.push([c + dx, y + dy]);
        }
      }
      if (!joined && right - left < most) crumbs.push(...piece);
    }
  }
  for (const [c, y] of crumbs) rows[c] = Math.min(rows[c]!, y);
}

/**
 * The blades' tips on the deep grass's cut, art px over its line (never under it, or a sliver of toe hangs out again), by the world's column alone, so they stand still while a body passes. `cutStrips` takes every tooth narrower than
 * `DEEP_STRIP` off the line, so a foot no blade stands before ended in one ruled edge.
 */
export const deepTip = (x: number): number => Math.floor(hash(x, 0, 138) * 3);

/** Lays the tips on a frame's cut, in place: `left`, `sx` and `sy` as `maskRows` takes them, and `flip` too, so a mirrored figure asks the column of the world its px stands on. */
export function tipRows(rows: Int32Array, left: number, sx: number, sy: number, h: number, flip: boolean): void {
  const w = rows.length;
  for (let c = 0; c < w; c++) if (rows[c]! < h) rows[c] = Math.max(0, Math.min(h, rows[c]! - Math.round(deepTip(Math.floor(left + ((flip ? w - 1 - c : c) + 0.5) * sx)) / sy)));
}

/**
 * Hides the figure's edge where the body it goes round is hidden. The edge is the body's own copies, `rim` px out on every side, under this same cut: over a toe the cut had just taken, the copy's
 * px still stood above the cut, a dark dash alone in the open. A column is seen no further down than `rim` px under the lowest body px in view beside it, so nothing the body shows loses its edge.
 */
export function cutRims(rows: Int32Array, body: Uint8Array, w: number, h: number, rim: number): void {
  if (!rows.some((r) => r < h)) return;
  const low = new Int32Array(w).fill(-1);
  for (let c = 0; c < w; c++) for (let y = Math.min(rows[c]!, h) - 1; y >= 0; y--) if (body[y * w + c]) {
    low[c] = y;
    break;
  }
  for (let c = 0; c < w; c++) {
    let end = -1;
    for (let k = Math.max(0, c - rim); k <= Math.min(w - 1, c + rim); k++) end = Math.max(end, low[k]!);
    // a column with no body in view beside it shows nothing of the edge either
    rows[c] = Math.min(rows[c]!, end < 0 ? 0 : end + rim + 1);
  }
}

/**
 * A figure's cut in deep grass, in place: no strip of it left hanging, then the blades' tips, then the crumbs, for a tip can part a toe that hung on by a px or two, and last the edge round what is
 * hidden now. `rows` holds the first hidden row of each column of the frame, `body` its drawn px; the rest as `tipRows` takes it.
 */
export function cutFoot(rows: Int32Array, body: Uint8Array, h: number, left: number, sx: number, sy: number, flip: boolean): void {
  const w = rows.length;
  cutStrips(rows, body, w, h, Math.ceil(DEEP_STRIP / sx), Math.ceil(1 / sx));
  tipRows(rows, left, sx, sy, h, flip);
  cutCrumbs(rows, body, w, h, Math.ceil(DEEP_CRUMB / sx));
  cutRims(rows, body, w, h, Math.ceil(1 / sx));
}

/** the px of a body that are not its drawn line: those with the body on all four sides, by its mask (kept with it, one a frame of a sheet) */
const flesh = new WeakMap<Uint8Array, Uint8Array>();
export function fleshOf(body: Uint8Array, w: number, h: number): Uint8Array {
  let out = flesh.get(body);
  if (!out) {
    out = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let c = 1; c < w - 1; c++) {
      const i = y * w + c;
      if (body[i] && body[i - 1] && body[i + 1] && body[i - w] && body[i + w]) out[i] = 1;
    }
    flesh.set(body, out);
  }
  return out;
}

/**
 * Ends the line round a leg where the leg ends: between two cut legs the lines of both met in one black post under them. In a column the grass cuts, the line is seen no further than `rim` px under
 * the lowest px of the leg itself in view within `rim` + 1 columns. A column with no such px beside it (the line's own outer side) keeps its cut.
 */
export function cutPosts(rows: Int32Array, body: Uint8Array, w: number, h: number, rim: number): void {
  const leg = fleshOf(body, w, h);
  let from = h;
  for (let c = 0; c < w; c++) from = Math.min(from, rows[c]!);
  if (from >= h) return;
  const reach = rim + 1;
  if (lows.length < w) lows = new Int32Array(w);
  const low = lows.fill(-1, 0, w);
  // a cut takes no more than a shin: no leg in view this far over it is another part of the body
  const top = Math.max(0, from - Math.ceil(h / 8));
  for (let c = 0; c < w; c++) for (let y = Math.min(rows[c]!, h) - 1; y >= top; y--) if (leg[y * w + c]) {
    low[c] = y;
    break;
  }
  for (let c = 0; c < w; c++) {
    if (rows[c]! >= h) continue;
    let end = -1;
    for (let k = Math.max(0, c - reach); k <= Math.min(w - 1, c + reach); k++) end = Math.max(end, low[k]!);
    if (end >= 0) rows[c] = Math.min(rows[c]!, end + rim + 1);
  }
}
let lows = new Int32Array(0);

/** A figure's cut outside deep grass, in place: no crumb of a foot alone, no line left where its leg is hidden. `rows` and `body` as `cutFoot` takes them. */
export function cutThin(rows: Int32Array, body: Uint8Array, h: number, sx: number): void {
  const w = rows.length;
  cutCrumbs(rows, body, w, h, Math.ceil(DEEP_CRUMB / sx));
  cutPosts(rows, body, w, h, Math.ceil(1 / sx));
}

/** the rows of a deep blade, from its foot, that ask for clean ground. A short blade that would cross a pebble or a petal is left out; so tall a blade stands before them, or every daisy opens a hole a foot shows through (20 to 24% of the columns under a figure in two of the patches, 2 to 4% so) */
export const DEEP_ROOT = 1;

/** the share of its cells a deep patch fills at the least (the meadow's own is 0.3 to 0.9, 0.6 in the middle): where few stand, a figure's cut legs end over bare ground and it floats */
export const DEEP_FULL = 0.8;

let deep: Deep = 'off';

/** Set once, before the first blade is made, on the main thread and in the worker alike. */
export function setDeep(to: Deep): void {
  deep = to;
}

export const deepNow = (): Deep => deep;

/** Whether deep grass grows at a place: inside a patch, whose rim wanders by about a sixth of its reach. */
export function deepAt(x: number, y: number): boolean {
  if (deep === 'off') return false;
  if (deep === 'all') return true;
  for (const p of DEEP_PLACES) {
    const d = Math.hypot((x - p.x) / p.rx, (y - p.y) / p.ry);
    if (d < 0.8 || (d < 1.2 && d < 1 + (vnoise(x / 17, y / 12, 61) - 0.5) * 0.34)) return true;
  }
  return false;
}

/** The nearest height a deep blade may have. */
export const deepHeight = (h: number): number => DEEP_H.reduce((a, b) => (Math.abs(b - h) < Math.abs(a - h) ? b : a));

/** The wave: its length (4.1 times the figure's 50 px) and its time from crest to crest, which make its speed, and the way it goes, 24 degrees under the screen's right. */
export const WAVE = { length: 205, period: 2.05, x: 0.914, y: 0.407, amp: 0.8, phase: 0 } as const;
/**
 * A blade takes the front up to `lag` s later than its place says (0.35 today) and keeps `sway` of its own movement (0.2 today). Of two neighbours 27 in 100 then stand at different lean steps at a
 * moment, against 35 today and 21 at 0.09 and 0.09: the front reads as one, and the meadow is not one sheet.
 */
export const WAVE_OWN = { lag: 0.15, sway: 0.12 } as const;
/** from one gust to the next where they rest, s */
export const WAVE_REST = 8;

/**
 * The three waves the shader sums, as rows of size, period and phase: one alone, or the same one with a neighbour on each side. The three go over the ground at one speed, so together they are a
 * train of gusts that swells and dies away every `rest` seconds and keeps its form as it travels.
 */
export function waveRows(rest: number): readonly (readonly [number, number, number])[] {
  if (!(rest > 0)) return [[WAVE.amp, WAVE.period, WAVE.phase], [0, WAVE.period, 0], [0, WAVE.period, 0]];
  const turns = 1 / WAVE.period;
  return [
    [WAVE.amp / 2, WAVE.period, WAVE.phase],
    [WAVE.amp / 4, 1 / (turns - 1 / rest), WAVE.phase],
    [WAVE.amp / 4, 1 / (turns + 1 / rest), WAVE.phase],
  ];
}

/** What the address asks. */
export function grassTrialOf(search: string): GrassTrial {
  const q = new URLSearchParams(search);
  const d = q.get('deepgrass');
  const w = q.get('grasswave');
  const tone = Number(q.get('grasstone') ?? 0);
  const at = Number(q.get('grassat') ?? NaN);
  return {
    deep: d === '0' ? 'off' : d === 'all' ? 'all' : 'places',
    ...(w === '1' || w === 'rest' ? { wave: { rest: w === 'rest' ? WAVE_REST : 0, tone: Number.isFinite(tone) ? Math.max(0, Math.min(0.3, tone)) : 0, ...(Number.isFinite(at) ? { at } : {}) } } : {}),
  };
}

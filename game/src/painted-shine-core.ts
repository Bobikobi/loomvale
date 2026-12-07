/**
 * The shine of what reflects light on the painted land (valley, public #1076; the owner, 30.11 and 06.12; light rule L14). One sun strength (painted-sun.ts) drives it together with the cast
 * shadows: the same S that deepens a shadow at noon brightens the glass, and a cloud's shade or a grey day takes both away.
 *
 * L14's four classes, no more: water (its own shader, painted.ts), glass (+20 L* at the peak), metal (+14), wet stone (+10). Polished stone and everything that only looks bright (wood, bark, leaves,
 * thatch, grass, cloth, dry rock, plate metal built into a wall) is out.
 *
 * How it lies on the picture: per reflective piece one small mask cut from the piece's own pixels, in a shape per class (glass: a hot spot, a sun-side rim and a sheen on each pane; metal: a lit line along the sun-facing edge;
 * wet stone: a lit top rim and a bright waterline) - drawn over the piece with ADD, in the sun's colour, at the class's gain for the hour times S. No new art and no pass: a glint is the piece's own texels made brighter.
 * This file is the numbers and the mask; no Phaser here.
 */
import { OVERCAST } from './painted-sun';

export type ShineClass = 'glass' | 'metal' | 'wet';

/** What each class adds to a channel (0..1, on the graded picture) at full gain on a mask texel of full strength. 0.143 moves no source value by more than 20 L* (the glass's peak); the others scale from it. */
export const PEAK_ADD: Readonly<Record<ShineClass, number>> = { glass: 0.143, metal: 0.098, wet: 0.072 };

/** Where each class's L* peak stands (the manager's ruling 07.12 after the first round: the 30.11 proposal's 12 / 8 / 6 read as nothing by eye), for the tests and the report. */
export const PEAK_LSTAR: Readonly<Record<ShineClass, number>> = { glass: 20, metal: 14, wet: 10 };

const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lumaOf = (c: readonly number[]): number => 0.3 * c[0]! + 0.59 * c[1]! + 0.11 * c[2]!;

/** The hour's own curve for glass and metal, 0 to 1: nothing under the horizon or from a dim sun, the most at the high sun (a flat face throws the sun back best when it stands over it), and at 17:00 still over 0.85 of noon. */
export function faceGain(elev: number, sun: readonly number[]): number {
  if (!(elev > 0.03)) return 0;
  return smooth(0.03, 0.2, elev) * smooth(0.02, 0.15, lumaOf(sun)) * (0.8 + 0.2 * clamp(elev / 0.88));
}

/** The water's own low-sun curve (look.ts `sparkleOf`'s height term): wet stone glistens as the river does, the most from a low bright sun; only the night's and the dusk's dark sun is taken off (a 17:00 sun is not dim). */
export function wetGain(elev: number, sun: readonly number[]): number {
  return smooth(0.02, 0.15, lumaOf(sun)) * (0.35 + 0.65 * (1 - clamp(elev))) * (elev > 0.03 ? 1 : 0);
}

/** Light glances off a wet rim from above too: the waterline's floor at any hour the sun is up, as a share of the cap (the manager's ruling 07.12). */
export const WATERLINE_FLOOR = 0.6;

/**
 * A wet stone's gain at an hour: the waterline line keeps `WATERLINE_FLOOR` of the cap while the sun is up (the same sun test as glass), the top rim follows the water's low-sun rule. The image takes `line` as its alpha
 * gain and the top rim's mask is scaled by `top` (the rim's share of the line), so the two lie at their own strengths in one picture.
 */
export function wetGains(elev: number, sun: readonly number[]): { line: number; top: number } {
  const g = wetGain(elev, sun);
  const up = elev > 0.03 ? smooth(0.03, 0.2, elev) * smooth(0.02, 0.15, lumaOf(sun)) : 0;
  const line = Math.max(g, WATERLINE_FLOOR * up);
  return { line, top: line > 0 ? g / line : 0 };
}

/** A class's share of its peak at an hour (0 to 1), before the sun strength S of the place. */
export function classGain(cls: ShineClass, elev: number, sun: readonly number[]): number {
  return cls === 'wet' ? wetGains(elev, sun).line : faceGain(elev, sun);
}

/** The glint's colour: the sun's mean and a quarter of its colour (the water's rule), scaled so the largest channel is 1. */
export function glintColour(sun: readonly number[]): [number, number, number] {
  const m = (sun[0]! + sun[1]! + sun[2]!) / 3;
  const c = [m + (sun[0]! - m) * 0.25, m + (sun[1]! - m) * 0.25, m + (sun[2]! - m) * 0.25];
  const top = Math.max(c[0]!, c[1]!, c[2]!, 1e-6);
  return [c[0]! / top, c[1]! / top, c[2]! / top];
}

const COLOUR_LUMA = (c: readonly number[]): number => 0.3 * c[0]! + 0.59 * c[1]! + 0.11 * c[2]!;

/** What the glint's tint (largest channel 1) loses of the cap's lightness: a warm sun's colour is less light for the same add, so the alpha is lifted by 1 over the colour's luma and an evening glint steps the same L* as a noon one. */
export function glintLift(colour: readonly number[]): number {
  return 1 / Math.max(0.2, COLOUR_LUMA(colour));
}

/**
 * The afternoon's make-up: the same add steps fewer L* on the warm late picture (measured on the valley's frames: a glass peak of 20.9 L* at 13:00 is 14.0 at 17:00 for the same alpha, the lit texels' mean 9.9 against 5.3), so around 17:00 (elevation 0.54) the add is
 * lifted by up to 0.4, tapering to none by 0.34 either side: the glint holds its L* step through the afternoon, and the cap's L* is still the most it ever gives (a test and the stills measure it).
 */
export function afternoonLift(elev: number): number {
  return 1 + 0.4 * clamp(1 - Math.abs(elev - 0.54) / 0.2);
}

/** The alpha a glint image takes: the class's add at its gain, times the sun strength S where the piece stands, times the afternoon's make-up. */
export function glintAlpha(cls: ShineClass, elev: number, sun: readonly number[], s: number): number {
  return PEAK_ADD[cls] * classGain(cls, elev, sun) * clamp(s) * afternoonLift(elev);
}

/** What the shine of a piece looks like at S: the share left under an overcast sky is the floor, and it is `OVERCAST` of the clear value. */
export const SHINE_FLOOR = OVERCAST;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The sun's side of a piece, from the table's shear `sl` (negative in the morning, near 0 at noon, positive in the evening): -1 the left, 0 overhead, 1 the right. */
export type Side = -1 | 0 | 1;
export function sideOf(sl: number): Side {
  return sl < -0.5 ? -1 : sl > 0.5 ? 1 : 0;
}

/** What a piece's glint is made of, in 0..255 over its own texels (the same cap everywhere: the class's `PEAK_ADD` at the full 255). */
const HOT = 255;
const RIM = 170;
const SHEEN = 105;
const EDGE = 255;
const WATERLINE = 215;

const lumaAt = (rgba: ArrayLike<number>, i: number): number => 0.3 * rgba[i * 4]! + 0.59 * rgba[i * 4 + 1]! + 0.11 * rgba[i * 4 + 2]!;
const opaque = (rgba: ArrayLike<number>, i: number): boolean => rgba[i * 4 + 3]! >= 200;

/**
 * A pane's glint: a small hot spot (3 x 3 texels, the corners softer) high on the glass on the sun's side, a one-texel rim along the glass's sun-side edge (the top edge with the sun overhead), and a faint sheen over the
 * rest of the pane. The pane is the dark end of the piece's texels (a window's glass is its darkest part); a lantern's lit glass (`lit`) is its bright end.
 */
export function glassShape(rgba: ArrayLike<number>, w: number, h: number, side: Side, lit = false): Uint8Array {
  const out = new Uint8Array(w * h);
  const idx: number[] = [];
  for (let i = 0; i < w * h; i++) if (opaque(rgba, i)) idx.push(i);
  if (idx.length < 4) return out;
  const ls = idx.map((i) => lumaAt(rgba, i));
  const lo = Math.min(...ls);
  const hi = Math.max(...ls);
  // the glass is the dark end of a window's texels (its frame and wall are lighter), the lit end of a lantern's
  const isPane = new Uint8Array(w * h);
  for (const i of idx) if (lit ? lumaAt(rgba, i) >= hi - 0.4 * (hi - lo) : lumaAt(rgba, i) <= lo + 0.35 * (hi - lo)) isPane[i] = 1;
  // a pane is cut by its bars into cells: each cell is a 4-connected body of glass texels, a thin line of outline is not a cell
  const cells: number[][] = [];
  const seen = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (!isPane[i] || seen[i]) continue;
    const cell: number[] = [];
    const stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const j = stack.pop()!;
      cell.push(j);
      const x = j % w;
      for (const k of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) if (k >= 0 && k < w * h && isPane[k] && !seen[k]) { seen[k] = 1; stack.push(k); }
    }
    cells.push(cell);
  }
  const box = (c: number[]): { x0: number; x1: number; y0: number; y1: number } => {
    let x0 = w, x1 = -1, y0 = h, y1 = -1;
    for (const i of c) { const x = i % w, y = Math.floor(i / w); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { x0, x1, y0, y1 };
  };
  const real = cells.filter((c) => { const b = box(c); return c.length >= 4 && b.x1 - b.x0 >= 1 && b.y1 - b.y0 >= 1; });
  if (!real.length) return out;
  // the cell that takes the hot spot: the one nearest the sun's side and the top of the glass
  const all = box(real.flat());
  const tx = all.x0 + (all.x1 - all.x0) * (side < 0 ? 0 : side > 0 ? 1 : 0.5);
  const score = (c: number[]): number => { const b = box(c); return Math.abs((b.x0 + b.x1) / 2 - tx) + 0.6 * ((b.y0 + b.y1) / 2 - all.y0); };
  const first = real.reduce((p, c) => (score(c) < score(p) ? c : p));
  const fb = box(first);
  const hx = side > 0 ? fb.x1 - 1 : side < 0 ? fb.x0 : Math.round((fb.x0 + fb.x1 - 1) / 2);
  const hy = fb.y0;
  for (const c of real) {
    const b = box(c);
    for (const i of c) {
      const x = i % w, y = Math.floor(i / w);
      let v = SHEEN;
      const edge = side === 0 ? !isPane[i - w] : side < 0 ? x === b.x0 || !isPane[i - 1] : x === b.x1 || !isPane[i + 1];
      if (edge) v = RIM;
      if (c === first && x >= hx && x <= hx + 1 && y >= hy && y <= hy + 1) v = HOT;
      out[i] = v;
    }
  }
  return out;
}

/**
 * A post's and a frame's glint: a lit line along the sun-facing edge of the piece, two texels where the part is 3 or more wide inside its outline and one where it is thinner. In each row the first texels from the sun's side are looked at (the first is the piece's dark outline), the brightest of
 * the next two takes the line (a wide part both); a texel too dark to be metal takes none. `skip` leaves a lantern's lit glass out.
 */
export function metalShape(rgba: ArrayLike<number>, w: number, h: number, side: Side, skip?: (x: number, y: number) => boolean): Uint8Array {
  const out = new Uint8Array(w * h);
  const dir = side > 0 ? -1 : 1;
  for (let y = 0; y < h; y++) {
    const run: number[] = [];
    for (let k = 0; k < w; k++) {
      const x = dir > 0 ? k : w - 1 - k;
      const i = y * w + x;
      if (!opaque(rgba, i) || (skip && skip(x, y))) {
        if (run.length) break;
        continue;
      }
      run.push(i);
    }
    // a part 3 or more texels wide inside its two outline texels takes a two-texel line; a thinner one takes one
    if (run.length >= 5) {
      if (lumaAt(rgba, run[1]!) > 40) out[run[1]!] = EDGE;
      if (lumaAt(rgba, run[2]!) > 40) out[run[2]!] = Math.round(EDGE * 0.8);
      continue;
    }
    const cand = run.slice(1, 3);
    if (!cand.length) continue;
    const best = cand.reduce((a, b) => (lumaAt(rgba, b) > lumaAt(rgba, a) ? b : a));
    if (lumaAt(rgba, best) > 40) out[best] = EDGE;
  }
  return out;
}

/**
 * A wet stone's glint: a lit rim along the top edge, the strongest on the sun's side (the top texels of each column, the brightest of the first two below the outline), and a bright line at the waterline (the bottom texels).
 */
export function wetShape(rgba: ArrayLike<number>, w: number, h: number, side: Side, topScale = 1): Uint8Array {
  const out = new Uint8Array(w * h);
  const sunX = (w - 1) * (side < 0 ? 0.2 : side > 0 ? 0.8 : 0.5);
  for (let x = 0; x < w; x++) {
    const col: number[] = [];
    for (let y = 0; y < h; y++) if (opaque(rgba, y * w + x)) col.push(y * w + x);
    if (col.length < 4) continue;
    const top = col.slice(1, 3);
    const bestTop = top.reduce((a, b) => (lumaAt(rgba, b) > lumaAt(rgba, a) ? b : a));
    const near = clamp(1 - Math.abs(x - sunX) / Math.max(2, w * 0.7));
    if (lumaAt(rgba, bestTop) > 40) out[bestTop] = Math.max(out[bestTop]!, Math.round(EDGE * (0.35 + 0.65 * near) * topScale));
    const low = col.slice(-3, -1);
    const bestLow = low.reduce((a, b) => (lumaAt(rgba, b) > lumaAt(rgba, a) ? b : a));
    if (lumaAt(rgba, bestLow) > 40) out[bestLow] = Math.max(out[bestLow]!, WATERLINE);
  }
  return out;
}

/** The top the brightest channel of a lit texel may reach: no glint is clipped to pure white. */
export const HEADROOM_TOP = 0.96;
/** The most one channel of the glint adds at full strength, over every hour (the warm sun lifts the red channel by its luma, painted-shine.ts), in the shape's own terms. */
const worstAdd = (cls: ShineClass): number => PEAK_ADD[cls] * 1.7;

/** The glint's shape of a piece of a class, 0..255 over its texels (`rect` w x h), for the sun's side; a texel never takes more than its headroom below the top (a lit glass has none). */
export function shapeOf(cls: ShineClass, rgba: ArrayLike<number>, w: number, h: number, side: Side, opt: { lit?: boolean; skip?: (x: number, y: number) => boolean; topScale?: number } = {}): Uint8Array {
  const m = cls === 'glass' ? glassShape(rgba, w, h, side, opt.lit) : cls === 'metal' ? metalShape(rgba, w, h, side, opt.skip) : wetShape(rgba, w, h, side, opt.topScale);
  for (let i = 0; i < m.length; i++) {
    if (!m[i]) continue;
    const base = Math.max(rgba[i * 4]!, rgba[i * 4 + 1]!, rgba[i * 4 + 2]!) / 255;
    m[i] = Math.min(m[i]!, Math.floor((255 * Math.max(0, HEADROOM_TOP - base)) / worstAdd(cls)));
  }
  return m;
}

export interface ShinePiece {
  /** the scene object's index */
  obj: number;
  cls: ShineClass;
  /** the part of the piece's own frame that shines (frame px) */
  rect: Rect;
  /** frame px of the piece that never takes the glint (a lantern's lit glass) */
  hole?: Rect;
  /** a lantern's lit glass: the glint takes its brightest texels, not the darkest */
  lit?: boolean;
}

export interface ShineObject {
  i: number;
  kind: string;
  x0: number;
  y0: number;
  w: number;
  h: number;
  river: boolean;
}

export interface ShineData {
  /** glass panes: [x, y, w, h] in scene px */
  windows: [number, number, number, number][];
  /** lantern heads: [x, y, footY] in scene px, the lit glass's centre and the post's foot row */
  lamps: [number, number, number][];
}

const LAMP_GLASS = { w: 8, h: 10 };

const inside = (o: ShineObject, x: number, y: number): boolean => x >= o.x0 && x < o.x0 + o.w && y >= o.y0 && y < o.y0 + o.h;

/**
 * The land's reflective pieces, by the picture's own objects: a window is a rectangle of the house that holds it (glass); a lantern head is a rectangle of the post that holds it (glass, not lit light: the
 * lit pane itself is left out of the metal) and the post and its bracket are metal; a rock or a snag standing in the water (the `river` flag) and the well are wet stone. Nothing else: a plate's
 * wooden shutter, a latch built into a wall or a dry rock is none.
 */
export function piecesOf(objects: readonly ShineObject[], data: ShineData | undefined): ShinePiece[] {
  const out: ShinePiece[] = [];
  const frame = (o: ShineObject, x: number, y: number, w: number, h: number): Rect => {
    const x0 = Math.max(0, x - o.x0);
    const y0 = Math.max(0, y - o.y0);
    return { x: x0, y: y0, w: Math.min(o.w, x - o.x0 + w) - x0, h: Math.min(o.h, y - o.y0 + h) - y0 };
  };
  for (const o of objects) {
    if (o.kind === 'well' || ((o.kind === 'rock' || o.kind === 'snag') && o.river)) out.push({ obj: o.i, cls: 'wet', rect: { x: 0, y: 0, w: o.w, h: o.h } });
  }
  for (const [x, y, w, h] of data?.windows ?? []) {
    const o = smallest(objects.filter((q) => q.kind === 'house' && inside(q, x + w / 2, y + h / 2)));
    if (o) out.push({ obj: o.i, cls: 'glass', rect: frame(o, x, y, w, h) });
  }
  for (const [x, y] of data?.lamps ?? []) {
    const o = smallest(objects.filter((q) => q.kind === 'rock' && !q.river && inside(q, x, y)));
    if (!o) continue;
    const glass = frame(o, x - LAMP_GLASS.w / 2, y - LAMP_GLASS.h / 2, LAMP_GLASS.w, LAMP_GLASS.h);
    out.push({ obj: o.i, cls: 'glass', rect: glass, lit: true });
    out.push({ obj: o.i, cls: 'metal', rect: { x: 0, y: 0, w: o.w, h: o.h }, hole: glass });
  }
  return out;
}

function smallest(list: ShineObject[]): ShineObject | undefined {
  return list.sort((a, b) => a.w * a.h - b.w * b.h)[0];
}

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

/**
 * The sheen that moves (the owner, 07.12: a still highlight does not read at game size, a moving one does). A soft tilted band with a bright core sweeps across a piece's own reflective texels, from
 * just off one side to just off the other at a steady pace (an eased one left it waiting off a piece this small for about a second). Its phase follows the view's column relative to the piece's, peaking beside the figure; a slow clock moves it on only while the view rests, so it also passes now and then while the figure stands.
 * Between two sweeps there is nothing.
 */
export const SWEEP = {
  /** the pictures one sweep is cut into */
  frames: 16,
  /** world px of walking for one cycle, more than the frame is wide */
  span: 200,
  /** on the river's dashes vertical motion counts half as much as sideways motion */
  yWeight: 0.5,
  /** seconds for one cycle with the view at rest */
  seconds: 15,
  /** the share of a cycle a piece is mid-sweep: a rare extra on top of the standing highlight */
  duty: 0.12,
} as const;

/** What the band's core adds to a channel (0..1) at full gain, on top of the still glint. */
export const BAND_ADD: Readonly<Record<ShineClass, number>> = { glass: 0.26, metal: 0.18, wet: 0.24 };

/** The band's headroom on a source texel: lower than the still glint's top, because the hour's grade lifts a sunlit texel by up to a fifth before the band is added. */
export const BAND_TOP = 0.82;

/**
 * The standing highlight (round 2, 08.12: a light that only passes is not seen in an ordinary moment). While the sun is up every shiny piece carries a patch of its light on the sun's side: the top of a
 * wet stone, the sunward edge of a lamp post, the sunward upper corner of a pane. It blends the piece's own pixels toward the sun's colour, never past `STAND_TOP`, so it can be strong and still not burn.
 */
export const STAND_ALPHA: Readonly<Record<ShineClass, number>> = { glass: 0.55, metal: 0.65, wet: 0.55 };
export const STAND_TOP = 232 / 255;
/** The most a texel of a wet stone may be blended to (0..255, before the grade). */
export const STAND_CAP = 210;
/** The iron's highlight is warmer than the sun's own colour, so it reads as sun on iron and not as a pale outline. */
export const IRON_WARM: readonly [number, number, number] = [1, 0.87, 0.64];

/**
 * The sun edge of a lamp post: per row one texel, the iron texel nearest its dark outline on the sun's side. A post's cut-out carries a patch of the grass or cobbles it was painted on, so a texel
 * counts only when it is grey as iron is (never green or tan) and near the post's axis (the column with the most dark texels under the lantern): the ground and the shade side take nothing.
 */
export function ironEdge(rgba: ArrayLike<number>, w: number, h: number, side: -1 | 1, skip?: (x: number, y: number) => boolean): Uint8Array {
  const out = new Uint8Array(w * h);
  const dark = (x: number, y: number): boolean => x >= 0 && x < w && opaque(rgba, y * w + x) && lumaAt(rgba, y * w + x) <= 45;
  const grey = (i: number): boolean => rgba[i * 4 + 2]! >= 0.62 * rgba[i * 4]! && rgba[i * 4 + 1]! <= 1.1 * rgba[i * 4]!;
  let axis = 0;
  let most = 0;
  for (let x = 0; x < w; x++) {
    let n = 0;
    for (let y = Math.floor(h / 3); y < h; y++) if (dark(x, y)) n++;
    if (n > most) { most = n; axis = x; }
  }
  for (let y = 0; y < h; y++) {
    for (let d = 8; d >= -1; d--) {
      const x = axis + side * d;
      if (x < 0 || x >= w) continue;
      const i = y * w + x;
      if (!opaque(rgba, i) || lumaAt(rgba, i) <= 40 || !grey(i) || skip?.(x, y) || !(dark(x + side, y) || dark(x + 2 * side, y))) continue;
      out[i] = 1;
      break;
    }
  }
  return out;
}

/** Where the sun stands across a piece, 0 its left edge to 1 its right, in tenths, from the table's shear: it walks over the piece with the hour. */
export const sunAcross = (sl: number): number => Math.round(clamp(0.5 + 0.3 * sl, 0.15, 0.85) * 10) / 10;

export function standAlpha(cls: ShineClass, elev: number, sun: readonly number[], s: number): number {
  return STAND_ALPHA[cls] * faceGain(elev, sun) * clamp(s);
}

/** The standing highlight's shape on a piece's reflective texels (`bandTexels`), 0..255, for the sun standing at `at`. */
export function standShape(cls: ShineClass, w: number, h: number, texels: Uint8Array, at: number, rgba?: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(w * h);
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let i = 0; i < texels.length; i++) {
    if (!texels[i]) continue;
    const x = i % w, y = Math.floor(i / w);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  if (x1 < x0) return out;
  // a post's texels are already its sun edge and nothing else (`ironEdge`)
  if (cls === 'metal') return texels.map((v) => (v ? 255 : 0));
  if (cls === 'wet') {
    for (let x = x0; x <= x1; x++) {
      const col: number[] = [];
      for (let y = y0; y <= y1; y++) if (texels[y * w + x]) col.push(y * w + x);
      const d = Math.abs((x - x0) / Math.max(1, x1 - x0) - at);
      const v = d <= 0.22 ? 255 : d < 0.4 ? Math.round((255 * (0.4 - d)) / 0.18) : 0;
      if (v) for (const i of col.slice(0, Math.ceil(col.length * 0.45))) out[i] = v;
    }
    // it follows the stone's own grain: the brighter facets of the patch take it whole, the cracks and the shade a third, so it reads as wet gloss and never as a cap of snow
    if (rgba) {
      const patch: number[] = [];
      for (let i = 0; i < out.length; i++) if (out[i]) patch.push(i);
      const mid = patch.map((i) => lumaAt(rgba, i)).sort((a, b) => a - b)[Math.floor(patch.length / 2)]!;
      // and no texel is blended past `STAND_CAP`: the hour's grade lifts a pale stone again, and it would burn
      for (const i of patch) {
        const base = Math.max(rgba[i * 4]!, rgba[i * 4 + 1]!, rgba[i * 4 + 2]!);
        const room = base >= STAND_CAP ? 0 : (STAND_CAP - base) / (STAND_TOP * 255 - base);
        out[i] = Math.min(Math.round(out[i]! * (lumaAt(rgba, i) < mid ? 0.35 : 1)), Math.floor((255 * room) / STAND_ALPHA.wet));
      }
    }
    return out;
  }
  for (let i = 0; i < texels.length; i++) {
    if (!texels[i]) continue;
    const bx = (i % w - x0) / Math.max(1, x1 - x0);
    const d = (at < 0.5 ? bx : 1 - bx) + (Math.floor(i / w) - y0) / Math.max(1, y1 - y0);
    out[i] = d <= 0.9 ? 255 : d <= 1.15 ? 120 : 0;
  }
  return out;
}

/** The piece's pixels as they stand with the highlight on them: what the sweep's headroom is measured on. */
export function underStand(cls: ShineClass, rgba: ArrayLike<number>, stand: Uint8Array): Uint8ClampedArray {
  const out = Uint8ClampedArray.from(rgba);
  for (let i = 0; i < stand.length; i++) {
    const a = (stand[i]! / 255) * STAND_ALPHA[cls];
    if (a) for (let c = 0; c < 3; c++) out[i * 4 + c] = out[i * 4 + c]! + a * Math.max(0, STAND_TOP * 255 - out[i * 4 + c]!);
  }
  return out;
}

/** Project a world position in pixels onto the sweep axis. */
export const sweepAxisOf = (x: number, y: number): number => x + SWEEP.yWeight * y;

/** The figure's widest walking pose, in world px (29 art px of slim_jog_left, 4 to a world px). */
export const FIGURE_WIDTH = 7.25;

/**
 * Where a piece's sheen peaks, as world px of the view's middle from the piece's column: 1.5 to 4 figure widths, before it or past it. At 0 the figure, who stands in the view's middle,
 * covered the glass at the very moment it shone. `key` is the piece's place in the land's list (`piecesOf`: a lantern's glass and post share one); the step is chosen so no two windows or
 * lanterns of the valley in one frame come to peak together.
 */
export function peakOffset(key: number): number {
  const seed = (key * 0.29 + 0.5) % 1;
  return (key % 2 ? 1 : -1) * (1.5 + 2.5 * seed) * FIGURE_WIDTH;
}

/** The view's last frame: the column its middle stood in and the sheen's clock then. */
export interface SweepView {
  x: number;
  seconds: number;
}

/** One frame of the view, once a frame: whether it walked on, the seconds it rested if not, and whether it jumped (a door, a new land: nothing to keep continuous). `last` is the caller's memory. */
export function viewStep(last: SweepView, x: number, seconds: number): { moved: boolean; jumped: boolean; rested: number } {
  const far = Math.abs(x - last.x);
  const jumped = !(far <= 16);
  const moved = !jumped && far > 0.01;
  const rested = jumped || moved ? 0 : Math.max(0, seconds - last.seconds);
  last.x = x;
  last.seconds = seconds;
  return { moved, jumped, rested };
}

/** A piece's place in its cycle from the view alone: the middle of its sweep where the view's middle stands `peak` past the piece. Only the column counts (a height in the sum would move the middle off it). */
export const phaseOf = (viewX: number, pieceX: number, peak: number): number => (viewX - pieceX - peak) / SWEEP.span + SWEEP.duty / 2;

/** 0 to 1 along the sweep at a phase, or -1 between two sweeps. */
export function sweepAt(phase: number): number {
  const f = phase - Math.floor(phase);
  return f < SWEEP.duty ? f / SWEEP.duty : -1;
}

/**
 * How far the sheen's clock has carried a piece past the view's own phase (cycles, 0 to 1). It grows while the view rests. When the view walks on, a sweep that is up finishes its pass at the walk's
 * own pace, and the piece takes the view's place again on a frame where it is dark both ways: no frame moves the band farther than the walk does.
 */
export function aheadStep(ahead: number, phase: number, step: { moved: boolean; jumped: boolean; rested: number }): number {
  if (step.jumped) return 0;
  if (!step.moved) return (ahead + step.rested / SWEEP.seconds) % 1;
  return sweepAt(phase) < 0 && sweepAt(phase + ahead) < 0 ? 0 : ahead;
}

/** How much of a lantern's glint shows against its own light (`pool`, the night's share of its lamps, 0 by day to 1): all of it while they are half lit or less, none once they are full. */
export const lampGlintGain = (pool: number): number => clamp(2 * (1 - pool));

/** The most a lantern's streak whitens its glass, at full sun. */
export const STREAK_ALPHA = 0.95;

/**
 * A lantern's glint, one picture of its pass: a narrow tilted streak inside the lit glass, laid over it toward white. The glass rests near white already, so an added light has no room to show on it
 * (the sheen's headroom left it next to nothing); whitening it reads by its colour instead.
 */
export function streakShape(rgba: ArrayLike<number>, w: number, h: number, pos: number): Uint8Array {
  const out = new Uint8Array(w * h);
  const glass = glassShape(rgba, w, h, 0, true);
  let lo = Infinity;
  let hi = -Infinity;
  const along = (i: number): number => (i % w) + 0.5 * Math.floor(i / w);
  for (let i = 0; i < glass.length; i++) if (glass[i]) { lo = Math.min(lo, along(i)); hi = Math.max(hi, along(i)); }
  if (!(hi >= lo)) return out;
  const wide = Math.max(2, (hi - lo + 1) * 0.3);
  const at = lo - wide + pos * (hi - lo + 2 * wide);
  for (let i = 0; i < glass.length; i++) {
    if (!glass[i]) continue;
    const d = Math.abs(along(i) - at);
    if (d < wide) out[i] = d <= wide * 0.5 ? 255 : Math.round((255 * (wide - d)) / (wide * 0.5));
  }
  return out;
}

/** The band's alpha for a class at an hour and a sun strength, the same terms as the still glint's. */
export function bandAlpha(cls: ShineClass, elev: number, sun: readonly number[], s: number): number {
  return BAND_ADD[cls] * classGain(cls, elev, sun) * clamp(s) * afternoonLift(elev);
}

/** A stone in the river is painted with its own ring of water and foam: those texels are the water's and take none of the stone's light. */
const watery = (rgba: ArrayLike<number>, i: number): boolean => rgba[i * 4 + 2]! - rgba[i * 4]! > 24;

/** The least share of a texel's brightest channel that its darkest one is short of it, for a well's wood and the grass at its foot (0.55 to 0.8 on both of the valley's wells; their stone reads 0.1 to 0.35). */
export const WOOD_SHARE = 0.45;

/**
 * A well is wet at its stone only: its roof, posts and bucket and the grass at its foot are taken out (no alpha), and so is every patch that does not reach the lowest third of the picture (a grey board of
 * a roof, a dark speck between two shingles). The rim's light, the waterline and the gloss then find the stone ring. A new copy.
 * Without this the gloss lay on the wooden roof and paled it (public #1660).
 */
export function stoneOf(rgba: ArrayLike<number>, w: number, h: number): Uint8ClampedArray {
  const out = Uint8ClampedArray.from(rgba);
  const n = w * h;
  const stone = (i: number): boolean => {
    const [r, g, b] = [out[i * 4]!, out[i * 4 + 1]!, out[i * 4 + 2]!];
    const hi = Math.max(r, g, b);
    return opaque(rgba, i) && hi - Math.min(r, g, b) <= hi * WOOD_SHARE;
  };
  const keep = new Uint8Array(n);
  const stack: number[] = [];
  const take = (i: number): void => { if (!keep[i] && stone(i)) { keep[i] = 1; stack.push(i); } };
  for (let i = Math.floor((h * 2) / 3) * w; i < n; i++) take(i);
  while (stack.length) {
    const i = stack.pop()!;
    if (i % w > 0) take(i - 1);
    if (i % w < w - 1) take(i + 1);
    if (i >= w) take(i - w);
    if (i + w < n) take(i + w);
  }
  for (let i = 0; i < n; i++) if (!keep[i]) out[i * 4 + 3] = 0;
  return out;
}

/** The texels the band may cross, 1 each: a window's panes and a lantern's glass, a post's sun edge, the upper two thirds of a wet stone (its water ring left out). */
export function bandTexels(cls: ShineClass, rgba: ArrayLike<number>, w: number, h: number, opt: { lit?: boolean; skip?: (x: number, y: number) => boolean; side?: -1 | 1 } = {}): Uint8Array {
  if (cls === 'glass') return glassShape(rgba, w, h, 0, opt.lit).map((v) => (v ? 1 : 0));
  if (cls === 'metal') return ironEdge(rgba, w, h, opt.side ?? 1, opt.skip);
  const out = new Uint8Array(w * h);
  for (let x = 0; x < w; x++) {
    const col: number[] = [];
    for (let y = 0; y < h; y++) if (opaque(rgba, y * w + x) && !(cls === 'wet' && watery(rgba, y * w + x))) col.push(y * w + x);
    const reach = cls === 'wet' ? Math.ceil(col.length * 0.66) : col.length;
    for (const i of col.slice(0, reach)) if (lumaAt(rgba, i) > 40 && !opt.skip?.(x, Math.floor(i / w))) out[i] = 1;
  }
  return out;
}

/**
 * One picture of the sweep, 0..255, at `pos` (0 the band just off one side, 1 just off the other). `still` is the still glint's shape: the two together never take a texel past the headroom top.
 * A pane and a small stone are small, so their band is wide and lights most of them at once.
 */
export function bandShape(cls: ShineClass, rgba: ArrayLike<number>, w: number, h: number, texels: Uint8Array, still: Uint8Array, pos: number): Uint8Array {
  const out = new Uint8Array(w * h);
  let lo = Infinity;
  let hi = -Infinity;
  const along = (i: number): number => (i % w) + 0.5 * Math.floor(i / w);
  for (let i = 0; i < texels.length; i++) if (texels[i]) { lo = Math.min(lo, along(i)); hi = Math.max(hi, along(i)); }
  if (!(hi >= lo)) return out;
  const span = hi - lo + 1;
  const wide = Math.max(3, span * (cls === 'glass' || (cls === 'wet' && span < 40) ? 0.65 : cls === 'wet' ? 0.28 : 0.2));
  const core = wide * 0.5;
  const at = lo - wide + pos * (hi - lo + 2 * wide);
  for (let i = 0; i < texels.length; i++) {
    if (!texels[i]) continue;
    const d = Math.abs(along(i) - at);
    if (d >= wide) continue;
    const v = d <= core ? 255 : Math.round((255 * (wide - d)) / (wide - core));
    const base = Math.max(rgba[i * 4]!, rgba[i * 4 + 1]!, rgba[i * 4 + 2]!) / 255;
    const room = BAND_TOP - base - (still[i]! / 255) * worstAdd(cls);
    out[i] = Math.min(v, Math.floor((255 * Math.max(0, room)) / (BAND_ADD[cls] * 1.7)));
  }
  return out;
}

/**
 * The leaves' flicker (the owner, 07.12: the glint "flickers with wind on water and leaves; rare and small, never a sparkle effect on everything"; later than L14, which kept leaves out). A few bright
 * leaves on each crown wink while the gust passes over it, each on its own clock, and not at all in still air.
 */
export const LEAF_KINDS: ReadonlySet<string> = new Set(['oak', 'bush']);
export const FLECK = {
  /** the most spots a crown has */
  spots: 7,
  /** winks a second a spot may give while the gust is over it, and the share of one it is lit */
  rate: 0.9,
  duty: 0.35,
  /** the gust's swing (leanSignal over the wind's strength) from which leaves turn to the light */
  gust: 0.25,
  /** how far a wink takes its leaves toward the sun's colour at its peak */
  alpha: 0.8,
} as const;

/** How lit a spot is now, 0 to 1. */
export function fleckAt(swing: number, seconds: number, seed: number): number {
  if (!(swing > FLECK.gust)) return 0;
  const u = seconds * FLECK.rate + seed;
  const f = u - Math.floor(u);
  return f < FLECK.duty ? Math.sin((Math.PI * f) / FLECK.duty) * smooth(FLECK.gust, FLECK.gust + 0.2, swing) : 0;
}

/**
 * Where a crown's leaves may wink: bright texels of its upper three quarters, well inside it (a leaning frame shifts it a few px and the spot stays on leaves), apart from one another.
 */
export function leafSpots(rgba: ArrayLike<number>, w: number, h: number, seed: number): { x: number; y: number }[] {
  const IN = 5;
  const found: { x: number; y: number; luma: number }[] = [];
  for (let y = IN; y < Math.min(h - IN, h * 0.75); y += 2) {
    for (let x = IN; x < w - IN; x += 2) {
      const i = y * w + x;
      if (opaque(rgba, i) && opaque(rgba, i - IN) && opaque(rgba, i + IN) && opaque(rgba, i - IN * w) && opaque(rgba, i + IN * w)) found.push({ x, y, luma: lumaAt(rgba, i) });
    }
  }
  if (!found.length) return [];
  const floor = found.map((f) => f.luma).sort((a, b) => a - b)[Math.floor(found.length * 0.75)]!;
  const mix = (f: { x: number; y: number }): number => {
    const v = Math.sin(f.x * 12.9898 + f.y * 78.233 + seed) * 43758.5453;
    return v - Math.floor(v);
  };
  const bright = found.filter((f) => f.luma >= floor).sort((a, b) => mix(a) - mix(b));
  const want = Math.min(FLECK.spots, 1 + Math.floor((w * h) / 2500));
  const out: { x: number; y: number }[] = [];
  for (const f of bright) {
    if (out.length >= want) break;
    if (out.some((o) => Math.hypot(o.x - f.x, o.y - f.y) < 14)) continue;
    out.push({ x: f.x, y: f.y });
  }
  return out;
}

export interface ShinePiece {
  /** its place in the land's list (a river stone: its object), for where its sheen peaks */
  key: number;
  /** the scene object's index */
  obj: number;
  cls: ShineClass;
  /** the part of the piece's own frame that shines (frame px) */
  rect: Rect;
  /** frame px of the piece that never takes the glint (a lantern's lit glass) */
  hole?: Rect;
  /** a lantern's lit glass: the glint takes its brightest texels, not the darkest */
  lit?: boolean;
  /** a well: only its stone is wet (`stoneOf`) */
  stone?: boolean;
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
 * lit pane itself is left out of the metal) and the post and its bracket are metal; a rock standing in the water (the `river` flag) and the well's stone are wet stone. A log in the water (a snag) is wood and takes none. Nothing else: a plate's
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
    if (o.kind === 'well' || (o.kind === 'rock' && o.river)) out.push({ obj: o.i, key: o.i, cls: 'wet', rect: { x: 0, y: 0, w: o.w, h: o.h }, ...(o.kind === 'well' && { stone: true }) });
  }
  for (const [key, [x, y, w, h]] of (data?.windows ?? []).entries()) {
    const o = smallest(objects.filter((q) => q.kind === 'house' && inside(q, x + w / 2, y + h / 2)));
    if (o) out.push({ obj: o.i, key, cls: 'glass', rect: frame(o, x, y, w, h) });
  }
  for (const [n, [x, y]] of (data?.lamps ?? []).entries()) {
    const key = data!.windows.length + n;
    const o = smallest(objects.filter((q) => q.kind === 'rock' && !q.river && inside(q, x, y)));
    if (!o) continue;
    const glass = frame(o, x - LAMP_GLASS.w / 2, y - LAMP_GLASS.h / 2, LAMP_GLASS.w, LAMP_GLASS.h);
    out.push({ obj: o.i, key, cls: 'glass', rect: glass, lit: true });
    out.push({ obj: o.i, key, cls: 'metal', rect: { x: 0, y: 0, w: o.w, h: o.h }, hole: glass });
  }
  return out;
}

function smallest(list: ShineObject[]): ShineObject | undefined {
  return list.sort((a, b) => a.w * a.h - b.w * b.h)[0];
}

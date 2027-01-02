/**
 * The cast shadow the owner picked on 18.10 (STYLE section 4), as numbers rather than as
 * drawing calls: where the sun stands at a minute of the day, and how a sprite's own alpha
 * lies on the ground. Pure, so a test can pin the direction at any hour and the shape a
 * mask casts, with no scene, texture or clock of its own.
 *
 * A pixel z rows above the lowest solid row lands at (x + z*sx, feet + z*sy), in art pixels.
 * The caller draws the spans into a mask at one alpha, so where two casters overlap the
 * ground is no darker than under one.
 *
 * The sun stands south (the GK2 method B, DECISIONS 2026-10-21): the fronts of the standing
 * things take the light and the shadow falls away from the viewer, up-screen, behind the
 * caster. So `sy` is negative, and a thing that stands north covers the shadow its neighbour
 * casts. Morning leans left, evening right, noon straight back.
 *
 * The sun's numbers are data (`params.light.sun`): keyed hours with the shear right and down
 * in whole percent, the cast alpha and the length cap. A season is a change of data, not of
 * code. `SUN_TODAY` is the valley's table when a bundle carries none, and the one the tests
 * pin.
 */

import { FIGURE_ART_H } from './contact';

/** A minute of the day, 0 to 1439. */
export type Minute = number;

/** One hour of the sun's shear: minutes of the day, and the shear in whole percent of the caster's height. */
export interface SunKey {
  at: Minute;
  /** positive leans right, negative left */
  right: number;
  /** positive toward the viewer; negative under the sun in the south (GK2 B), the shadow falling up-screen */
  down: number;
}

/** The sun's table: the cast alpha, the longest shadow, and the hours between them. */
export interface SunTable {
  /** the cast shadow's alpha, 0 to 1 */
  alpha: number;
  /** the longest the shadow may be, in heights of the caster */
  cap: number;
  keys: readonly SunKey[];
}

/** Where the sun stands: off at night, and its shear per art pixel of height by day. */
export interface Sun {
  up: boolean;
  /** art px to the right per art px of height; negative in the morning */
  sx: number;
  /** art px toward the viewer per art px of height; negative under the sun in the south, so the shadow falls away */
  sy: number;
  /** the shadow's length as a share of the caster's height, never past the table's cap */
  length: number;
  /** the cast shadow's alpha for this bundle */
  alpha: number;
  /**
   * Art px of ground the caster's footprint is deep, across the whole shadow (round 5, R2): every row of the shadow is laid on `thick` ground rows (from `thick >> 1` above its line to the rest below it), the
   * footprint swept along the shadow. Without it a light level with the caster collapses every row of the body onto one ground row, and the shadow is a ruled line 1 art px thick; with it the shadow keeps
   * the footprint's depth at every angle. Absent or 0 is none (the day's sun has none: its shadow is the land's own and unchanged).
   */
  thick?: number;
  /** by night, the light the pool adds at the caster's feet (light-layer.ts nightSun): its shadow takes that light away, so a painted land's plane is tinted from it (cast-layer.ts planeTint) */
  add?: readonly [number, number, number];
  /**
   * a night pool's light (light-layer.ts nightSun): the ground at the feet is the pool's own contact (pool-casters.ts contactShade, soft and fading), so the cast lays no contact band of
   * its own and its rows fall one band softer. Without it a light level with a post laid the post's lowest rows as a black slab with ruled edges round the base (manager, #1277).
   */
  soft?: boolean;
  /** the feet are hidden (deep grass): no contact band is laid, and every other row keeps its own band */
  bare?: boolean;
  /** This object already has a joint baked into the painted ground. */
  seated?: boolean;
  /** the shadow a figure throws from the torch in its own hand (her-shadow.ts herSuns): its footprint is an oval that ends at the soles, so no square corner of it lies before the feet (pool-casters.ts herShade) */
  heel?: boolean;
}

/**
 * STYLE section 4 as decided: 0.8 to 1.1 of the height at 08:00 and 16:30, at most 12 art px
 * past the feet at noon, the sun in the south (GK2 B): the morning shadow up-left, the
 * evening up-right.
 */
export const SUN_TODAY: SunTable = {
  alpha: 0.3,
  cap: 1.1,
  keys: [
    { at: 6 * 60, right: -103, down: -39 },
    { at: 8 * 60, right: -86, down: -37 },
    { at: 10 * 60, right: -22, down: -16 },
    { at: 12 * 60, right: 0, down: -11 },
    { at: 14 * 60, right: 22, down: -16 },
    { at: 16 * 60, right: 86, down: -37 },
    { at: 16 * 60 + 30, right: 102, down: -41 },
    { at: 18 * 60, right: 103, down: -39 },
  ],
};

/** The decided contact line and ink (STYLE section 4); the cast alpha and cap come from the table. */
export const SHADOW = { contact: 0.45, ink: 0x1b1a2e } as const;

/**
 * How a caster meets the ground (the owner, 07.12, light rules L15 and L16): it stands on its feet (a figure, a tree, a
 * post), lies along the ground (a fallen log, a branch), or is sunk into it (a half-buried stone, a root). A standing
 * thing's rows are heights over its feet; a lying thing's rows are the ground it covers, each a little height over its
 * own column's bottom; a sunk thing is almost all below the ground and casts nothing past itself (the owner 07.12 20:0x:
 * "almost no cast shadow at the contact"): on a painted land the ground's lip and the seam under it are its contact
 * (painted-rests.ts), in the classic door its contact line.
 */
export type Rest = 'standing' | 'lying' | 'embedded' | 'round' | 'rooted';

/**
 * A tree on its spread roots ('rooted', the owner 24.12: the oaks float): its foot runs from the trunk's narrowest row down over the widest row of the lowest
 * `search` rows. What spreads there lies on the ground, so each column of it casts from its own lowest pixel; laid from the lowest root's row they were one flat dark bar under the tree, with light ground between it and the side
 * roots. The trunk and the crown cast as a standing thing's.
 */
export const ROOTS = { search: 25 } as const;

/**
 * A round thing that sits on its ground (a boulder, a loose stone): its foot is a curve, not one row. Each column casts from its own lowest solid pixel, up to `base` of the thing's height
 * over the lowest one (a side that bulges out higher than that hangs over the ground), so the shade follows the foot with no straight side. `seam`: the dark the thing presses into the
 * ground along that foot, on the viewer's side too, as a share of its height (a stone of 33 art px: 3 rows, the first at the contact's strength and the rest a band softer).
 */
export const ROUND = { base: 0.4, seam: 0.09 } as const;

/**
 * A shadow's strength and blur follow the height of what casts it (L15, the owner 07.12 19:5x): darkest and sharpest at
 * the contact, lighter and softer as the shadow runs away from it. Each shadow pixel keeps the height (`z`, the layer's
 * pixels over the ground) of the point that throws it, and the pass draws it in the band that height falls in:
 * `s` the share of the shadow's full depth, `blur` the share of the layer's edge blur (the clear sky's 1.8 px). The
 * depth at the contact is `deep` times the hour's shadow depth, so the near band is darker than the flat cast of
 * 20.10 and the far end lighter. The bands' heights are shares of the figure's height (FIGURE_ART_H): a hand's breadth
 * at the contact, then to the knee, to the chest, and above (a fallen log's top lies in the second band, so its shadow
 * is strong and sharp, the owner's ask). `lie`: a lying thing's height over its column's bottom, as a share of the rows
 * it shows, and `lieMax` the most it reaches (art px): a mound or a heap is tall in its rows, yet its dark stays at its edge,
 * a few art px past it, never a soft spread over the ground beyond (the manager's verdict on the rubble heap, 08.12).
 */
export const FALLOFF = {
  bands: [
    { to: Math.round(FIGURE_ART_H * 0.06), s: 1, blur: 0 },
    { to: Math.round(FIGURE_ART_H * 0.25), s: 0.84, blur: 0.4 },
    { to: Math.round(FIGURE_ART_H * 0.6), s: 0.7, blur: 0.8 },
    { to: Number.POSITIVE_INFINITY, s: 0.58, blur: 1.25 },
  ],
  deep: 1.25,
  lie: 0.5,
  lieMax: 6,
} as const;

/** The band a height falls in (FALLOFF.bands), 0 at the contact. */
export function bandOf(z: number): number {
  // the bands are few (each is a blur of the layer's canvas when it is painted), so a plain walk
  const bands = FALLOFF.bands;
  for (let i = 0; i < bands.length; i++) if (z <= bands[i]!.to) return i;
  return bands.length - 1;
}

/**
 * How far down a run of band `b` (bandOf) is laid on a painted land, where a standing thing's shadow starts `drop` rows under its feet (cast-layer.ts lay): the contact (band 0) stays on
 * the feet, so its sharp edge is never a dark bar on the ground under the thing (22.12). `flat`, the cast of 20.10: every run goes down.
 */
export function dropOf(b: number, drop: number, flat = false): number {
  return flat || b > 0 ? drop : 0;
}

/** The radii of `n` box blurs in a row that together come close to a gaussian of `sigma` (the usual box-for-gauss split); a radius 0 pass is no pass. */
export function boxRadii(sigma: number, n = 3): number[] {
  if (sigma <= 0) return [];
  const ideal = Math.sqrt((12 * sigma * sigma) / n + 1);
  let wl = Math.floor(ideal);
  if (wl % 2 === 0) wl--;
  const wu = wl + 2;
  const m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4));
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const r = ((i < m ? wl : wu) - 1) / 2;
    if (r > 0) out.push(r);
  }
  return out;
}

/** One caster's runs as the band painter takes them: the shadow and where its row 0, column 0 lie on the canvas. */
export interface BandDraw {
  x: number;
  y: number;
  shadow: Shadow;
  /** how many rows under the feet everything but the contact is laid (dropOf); left out, none */
  drop?: number;
}

/**
 * Lays shadows in bands of the height that throws them (L15, FALLOFF) into a strength per pixel (0..1), in plain arrays: each band's runs are filled, blurred by box
 * passes (a gaussian of the band's share of `blur`, in pixels), and laid at the band's strength. The farthest band goes first and each nearer one takes the place of
 * what lies under it by its cover (a lerp to its strength), so where two bands meet the ground holds the nearer, stronger one. `flat`: every run in one band at the
 * full depth and the whole `blur` (the cast of 20.10, a measure's before). For a small picture (a moving caster's own shadow): on a layer's whole canvas the
 * graphics card's blur is cheaper (cast-layer.ts paintBands). The buffers are kept between paints.
 */
export class BandPainter {
  private cov = new Float32Array(0);
  private tmp = new Float32Array(0);
  private acc = new Float32Array(0);
  /** the strength per pixel of the last paint, `w * h` of it read */
  out = new Float32Array(0);

  paint(draws: readonly BandDraw[], w: number, h: number, blur: number, flat = false): Float32Array {
    const n = w * h;
    if (this.out.length < n) {
      this.out = new Float32Array(n);
      this.cov = new Float32Array(n);
      this.tmp = new Float32Array(n);
    }
    if (this.acc.length < w) this.acc = new Float32Array(w);
    const out = this.out;
    out.fill(0, 0, n);
    const bands = FALLOFF.bands;
    const nb = flat ? 1 : bands.length;
    const runs: number[][] = [];
    const box: { x0: number; y0: number; x1: number; y1: number }[] = [];
    for (let b = 0; b < nb; b++) {
      runs.push([]);
      box.push({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    }
    for (const d of draws) {
      const spans = d.shadow.spans;
      const zs = d.shadow.z;
      const as = d.shadow.a;
      for (let i = 0; i < spans.length; i++) {
        const sp = spans[i]!;
        const b = flat ? 0 : bandOf(zs?.[i] ?? 0);
        const y = d.y + sp.y + dropOf(b, d.drop ?? 0, flat);
        if (y < 0 || y >= h) continue;
        const xa = Math.max(0, d.x + sp.x);
        const xb = Math.min(w, d.x + sp.x + sp.w);
        if (xb <= xa) continue;
        runs[b]!.push(y * w + xa, xb - xa, as?.[i] ?? 1);
        const bx = box[b]!;
        if (xa < bx.x0) bx.x0 = xa;
        if (xb > bx.x1) bx.x1 = xb;
        if (y < bx.y0) bx.y0 = y;
        if (y + 1 > bx.y1) bx.y1 = y + 1;
      }
    }
    for (let b = nb - 1; b >= 0; b--) {
      const list = runs[b]!;
      if (list.length === 0) continue;
      const radii = boxRadii(flat ? blur : bands[b]!.blur * blur);
      const m = radii.reduce((a, r) => a + r, 0);
      const bx = box[b]!;
      const x0 = Math.max(0, bx.x0 - m);
      const y0 = Math.max(0, bx.y0 - m);
      const x1 = Math.min(w, bx.x1 + m);
      const y1 = Math.min(h, bx.y1 + m);
      let src = this.cov;
      let dst = this.tmp;
      for (let y = y0; y < y1; y++) src.fill(0, y * w + x0, y * w + x1);
      // where runs of two casters meet the stronger holds: a run laid at a share (her fading shadow) never lightens a solid one under it
      for (let i = 0; i < list.length; i += 3) {
        const v = list[i + 2]!;
        for (let k = list[i]!, e = k + list[i + 1]!; k < e; k++) if (v > src[k]!) src[k] = v;
      }
      for (const r of radii) {
        boxRows(src, dst, w, x0, y0, x1, y1, r);
        [src, dst] = [dst, src];
      }
      for (const r of radii) {
        boxCols(src, dst, w, x0, y0, x1, y1, r, this.acc);
        [src, dst] = [dst, src];
      }
      const s = flat ? 1 : bands[b]!.s;
      for (let y = y0; y < y1; y++) {
        const row = y * w;
        for (let i = row + x0, e = row + x1; i < e; i++) {
          const c = src[i]!;
          if (c > 0.002) out[i] = out[i]! + (s - out[i]!) * c;
        }
      }
    }
    return out;
  }
}

/** One box blur of radius `r` along the rows of the rectangle (what lies outside it counts as clear). */
function boxRows(src: Float32Array, dst: Float32Array, w: number, x0: number, y0: number, x1: number, y1: number, r: number): void {
  const k = 1 / (2 * r + 1);
  for (let y = y0; y < y1; y++) {
    const row = y * w;
    let acc = 0;
    for (let x = x0; x <= Math.min(x1 - 1, x0 + r); x++) acc += src[row + x]!;
    for (let x = x0; x < x1; x++) {
      dst[row + x] = acc * k;
      const add = x + r + 1;
      const sub = x - r;
      if (add < x1) acc += src[row + add]!;
      if (sub >= x0) acc -= src[row + sub]!;
    }
  }
}

/** One box blur of radius `r` along the columns of the rectangle, walked a row at a time (a sum per column in `acc`) so it reads the memory in order. */
function boxCols(src: Float32Array, dst: Float32Array, w: number, x0: number, y0: number, x1: number, y1: number, r: number, acc: Float32Array): void {
  const k = 1 / (2 * r + 1);
  acc.fill(0, x0, x1);
  for (let y = y0; y <= Math.min(y1 - 1, y0 + r); y++) for (let x = x0, i = y * w + x0; x < x1; x++, i++) acc[x] = acc[x]! + src[i]!;
  for (let y = y0; y < y1; y++) {
    const row = y * w;
    const add = y + r + 1 < y1 ? (y + r + 1) * w : -1;
    const sub = y - r >= y0 ? (y - r) * w : -1;
    for (let x = x0; x < x1; x++) {
      dst[row + x] = acc[x]! * k;
      if (add >= 0) acc[x] = acc[x]! + src[add + x]!;
      if (sub >= 0) acc[x] = acc[x]! - src[sub + x]!;
    }
  }
}

/** Props from the kit that lie along the ground or are sunk into it, by sprite name; the rest stand. */
export const KIT_RESTS: Readonly<Record<string, Rest>> = {
  log_fallen: 'lying',
  log_mossy: 'lying',
  fallen_branches: 'lying',
  rock_mossy: 'embedded',
  rock_stones: 'embedded',
};

/** How the sprite behind a texture key meets the ground (KIT_RESTS), its variant letter stripped; standing unless listed. */
export function kitRest(key: string): Rest {
  const name = key.split('/').pop() ?? key;
  return KIT_RESTS[variantBase(name)] ?? 'standing';
}

/** A run of solid pixels in one row, inclusive at both ends. */
export type Span = readonly [number, number];

/** One row of a mask: its solid runs, left to right. */
export type Row = readonly Span[];

/** A sprite's own alpha as rows of runs, at the grid it was drawn on. */
export interface Mask {
  w: number;
  h: number;
  /** one entry per row, empty where the sprite is clear */
  rows: readonly Row[];
  /** the lowest row with a solid pixel, or -1 for an empty mask */
  feet: number;
  /** the topmost row with a solid pixel, or -1 for an empty mask */
  top: number;
}

/** One run of the shadow, at the grid the mask was drawn on. */
export interface ShadowSpan {
  x: number;
  y: number;
  w: number;
}

/** The shadow a mask casts at one sun: its runs, their bounds, and the contact run under the feet. */
export interface Shadow {
  spans: readonly ShadowSpan[];
  /** the leftmost shadow pixel, so the caller can lay the texture */
  minX: number;
  /** the rightmost shadow pixel */
  maxX: number;
  /** rows from the feet to the far edge, at least 1 when anything casts */
  height: number;
  /** the runs at the feet, for the contact line */
  contact: Row;
  /** per run, the height (layer px over the ground) of what throws it: the run's band of strength and blur (FALLOFF); absent, every run is drawn at the full depth */
  z?: readonly number[];
  /** per run, the share of its band's strength it is laid at (0 to 1, in steps: her night shadow's fade, her-shadow.ts composeShadows); absent, every run is whole */
  a?: readonly number[];
  /**
   * The feet row, in rows from the frame's bottom edge (negative: up). A sprite stands on its bottom edge, so its
   * lowest solid row is the row above that edge, -1 when nothing is clear below the feet. The shadow's row 0 is
   * laid on this row and the contact line on the row under it, so neither starts below what stands there.
   */
  base: number;
}

/** Resize cached cast runs on the existing plane, measured from the frame's left edge and the drawn foot row. */
export function growthShadow(shadow: Shadow, size: number): Shadow {
  if (size === 1) return shadow;
  const pixel = (n: number): number => Math.round(n * size);
  const spans = shadow.spans.map(({ x, y, w }) => ({ x: pixel(x), y: pixel(y), w: Math.max(1, pixel(x + w) - pixel(x)) }));
  return {
    ...shadow, spans, minX: pixel(shadow.minX), maxX: pixel(shadow.maxX),
    height: Math.max(1, pixel(shadow.height)), base: Math.min(-1, pixel(shadow.base)),
    contact: shadow.contact.map(([a, b]) => [pixel(a), Math.max(pixel(a), pixel(b + 1) - 1)]),
    z: shadow.z?.map(pixel),
  };
}

const DOWN: Sun = { up: false, sx: 0, sy: 0, length: 0, alpha: 0 };

/** Rounds half away from zero, so a shear left and a shear right mirror each other. */
export function roundHalf(v: number): number {
  return v < 0 ? -Math.round(-v) : Math.round(v);
}

/** Reads `params.light.sun` into minutes and fractions, sorted; the valley's table when it is absent. */
export function sunTableOf(
  light: { alpha: number; cap: number; keys: { at: string; right: number; down: number }[] } | undefined,
): SunTable {
  if (!light) return SUN_TODAY;
  const keys = light.keys
    .map((k) => {
      const [h, m] = k.at.split(':').map(Number) as [number, number];
      return { at: h * 60 + m, right: k.right, down: k.down };
    })
    .sort((a, b) => a.at - b.at);
  return { alpha: light.alpha / 100, cap: light.cap / 100, keys };
}

/**
 * The sun at a minute of the day: the shear steps evenly between the two keys around it,
 * and the shadow never grows past the table's cap. Outside the first and the last key the
 * sun is down, so nothing casts from it; the night's own shadows come from a light's pool.
 */
export function sunAt(table: SunTable, minute: Minute): Sun {
  if (table.keys.length < 2) return DOWN;
  const first = table.keys[0]!;
  const last = table.keys[table.keys.length - 1]!;
  if (minute < first.at || minute >= last.at) return DOWN;
  let a = first;
  let b = last;
  for (let i = 0; i < table.keys.length - 1; i++) {
    const lo = table.keys[i]!;
    const hi = table.keys[i + 1]!;
    if (minute >= lo.at && minute <= hi.at) {
      a = lo;
      b = hi;
      break;
    }
  }
  const t = b.at === a.at ? 0 : (minute - a.at) / (b.at - a.at);
  let sx = (a.right + (b.right - a.right) * t) / 100;
  let sy = (a.down + (b.down - a.down) * t) / 100;
  let length = Math.hypot(sx, sy);
  if (length > table.cap && length > 0) {
    const k = table.cap / length;
    sx *= k;
    sy *= k;
    length = table.cap;
  }
  return { up: true, sx, sy, length, alpha: table.alpha };
}

/** A mask from one bit per pixel: 1 where the sprite is solid, 0 where it is clear. */
export function maskOfAlpha(alpha: Uint8Array, w: number, h: number): Mask {
  const rows: Row[] = [];
  let feet = -1;
  let top = -1;
  for (let y = 0; y < h; y++) {
    const row: Span[] = [];
    let x = 0;
    while (x < w) {
      while (x < w && (alpha[y * w + x] ?? 0) === 0) x++;
      if (x >= w) break;
      const start = x;
      while (x < w && (alpha[y * w + x] ?? 0) !== 0) x++;
      row.push([start, x - 1]);
    }
    rows.push(row);
    if (row.length > 0) {
      if (top < 0) top = y;
      feet = y;
    }
  }
  return { w, h, rows, feet, top };
}

/**
 * The shadow a mask casts at one sun: every solid run of every row above the feet, moved by
 * the run's height. Rows below the feet are clear by definition and cast nothing.
 */
export function shadowOf(mask: Mask, sun: Sun, rest: Rest = 'standing'): Shadow {
  if (!sun.up || mask.feet < 0) return { spans: [], minX: 0, maxX: -1, height: 0, contact: [], base: mask.feet - mask.h, z: [] };
  if (rest === 'embedded') return { spans: [], minX: 0, maxX: -1, height: 0, contact: sun.seated ? [] : mask.rows[mask.feet] ?? [], base: mask.feet - mask.h, z: [] };
  if (rest === 'lying') return lyingShadowOf(mask, sun, FALLOFF.lie);
  if (rest === 'round') return roundShadowOf(mask, sun);
  const spans: ShadowSpan[] = [];
  const zs: number[] = [];
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let height = 0;
  const thick = Math.max(0, Math.round(sun.thick ?? 0));
  const k0 = -(thick >> 1);
  const k1 = k0 + Math.max(1, thick) - 1;
  const soft = sun.soft === true;
  const roots = rest === 'rooted' ? rootRows(mask) : undefined;
  for (let y = 0; y <= mask.feet; y++) {
    if (roots && y >= roots.top) break;
    const row = mask.rows[y];
    if (!row || row.length === 0) continue;
    const z = mask.feet - y;
    // a soft sun leaves the contact band to the pool's contact, and its rows lie a band softer
    if ((soft || sun.bare || sun.seated) && z <= FALLOFF.bands[0].to) continue;
    const zb = soft ? z + FALLOFF.bands[1].to : z;
    const dy = roundHalf(z * sun.sy);
    const dx = roundHalf(z * sun.sx);
    for (const [a, b] of row) {
      for (let k = k0; k <= k1; k++) {
        spans.push({ x: a + dx, y: dy + k, w: b - a + 1 });
        zs.push(zb);
        height = Math.max(height, dy + k + 1);
      }
      minX = Math.min(minX, a + dx);
      maxX = Math.max(maxX, b + dx);
    }
  }
  if (roots) {
    for (let y = roots.top; y <= mask.feet; y++) {
      for (const [a, b] of mask.rows[y] ?? []) {
        for (let x = a; x <= b; ) {
          const start = x;
          const f = roots.foot[start]!;
          while (x <= b && roots.foot[x] === f) x++;
          const z = f - y;
          // as over the roots: a soft or a bare sun leaves the contact band out, and nothing more
          if ((soft || sun.bare || sun.seated) && z <= FALLOFF.bands[0].to) continue;
          const sx = start + roundHalf(z * sun.sx);
          for (let k = k0; k <= k1; k++) {
            const dy = f - mask.feet + roundHalf(z * sun.sy) + k;
            spans.push({ x: sx, y: dy, w: x - start });
            zs.push(soft ? z + FALLOFF.bands[1].to : z);
            height = Math.max(height, dy + 1);
          }
          minX = Math.min(minX, sx);
          maxX = Math.max(maxX, sx + x - start - 1);
        }
      }
    }
  }
  return { spans, minX: spans.length > 0 ? minX : 0, maxX, height, contact: sun.seated ? [] : mask.rows[mask.feet] ?? [], base: mask.feet - mask.h, z: zs };
}

/** The row where a tree's trunk starts to spread into its roots (ROOTS) and the lowest solid row of each column. */
function rootRows(mask: Mask): { top: number; foot: Int32Array } {
  const wide = (y: number): number => (mask.rows[y] ?? []).reduce((n, [a, b]) => n + b - a + 1, 0);
  let top = mask.feet;
  for (let y = mask.feet; y >= Math.max(0, mask.feet - ROOTS.search); y--) if (wide(y) > wide(top)) top = y;
  const widest = top;
  for (let y = widest; y >= Math.max(0, mask.feet - ROOTS.search); y--) if (wide(y) > 0 && wide(y) < wide(top)) top = y;
  const foot = new Int32Array(mask.w).fill(-1);
  for (let y = top; y <= mask.feet; y++) for (const [a, b] of mask.rows[y] ?? []) for (let x = a; x <= b; x++) foot[x] = y;
  return { top, foot };
}

/** The shadow of a round thing (ROUND): a standing thing's, thrown from each column's own foot, with the seam along the foot. A soft sun (a night pool's) leaves the contact and the seam to the pool, as for a standing thing. */
function roundShadowOf(mask: Mask, sun: Sun): Shadow {
  const bottom = new Int32Array(mask.w).fill(-1);
  for (let y = mask.top; y <= mask.feet; y++) for (const [a, b] of mask.rows[y] ?? []) for (let x = a; x <= b; x++) bottom[x] = y;
  const tall = mask.feet - mask.top + 1;
  const line = mask.feet - Math.round(tall * ROUND.base);
  const foot = bottom.map((v) => Math.max(v, line));
  const thick = Math.max(0, Math.round(sun.thick ?? 0));
  const k0 = -(thick >> 1);
  const k1 = k0 + Math.max(1, thick) - 1;
  const soft = sun.soft === true;
  const spans: ShadowSpan[] = [];
  const zs: number[] = [];
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let height = 0;
  const lay = (x: number, y: number, w: number, z: number): void => {
    spans.push({ x, y, w });
    zs.push(z);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x + w - 1);
    height = Math.max(height, y + 1);
  };
  for (let y = mask.top; y <= mask.feet; y++) {
    for (const [a, b] of mask.rows[y] ?? []) {
      let x = a;
      while (x <= b) {
        const start = x;
        const f = foot[start]!;
        while (x <= b && foot[x] === f) x++;
        const z = f - y;
        if ((soft || sun.seated) && z <= FALLOFF.bands[0].to) continue;
        for (let k = k0; k <= k1; k++) lay(start + roundHalf(z * sun.sx), f - mask.feet + roundHalf(z * sun.sy) + k, x - start, soft ? z + FALLOFF.bands[1].to : z);
      }
    }
  }
  const seam = soft || sun.seated ? 0 : Math.round(tall * ROUND.seam);
  for (let x = 0; x < mask.w; x++) {
    const f = bottom[x]!;
    if (f < line) continue;
    for (let k = 1; k <= seam; k++) lay(x, f - mask.feet + k, 1, k === 1 ? 0 : FALLOFF.bands[0].to + 1);
  }
  return { spans, minX: spans.length > 0 ? minX : 0, maxX: spans.length > 0 ? maxX : -1, height, contact: sun.seated ? [] : mask.rows[mask.feet] ?? [], base: mask.feet - mask.h, z: zs };
}

/**
 * The shadow of a thing lying along the ground (L15): its rows are the ground it covers, so each pixel stays on its own
 * row and is swept away from the sun by its height over its column's bottom row (`share` of the rows between them,
 * FALLOFF.lie). The shadow hugs the side away from the sun, short and near the contact; at
 * every swept point the height is the lowest that reaches it, so the strength is the nearest occluder's.
 */
function lyingShadowOf(mask: Mask, sun: Sun, share: number): Shadow {
  const bottom = new Int32Array(mask.w).fill(-1);
  for (let y = 0; y <= mask.feet; y++) for (const [a, b] of mask.rows[y] ?? []) for (let x = a; x <= b; x++) bottom[x] = y;
  let reach = 0;
  for (let y = 0; y <= mask.feet; y++) for (const [a, b] of mask.rows[y] ?? []) for (let x = a; x <= b; x++) reach = Math.max(reach, Math.min(FALLOFF.lieMax, (bottom[x]! - y) * share));
  const pad = Math.ceil(reach * Math.max(Math.abs(sun.sx), Math.abs(sun.sy))) + 1;
  const gw = mask.w + 2 * pad;
  const gh = mask.feet + 1 + 2 * pad;
  const zAt = new Float32Array(gw * gh).fill(Number.POSITIVE_INFINITY);
  for (let y = 0; y <= mask.feet; y++) {
    for (const [a, b] of mask.rows[y] ?? []) {
      for (let x = a; x <= b; x++) {
        const hgt = Math.min(FALLOFF.lieMax, (bottom[x]! - y) * share);
        const steps = Math.ceil(hgt);
        for (let i = 0; i <= steps; i++) {
          const t = Math.min(hgt, i);
          const gx = x + roundHalf(t * sun.sx) + pad;
          const gy = y + roundHalf(t * sun.sy) + pad;
          if (gx < 0 || gy < 0 || gx >= gw || gy >= gh) continue;
          const at = gy * gw + gx;
          if (t < zAt[at]!) zAt[at] = t;
        }
      }
    }
  }
  const spans: ShadowSpan[] = [];
  const zs: number[] = [];
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let height = 0;
  for (let gy = 0; gy < gh; gy++) {
    let gx = 0;
    while (gx < gw) {
      const z = zAt[gy * gw + gx]!;
      if (z === Number.POSITIVE_INFINITY) {
        gx++;
        continue;
      }
      const start = gx;
      const band = bandOf(z);
      if (sun.seated && band === 0) {
        gx++;
        continue;
      }
      let zMin = z;
      while (gx < gw) {
        const zz = zAt[gy * gw + gx]!;
        if (zz === Number.POSITIVE_INFINITY || bandOf(zz) !== band) break;
        zMin = Math.min(zMin, zz);
        gx++;
      }
      const y = gy - pad - mask.feet;
      spans.push({ x: start - pad, y, w: gx - start });
      zs.push(zMin);
      minX = Math.min(minX, start - pad);
      maxX = Math.max(maxX, gx - 1 - pad);
      height = Math.max(height, y + 1);
    }
  }
  return { spans, minX: spans.length > 0 ? minX : 0, maxX, height, contact: sun.seated ? [] : mask.rows[mask.feet] ?? [], base: mask.feet - mask.h, z: zs };
}

/**
 * Where a caster stands on the layer's grid, from the bottom edge of its frame (`edge`, the row its origin sits on,
 * which is the tile's foot for a thing placed on a tile): the lowest row of the sprite, the row the shadow's row 0
 * is laid on, and the contact line's row. The first two are one row and the contact line is the row under it, so a
 * shadow meets the feet and never shows ground between them.
 */
export function footRows(edge: number, shadow: Pick<Shadow, 'base'>, ground?: number): { feet: number; shadow: number; contact: number } {
  // A flying bird's silhouette can change the shape of its shadow, while its registered ground row stays fixed.
  const feet = ground ?? edge + shadow.base;
  return { feet, shadow: feet, contact: feet + 1 };
}

/** A stable key for the sun's shear, so the scene can tell when the direction moved. */
export function sunKey(sun: Sun, precision = 64): string {
  return `${roundHalf(sun.sx * precision)}:${roundHalf(sun.sy * precision)}${sun.thick ? `:t${sun.thick}` : ''}${sun.soft ? ':s' : ''}${sun.heel ? ':o' : ''}`;
}

/** One bit per pixel from RGBA bytes: 1 where the alpha is 128 or more (solid), as a shadow's mask reads it. */
export function solidOfRgba(data: ArrayLike<number>, pixels: number): Uint8Array {
  const out = new Uint8Array(pixels);
  for (let i = 0; i < pixels; i++) out[i] = (data[i * 4 + 3] ?? 0) >= 128 ? 1 : 0;
  return out;
}

/** The part of a sheet's bits that one frame cuts: `w` x `h` pixels from (`x`, `y`) of a sheet `sheetW` wide. */
export function cutOfSolid(sheet: Uint8Array, sheetW: number, x: number, y: number, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let row = 0; row < h; row++) out.set(sheet.subarray((y + row) * sheetW + x, (y + row) * sheetW + x + w), row * w);
  return out;
}

/**
 * A sprite's alpha brought onto a coarser grid, one cell per `f` x `f` block of art pixels, solid when at
 * least a quarter of the block is. A density-4 sprite (64 art px a tile) casts on the shadow layer's grid this
 * way, at the size it is drawn: the mask of its own 64 px would lay a shadow four times too large. A block that is
 * not a whole number of pixels (a kit sheet on a painted land, one sheet pixel 3/4 of an art pixel: 06.12) holds the
 * pixels whose middles fall inside it, so every cell is the share of the drawing it covers.
 */
export function downsampleAlpha(alpha: Uint8Array, w: number, h: number, f: number): { alpha: Uint8Array; w: number; h: number } {
  if (f > 1 && Math.abs(f - Math.round(f)) > 1e-6) return downsampleFractional(alpha, w, h, f);
  const k = Math.max(1, Math.round(f));
  if (k === 1) return { alpha, w, h };
  const ow = Math.ceil(w / k);
  const oh = Math.ceil(h / k);
  const out = new Uint8Array(ow * oh);
  for (let oy = 0; oy < oh; oy++) {
    for (let ox = 0; ox < ow; ox++) {
      let solid = 0;
      let all = 0;
      for (let y = oy * k; y < Math.min(h, (oy + 1) * k); y++) {
        for (let x = ox * k; x < Math.min(w, (ox + 1) * k); x++) {
          all++;
          if ((alpha[y * w + x] ?? 0) !== 0) solid++;
        }
      }
      out[oy * ow + ox] = solid > 0 && solid * 4 >= all ? 1 : 0;
    }
  }
  return { alpha: out, w: ow, h: oh };
}

/** `downsampleAlpha` for a block of `f` pixels that is not whole: a cell of the out grid takes the pixels whose middles fall inside it. */
function downsampleFractional(alpha: Uint8Array, w: number, h: number, f: number): { alpha: Uint8Array; w: number; h: number } {
  const ow = Math.max(1, Math.ceil(w / f));
  const oh = Math.max(1, Math.ceil(h / f));
  const out = new Uint8Array(ow * oh);
  // the pixels of a cell: the first whose middle is at or past the cell's edge, up to the next cell's
  const from = (o: number, n: number): number => Math.min(n, Math.max(0, Math.ceil(o * f - 0.5)));
  for (let oy = 0; oy < oh; oy++) {
    const y0 = from(oy, h);
    const y1 = from(oy + 1, h);
    for (let ox = 0; ox < ow; ox++) {
      const x0 = from(ox, w);
      const x1 = from(ox + 1, w);
      let solid = 0;
      let all = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          all++;
          if ((alpha[y * w + x] ?? 0) !== 0) solid++;
        }
      }
      out[oy * ow + ox] = solid > 0 && solid * 4 >= all ? 1 : 0;
    }
  }
  return { alpha: out, w: ow, h: oh };
}

/** The mask of a sprite drawn mirrored (`flipX`): every run reflected about the frame's middle, left to right again. */
export function mirrorMask(mask: Mask): Mask {
  const rows = mask.rows.map((row) => row.map(([a, b]) => [mask.w - 1 - b, mask.w - 1 - a] as Span).reverse());
  return { w: mask.w, h: mask.h, rows, feet: mask.feet, top: mask.top };
}

/**
 * The box a shadow's runs fill, counted like the runs from the frame's left edge and the feet: the corner a
 * moving caster's own texture is laid at, and the texture's size. An empty shadow is one clear pixel.
 * `drop` and `flat`: the rows as dropOf lays them.
 */
export function shadowBox(shadow: Shadow, drop = 0, flat = false): { x: number; y: number; w: number; h: number } {
  if (shadow.spans.length === 0) return { x: 0, y: 0, w: 1, h: 1 };
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < shadow.spans.length; i++) {
    const s = shadow.spans[i]!;
    const y = drop > 0 ? s.y + dropOf(bandOf(shadow.z?.[i] ?? 0), drop, flat) : s.y;
    x0 = Math.min(x0, s.x);
    x1 = Math.max(x1, s.x + s.w);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y + 1);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * Props that lie on the ground and cast no shadow, by sprite name (a fallen log or branch casts its short lying shadow since 07.12: KIT_RESTS). Plants are not here: a flower, a reed bed, a tuft
 * of tall grass and a herb stand up from the ground and carry their shadow like a stone does (wave 2b; the
 * ground-level volume wave 1 lacked, DECISIONS 2026-10-30).
 */
export const FLAT_PROPS: ReadonlySet<string> = new Set([
  'glow_mushrooms', 'mushrooms_small', 'mushroom_patch', 'berries_fallen', 'rubble', 'pebbles',
  'dig_spot', 'hazard_pit', 'fog', 'fence', 'fence_post', 'campfire_lit', 'campfire_unlit',
]);

/** "props/grass_tall_b" -> "grass_tall": a drawn variant (_b, _c, _d) follows its base prop's rule, not its own. */
export function variantBase(name: string): string {
  return name.replace(/_[b-d]$/, '');
}

/** Whether the sprite behind a texture key casts a shadow: its base name, variant letter stripped, is not flat. */
export function castsShadow(key: string): boolean {
  const name = key.split('/').pop() ?? key;
  return !FLAT_PROPS.has(variantBase(name));
}

/** A box of a piece, inclusive, in the piece's own px. */
export type CastBox = readonly [number, number, number, number];

/** A frame's solid bits with what lies inside the boxes taken out (parts that cast nothing); no boxes: the very same array. The frame's own bits are not touched. */
export function clipCastless(solid: Uint8Array, w: number, h: number, boxes: readonly CastBox[]): Uint8Array {
  if (boxes.length === 0) return solid;
  const out = solid.slice();
  for (const [x0, y0, x1, y1] of boxes) for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) out.fill(0, y * w + Math.max(0, x0), y * w + Math.min(w - 1, x1) + 1);
  return out;
}

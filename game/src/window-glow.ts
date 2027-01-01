/**
 * A lit window's glass on a painted land (track #1204, the owner's L13 and his word of 29.11): the pane's own painted pixels become the pattern of a lit pane. The painting's dark
 * pixels inside the glass's box are its bars and frame and stay bars, lit a warm brown; the rest is glass, lit in three warm steps, darker where it meets a bar or the box's edge
 * and palest at its brightest painted pixels. The steps are the night reference's lit pane (fire-light-night, the pier at night: glass mean luma 113 to 141, peaks 205 to 217,
 * bars about 87). One art px wide around the box, a faint warm spill on the wall. Pure, so a test holds it with no scene; the scene draws it over the night's shade at the
 * house's own share (light.ts houseLit) and shows the painting as it is while the house is dark.
 */
import { GLASS } from './light';

/** The lit glass's three steps, from the rim to the brightest, and the bars' warm brown: rgb. */
export const PANE_GLOW = {
  glass: [
    [160, 122, 72],
    [216, 176, 101],
    [242, 208, 125],
  ],
  bar: [118, 80, 34],
  /** a pixel darker than this share of the box's middle luma is a bar, when the box's warmth does not tell bars from glass */
  barBelow: 0.62,
  /** the least spread of warmth (red less blue) in a box that tells its warm wooden bars from its cooler glass */
  warmSpread: 8,
  /** the spill on the wall round the box: its colour and alpha (0-255) */
  spill: [200, 150, 70],
  spillAlpha: 70,
} as const;

/** The colours of a lit pane: the night's (PANE_GLOW) or a storm's by day (storm-light.ts STORM_PANE). */
export interface PaneLook {
  readonly glass: readonly (readonly number[])[];
  readonly bar: readonly number[];
  readonly spill: readonly number[];
}

const luma = (d: ArrayLike<number>, i: number): number => 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;

/** The warmth that best parts a box's pixels in two (Otsu's threshold over whole values), or undefined when their spread is under PANE_GLOW.warmSpread. */
function warmCut(warm: Int16Array): number | undefined {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of warm) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  if (!(hi - lo >= PANE_GLOW.warmSpread)) return undefined;
  const count = new Float64Array(hi - lo + 1);
  for (const v of warm) count[v - lo]! += 1;
  const n = warm.length;
  let sum = 0;
  for (let k = 0; k < count.length; k += 1) sum += k * count[k]!;
  let best = -1;
  let at = 0;
  let w0 = 0;
  let s0 = 0;
  for (let k = 0; k < count.length - 1; k += 1) {
    w0 += count[k]!;
    s0 += k * count[k]!;
    const w1 = n - w0;
    if (w0 === 0 || w1 === 0) continue;
    const between = w0 * w1 * (s0 / w0 - (sum - s0) / w1) ** 2;
    if (between > best) {
      best = between;
      at = k;
    }
  }
  return lo + at;
}

/**
 * The lit pane for a window's box: `rgba` is the box's painted pixels, `w` by `h`. The result is `w + 2` by `h + 2` rgba (the box and its one px spill ring), opaque over the box.
 * Same pixels in, same pane out.
 */
export function paneGlow(rgba: ArrayLike<number>, w: number, h: number, look: PaneLook = PANE_GLOW): { w: number; h: number; data: Uint8ClampedArray; bars: Uint8Array } {
  const n = w * h;
  const L = new Float32Array(n);
  for (let p = 0; p < n; p += 1) L[p] = luma(rgba, p * 4);
  const mid = [...L].sort((a, b) => a - b)[n >> 1] ?? 0;
  const bar = new Uint8Array(n);
  // the painting's bars and frame are its wood, warmer than its glass (the valley's panes: glass about 0 red less blue, bars 10 to 45, often the brighter): split at the warmth
  // that best parts the two (Otsu); a box with no spread of warmth parts by darkness
  const warm = Int16Array.from({ length: n }, (_, p) => rgba[p * 4]! - rgba[p * 4 + 2]!);
  const cut = warmCut(warm);
  for (let p = 0; p < n; p += 1) bar[p] = (cut !== undefined ? warm[p]! > cut : L[p]! < PANE_GLOW.barBelow * mid) ? 1 : 0;
  // the glass's own middle: its brighter half is the palest step
  const glassL = [...L].filter((_, p) => !bar[p]).sort((a, b) => a - b);
  const glassMid = glassL[glassL.length >> 1] ?? mid;
  const barL = [...L].filter((_, p) => bar[p]);
  const barMean = barL.length ? barL.reduce((a, b) => a + b, 0) / barL.length : 1;
  const W = w + 2;
  const H = h + 2;
  const out = new Uint8ClampedArray(W * H * 4);
  const put = (x: number, y: number, c: readonly number[], a: number): void => {
    const o = ((y + 1) * W + (x + 1)) * 4;
    out[o] = c[0]!;
    out[o + 1] = c[1]!;
    out[o + 2] = c[2]!;
    out[o + 3] = a;
  };
  for (let x = -1; x <= w; x += 1) {
    put(x, -1, look.spill, PANE_GLOW.spillAlpha);
    put(x, h, look.spill, PANE_GLOW.spillAlpha);
  }
  for (let y = 0; y < h; y += 1) {
    put(-1, y, look.spill, PANE_GLOW.spillAlpha);
    put(w, y, look.spill, PANE_GLOW.spillAlpha);
  }
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const p = y * w + x;
      if (bar[p]) {
        // the bar keeps the painting's grain: its own luma against the bars' mean, held near the warm brown
        const k = Math.min(1.2, Math.max(0.7, L[p]! / barMean));
        put(x, y, look.bar.map((c) => Math.round(c * k)), 255);
        continue;
      }
      const rim = x === 0 || y === 0 || x === w - 1 || y === h - 1 || bar[p - 1] || bar[p + 1] || (y > 0 && bar[p - w]) || (y < h - 1 && bar[p + w]);
      put(x, y, look.glass[rim ? 0 : L[p]! >= glassMid ? 2 : 1]!, 255);
    }
  }
  return { w: W, h: H, data: out, bars: bar };
}

/** One window of a painted land's pieces, for the lit pane and its pool: the house it belongs to (the piece's id, which keeps its minutes), the object, the glass's box in the piece's px. */
export interface PaintedWindow {
  house: string;
  obj: number;
  /** the scene piece that draws it (the object's `i`): the house its light lights as its own (pool-casters.ts readyLights) */
  piece: number;
  box: readonly [number, number, number, number];
  /** its pool on the ground in front of the wall and its light at the glass's middle: world px (a scene px is a quarter), `head` up from the pool's centre */
  lamp: { x: number; y: number; head: number };
}

/** A tile's quarter in world px: a window's pool lies this far in front of its piece's foot, as a kit building's does (scenes/world.ts lightWindow). */
export const POOL_AHEAD = 4;

/**
 * Every window the land's pieces draw (`openings` keyed by piece id, painted-openings.ts; `pieceOf` names an object's piece), each one its house's: a window with no place in the
 * sheen's pane list is lit the same as one with a place. In the objects' order, then the piece's own. `origin` is the scene's top-left in world px.
 */
export function paintedWindows(
  openings: Readonly<Record<string, readonly { kind: string; box: readonly [number, number, number, number] }[]>> | undefined,
  pieceOf: (i: number) => string | undefined,
  objects: readonly { i: number; x0: number; y0: number; fy: number }[],
  origin: readonly [number, number],
): PaintedWindow[] {
  const out: PaintedWindow[] = [];
  if (!openings) return out;
  for (const [obj, o] of objects.entries()) {
    const house = pieceOf(o.i);
    for (const e of (house && openings[house]) || []) {
      if (e.kind !== 'window') continue;
      const x = origin[0] + (o.x0 + (e.box[0] + e.box[2]) / 2) / 4;
      const y = origin[1] + o.fy / 4 + POOL_AHEAD;
      const glass = origin[1] + (o.y0 + (e.box[1] + e.box[3]) / 2) / 4;
      out.push({ house: house!, obj, piece: o.i, box: e.box, lamp: { x, y, head: y - glass } });
    }
  }
  return out;
}

/** How wide the texture is that holds a land's storm panes. */
export const PANES_WIDE = 256;

/** Where each pane (its box and the ring round it) lies in the storm's texture, one empty texel between two, row by row in the windows' order, and the texture's height. */
export function paneCells(boxes: readonly (readonly [number, number, number, number])[], wide = PANES_WIDE): { cells: [number, number][]; high: number } {
  let x = 0;
  let y = 0;
  let row = 0;
  const cells = boxes.map(([x0, y0, x1, y1]): [number, number] => {
    const w = x1 - x0 + 2;
    const h = y1 - y0 + 2;
    if (x > 0 && x + w > wide) {
      x = 0;
      y += row + 1;
      row = 0;
    }
    const at: [number, number] = [x, y];
    x += w + 1;
    row = Math.max(row, h);
    return at;
  });
  return { cells, high: Math.max(1, y + row) };
}

/**
 * A lamp's lit glass as a mask of a piece's `w` x `h` pixels: 1 inside a lit box, 2 on that box's palest GLASS.core share of opaque pixels (the flame's heart), 0 elsewhere.
 * `at` is where the light stands in the box's own frame of numbers.
 */
export function glassMask(rgba: ArrayLike<number>, w: number, h: number, list: readonly { box: readonly number[]; at: readonly number[] }[]): Uint8Array {
  const out = new Uint8Array(w * h);
  for (const { box, at: point } of list) {
    const [bx, by, bw, bh] = box as [number, number, number, number];
    const [fx, fy] = point as [number, number];
    const at: number[] = [];
    for (let y = Math.max(0, by); y < Math.min(h, by + bh); y++) {
      for (let x = Math.max(0, bx); x < Math.min(w, bx + bw); x++) {
        const k = y * w + x;
        if (rgba[k * 4 + 3]! < 128) continue;
        out[k] = 1;
        at.push(k);
      }
    }
    // the heart is one blob, not specks: each pixel ranked by the paleness of its 3 x 3 inside the glass, ties to the one nearest the light's own point
    const luma = (k: number) => 299 * rgba[k * 4]! + 587 * rgba[k * 4 + 1]! + 114 * rgba[k * 4 + 2]!;
    const soft = new Map<number, number>();
    for (const k of at) {
      let sum = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = (k % w) + dx;
          const q = k + dy * w + dx;
          if (x < 0 || x >= w || !out[q]) continue;
          sum += luma(q);
          n++;
        }
      }
      soft.set(k, Math.round(sum / n));
    }
    const far = (k: number) => ((k % w) - fx) ** 2 + (Math.floor(k / w) - fy) ** 2;
    const better = (a: number, b: number) => soft.get(b)! - soft.get(a)! || far(a) - far(b) || a - b;
    // grown from the palest pixel, the palest pixel touching it taken each step, so the heart is one piece
    const want = Math.round(at.length * GLASS.core);
    const edge = new Set<number>(at.length ? [[...at].sort(better)[0]!] : []);
    for (let got = 0; got < want && edge.size; got++) {
      const k = [...edge].sort(better)[0]!;
      edge.delete(k);
      out[k] = 2;
      const x = k % w;
      for (const q of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) if (q >= 0 && q < w * h && out[q] === 1) edge.add(q);
    }
  }
  return out;
}

/** The colours of a lamp's glass in a storm by day (storm-light.ts STORM_LAMP): the palest glass, which a darker pixel takes by its painted lightness, and the flame's heart. */
export interface LampLook {
  readonly glass: readonly number[];
  readonly heart: readonly number[];
}

/** A lamp's lit glass in `look`, its painted bars and shades kept: `rgba` and `mask` (glassMask) are its box's, `w` by `h`; the result has a pane's one px ring, empty, and nothing where the mask is 0. */
export function lampGlow(rgba: ArrayLike<number>, mask: ArrayLike<number>, w: number, h: number, look: LampLook): { w: number; h: number; data: Uint8ClampedArray } {
  const out = new Uint8ClampedArray((w + 2) * (h + 2) * 4);
  let most = 1;
  for (let p = 0; p < w * h; p++) if (mask[p]) most = Math.max(most, luma(rgba, p * 4));
  for (let p = 0; p < w * h; p++) {
    if (!mask[p]) continue;
    const c = mask[p] === 2 ? look.heart : look.glass;
    const k = luma(rgba, p * 4) / most;
    const o = ((Math.floor(p / w) + 1) * (w + 2) + (p % w) + 1) * 4;
    for (let i = 0; i < 3; i++) out[o + i] = Math.round(c[i]! * k);
    out[o + 3] = 255;
  }
  return { w: w + 2, h: h + 2, data: out };
}

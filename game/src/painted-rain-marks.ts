/**
 * The marks a drop leaves on the painted page's ground (track public #1641, the owner 21.12: the hits look like they sit on the screen, no randomness in size, pace or hits, and they do not
 * match the ground). Pure: the frames are pixels in art px, the rules say which frame a mark shows at an age. painted-rain.ts bakes them into one atlas and draws them.
 *
 *   water        a ring on the ground's ellipse (height / width = SQUASH, ring.ts:27) that grows from radius 1 to 3, 4 or 5 art px by the drop's size over 0.5 to 0.9 s; the largest
 *                drops add an inner ring after a third of the life
 *   stone        a small pale flick thrown up (1 to 3 art px out, two frames, the first 0.2 s), then a damp dark spot that fades; no rings on dry stone
 *   earth, sand  a damp spot of 1 to 3 art px, soft, no crown
 *   grass        a flick of 1 to 3 pale pixels for 0.1 s: the leaf takes the drop
 *
 * Each mark has its own size class (from its drop), life (+-15%), start (0 to 40 ms), pixel variant and mirror, drawn in rain-core.ts. A frame is odd in both sizes, so its middle
 * pixel stands on the landing point.
 */
import { ryOf } from './ground-circle';
import { LANDINGS } from './rain';

export interface MarkPixel {
  x: number;
  y: number;
  rgb: number;
  a: number;
}
export interface MarkFrame {
  w: number;
  h: number;
  px: MarkPixel[];
}

const RIPPLE = 0xa4cdec;
const PALE = 0xc4ecf8;
const INK = 0x1b1a2e;
/** the inks, centred on the landing point: a ring at 60% (the inner one fainter), the pale crown, a dark centre, a damp spot's soft edge and middle */
const INKS = {
  ring: { rgb: RIPPLE, a: 0.6 },
  inner: { rgb: RIPPLE, a: 0.38 },
  crown: { rgb: PALE, a: 0.8 },
  dark: { rgb: INK, a: 0.55 },
  edge: { rgb: INK, a: 0.14 },
  core: { rgb: INK, a: 0.3 },
  leaf: { rgb: RIPPLE, a: 0.72 },
} as const;
type Ink = keyof typeof INKS;
type Pt = readonly [number, number, Ink];

/** the pixels of an ellipse of half-width `rx` (the half-height is the ground's squash of it), outline only, deduplicated */
export function ellipseOutline(rx: number, ink: Ink): Pt[] {
  const ry = ryOf(rx);
  const seen = new Set<string>();
  const out: Pt[] = [];
  const steps = Math.max(24, rx * 16);
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const x = Math.round(rx * Math.cos(t));
    const y = Math.round(ry * Math.sin(t));
    const key = `${x},${y}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push([x, y, ink]);
    }
  }
  return out;
}

/** a filled ellipse: its middle half in `core`, the rest in `edge` */
function damp(rx: number): Pt[] {
  const ry = ryOf(rx);
  const out: Pt[] = [];
  for (let y = -ry; y <= ry; y++)
    for (let x = -rx; x <= rx; x++) {
      const d = (x * x) / (rx * rx) + (y * y) / (ry * ry);
      if (d <= 1.0001) out.push([x, y, d <= 0.45 ? 'core' : 'edge']);
    }
  return out;
}

/** `n` pale pixels of a crown thrown out to radius `r`, turned by `turn` (a share of a step) so the two variants do not agree */
function crown(r: number, n: number, turn: number): Pt[] {
  const ry = ryOf(r);
  const seen = new Set<string>();
  const out: Pt[] = [];
  for (let j = 0; j < n; j++) {
    const t = ((j + turn) / n) * Math.PI * 2;
    const x = Math.round(r * Math.cos(t));
    const y = Math.round(ry * Math.sin(t));
    if (!seen.has(`${x},${y}`)) {
      seen.add(`${x},${y}`);
      out.push([x, y, 'crown']);
    }
  }
  return out;
}

/** points about the middle to a frame whose width and height are odd and whose middle pixel is (0, 0) */
function frameOf(pts: readonly Pt[]): MarkFrame {
  const hx = Math.max(0, ...pts.map((p) => Math.abs(p[0])));
  const hy = Math.max(0, ...pts.map((p) => Math.abs(p[1])));
  return { w: 2 * hx + 1, h: 2 * hy + 1, px: pts.map(([x, y, ink]) => ({ x: x + hx, y: y + hy, ...INKS[ink] })) };
}

/** water: a ring of radius rx, or an outer one and an inner one (the largest drops) */
const rippleFrame = (rx: number, inner = 0): MarkFrame => frameOf([...ellipseOutline(rx, 'ring'), ...(inner > 0 ? ellipseOutline(inner, 'inner') : [])]);
/** stone: the flick at its first or second step (size class s, variant v), a dark centre at the first */
const flickFrame = (s: number, v: number, step: number): MarkFrame => frameOf([...crown(1 + s + step, 4 + 2 * s, v * 0.5), ...(step === 0 ? ([[0, 0, 'dark']] as Pt[]) : [])]);
const dampFrame = (s: number): MarkFrame => frameOf(damp(1 + s));
/** grass: one, two or three pale pixels */
const leafFrame = (s: number): MarkFrame => frameOf(s === 0 ? [[0, 0, 'leaf']] : s === 1 ? [[-1, 0, 'leaf'], [1, 0, 'leaf']] : [[-1, -1, 'leaf'], [1, -1, 'leaf'], [0, 0, 'leaf']]);

/** the ring radii a water mark reaches by size class, art px */
export const RIPPLE_REACH = [3, 4, 5] as const;
/** the first and second steps of a stone mark end at these shares of its life; after the second the damp spot stays */
export const FLICK_SHARES = [0.25, 0.45] as const;
/** from this share of its life the largest ring has its inner ring */
export const INNER_FROM = 0.3;

/** every frame of the atlas, in the order `markFrame` counts them */
export const MARK_FRAMES: readonly MarkFrame[] = [];
const frames = MARK_FRAMES as MarkFrame[];
/** the first index of each group */
const RIPPLE_AT = frames.push(...[1, 2, 3, 4, 5].map((r) => rippleFrame(r))) - 5;
const DOUBLE_AT = frames.push(...[3, 4, 5].map((r) => rippleFrame(r, r - 2))) - 3;
const FLICK_AT = frames.push(...[0, 1, 2].flatMap((s) => [0, 1].flatMap((v) => [0, 1].map((step) => flickFrame(s, v, step))))) - 12;
const DAMP_AT = frames.push(...[0, 1, 2].map(dampFrame)) - 3;
const LEAF_AT = frames.push(...[0, 1, 2].map(leafFrame)) - 3;

const idx = {
  ripple: LANDINGS.indexOf('ripple'),
  ring: LANDINGS.indexOf('ring'),
  dimple: LANDINGS.indexOf('dimple'),
  drop: LANDINGS.indexOf('drop'),
};

/** The ring radius a water mark of size class `size` has at `u` of its life (0 to 1), art px: it grows evenly, as a ring wave does. */
export function rippleRadius(size: number, u: number): number {
  const reach = RIPPLE_REACH[size]!;
  return Math.max(1, Math.min(reach, Math.round(1 + (reach - 1) * u)));
}

/** The frame a mark of this kind (an index of LANDINGS), size class and variant shows at `u` of its life (0 to 1). */
export function markFrame(kind: number, size: number, variant: number, u: number): number {
  if (kind === idx.ripple) {
    const rx = rippleRadius(size, u);
    return size === 2 && u > INNER_FROM && rx >= 3 ? DOUBLE_AT + rx - 3 : RIPPLE_AT + rx - 1;
  }
  if (kind === idx.ring) {
    const step = u < FLICK_SHARES[0] ? 0 : u < FLICK_SHARES[1] ? 1 : 2;
    return step === 2 ? DAMP_AT + size : FLICK_AT + size * 4 + variant * 2 + step;
  }
  if (kind === idx.dimple) return DAMP_AT + size;
  return LEAF_AT + size;
}

/** A mark's opacity at `u` of its life: the classic's fade from full to a fifth. */
export const markFade = (u: number): number => 1 - 0.8 * u;

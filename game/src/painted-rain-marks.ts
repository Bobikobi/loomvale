/**
 * The marks a drop leaves on the painted page's ground (track public #1641, the owner 21.12: the hits look like they sit on the screen, no randomness in size, pace or hits, and they do not
 * match the ground). Pure: a frame is a shape in art px (a ring, a spray, a damp spot, a leaf's flick), the rules say which frame a mark shows at an age and how far it is scaled. painted-rain.ts
 * bakes the shapes smooth at the screen's pixels (three texels an art px) and draws them: rings, sprays and spots are a medium, never stepped to the art grid (DECISIONS 2026-12-12).
 *
 *   water        a ring on the ground's ellipse (height / width = SQUASH, ring.ts) that grows smoothly from radius 1 to 3, 4 or 5 art px by the drop's size over 0.5 to 0.9 s; the largest
 *                drops add an inner ring after a third of the life
 *   stone        a spray of a few soft droplets thrown up and out, uneven in angle and reach (two variants), for the first 0.45 of its life, then a damp dark spot that fades; no rings on dry stone
 *   earth, sand  a damp spot of 1 to 3 art px, soft, no crown
 *   grass        one to three pale specks for 0.1 s: the leaf takes the drop
 *
 * Each mark has its own size class (from its drop), life (+-15%), start (0 to 40 ms), variant and mirror, drawn in rain-core.ts.
 */
import { SQUASH } from './ring';
import { LANDINGS } from './rain';

/** the inks: a ring's blue, the spray's pale, the damp spot's dark; opacity at the core of a stroke or a spot */
export const MARK_INK = { ring: 0xa4cdec, pale: 0xc4ecf8, dark: 0x1b1a2e } as const;

export type MarkShape =
  /** an ellipse outline of half-width `r` art px; `inner` > 0 adds a fainter one inside */
  | { t: 'ring'; r: number; inner: number }
  /** `n` soft droplets about an ellipse of half-width `r`, each at its own angle and reach (`seed` picks the variant) */
  | { t: 'spray'; r: number; n: number; seed: number }
  /** a soft dark ellipse of half-width `r` */
  | { t: 'damp'; r: number }
  /** `n` soft pale specks */
  | { t: 'leaf'; n: number };
export interface MarkFrame {
  shape: MarkShape;
}

/** the ring frames' radii: 1 to 5 art px in half steps; a ring at any radius in between is its nearest frame scaled by under a quarter art px's share */
export const RING_STEP = 0.5;
export const RING_MIN = 1;
export const RING_MAX = 5;
const RING_FRAMES = Math.round((RING_MAX - RING_MIN) / RING_STEP) + 1;
/** the doubles (outer and inner ring) start at this radius */
const DOUBLE_MIN = 3;
const DOUBLE_FRAMES = Math.round((RING_MAX - DOUBLE_MIN) / RING_STEP) + 1;
/** how far inside the outer ring the inner one runs, art px */
export const INNER_GAP = 2;
/** the half-width of the biggest drawn mark at its biggest scale, art px: what a cell of the atlas must hold */
export const MARK_HALF = 7;
/** the ground's half-height of a half-width, as the ring and the circle hold it */
export const GROUND_SQUASH = SQUASH;

/** the ring radii a water mark reaches by size class, art px */
export const RIPPLE_REACH = [3, 4, 5] as const;
/** the spray's reach by size class (art px) at its biggest, and the shares of the life it grows over and is gone by */
export const SPRAY_REACH = [2.2, 3.2, 4.2] as const;
export const FLICK_SHARES = [0.25, 0.45] as const;
/** from this share of its life the largest ring has its inner ring */
export const INNER_FROM = 0.3;

const ringFrame = (r: number, inner = 0): MarkFrame => ({ shape: { t: 'ring', r, inner } });
const radiusOf = (i: number): number => RING_MIN + i * RING_STEP;

/** every frame of the atlas, in the order `markFrame` counts them */
export const MARK_FRAMES: readonly MarkFrame[] = [];
const frames = MARK_FRAMES as MarkFrame[];
const RIPPLE_AT = frames.push(...Array.from({ length: RING_FRAMES }, (_, i) => ringFrame(radiusOf(i)))) - RING_FRAMES;
const DOUBLE_AT = frames.push(...Array.from({ length: DOUBLE_FRAMES }, (_, i) => ringFrame(DOUBLE_MIN + i * RING_STEP, DOUBLE_MIN + i * RING_STEP - INNER_GAP))) - DOUBLE_FRAMES;
const SPRAY_AT = frames.push(...[0, 1, 2].flatMap((s) => [0, 1].map((v) => ({ shape: { t: 'spray' as const, r: SPRAY_REACH[s]!, n: 5 + 2 * s, seed: 17 * s + 5 * v + 3 } })))) - 6;
const DAMP_AT = frames.push(...[0, 1, 2].map((s): MarkFrame => ({ shape: { t: 'damp', r: 1.6 + 0.8 * s } }))) - 3;
const LEAF_AT = frames.push(...[0, 1, 2].map((s): MarkFrame => ({ shape: { t: 'leaf', n: 1 + s } }))) - 3;

const idx = {
  ripple: LANDINGS.indexOf('ripple'),
  ring: LANDINGS.indexOf('ring'),
  dimple: LANDINGS.indexOf('dimple'),
  drop: LANDINGS.indexOf('drop'),
};

/** The ring radius a water mark of size class `size` has at `u` of its life (0 to 1), art px: it grows evenly, as a ring wave does, to its reach. */
export function rippleRadius(size: number, u: number): number {
  const reach = RIPPLE_REACH[size]!;
  return Math.max(RING_MIN, Math.min(reach, RING_MIN + (reach - RING_MIN) * u));
}

/** The frame a mark of this kind (an index of LANDINGS), size class and variant shows at `u` of its life (0 to 1). */
export function markFrame(kind: number, size: number, variant: number, u: number): number {
  if (kind === idx.ripple) {
    const r = rippleRadius(size, u);
    const i = Math.round((r - RING_MIN) / RING_STEP);
    return size === 2 && u > INNER_FROM && r >= DOUBLE_MIN ? DOUBLE_AT + Math.max(0, Math.round((r - DOUBLE_MIN) / RING_STEP)) : RIPPLE_AT + i;
  }
  if (kind === idx.ring) return u < FLICK_SHARES[1] ? SPRAY_AT + size * 2 + variant : DAMP_AT + size;
  if (kind === idx.dimple) return DAMP_AT + size;
  return LEAF_AT + size;
}

/** How much the mark's frame is scaled at `u` of its life: a ring is its nearest frame stretched to the exact radius, a spray grows from 0.55 to its full reach over its first steps, the rest are as baked. */
export function markScale(kind: number, size: number, u: number): number {
  if (kind === idx.ripple) {
    const r = rippleRadius(size, u);
    const f = MARK_FRAMES[markFrame(kind, size, 0, u)]!.shape;
    return f.t === 'ring' ? r / f.r : 1;
  }
  if (kind === idx.ring && u < FLICK_SHARES[1]) return 0.55 + 0.45 * Math.min(1, u / FLICK_SHARES[0]);
  return 1;
}

/** A mark's opacity at `u` of its life: the classic's fade from full to a fifth. */
export const markFade = (u: number): number => 1 - 0.8 * u;

/** The mark's opacity before the fade is taken: a spray thins as it settles into the spot that follows. */
export function markAlpha(kind: number, u: number): number {
  const spray = kind === idx.ring && u < FLICK_SHARES[1];
  return markFade(u) * (spray ? 1 - 0.6 * (u / FLICK_SHARES[1]) : 1);
}

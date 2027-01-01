/**
 * How a felled tree goes over, pure: its lean, how far its crown is pressed in, and its shade on the grass at a moment of the fall. It cracks, holds, cracks again and then drops ever
 * faster; the crown gives way as it lands, so the trunk comes to rest on the ground and not on round leaves.
 */

/** When the tree meets the ground, ms from the first crack. */
export const FALL_HIT = 1380;
/** When it has settled. */
export const FALL_REST = FALL_HIT + 260;
/** How long it lies there, and how long it takes to fade. */
export const FALL_LIES = 900;
export const FALL_FADE = 500;

/** Lean in degrees at a moment: two cracks, each with a held breath after it, then the drop. */
const LEAN: readonly (readonly [number, number])[] = [
  [0, 0], [90, 4.5], [270, 4], [400, 10], [620, 14], [800, 21], [950, 30], [1080, 41], [1190, 54], [1290, 70], [FALL_HIT, 88], [FALL_HIT + 90, 84.5], [FALL_REST, 87],
];
/** The share of its width a crown keeps when it lies. */
const PRESSED = 0.82;

export interface FallPose {
  /** degrees from standing, in the direction of the fall */
  lean: number;
  /** the picture's width and height, of their standing size */
  wide: number;
  tall: number;
  /** the shade: how dark, and how far below the tree, in world units of a tree that stands `1` over the grass */
  shade: number;
  over: number;
}

function leanAt(ms: number): number {
  for (let i = 1; i < LEAN.length; i++) {
    const [t1, a1] = LEAN[i]!;
    if (ms > t1) continue;
    const [t0, a0] = LEAN[i - 1]!;
    return a0 + ((a1 - a0) * Math.max(0, ms - t0)) / (t1 - t0);
  }
  return LEAN[LEAN.length - 1]![1];
}

export function fallPose(ms: number): FallPose {
  const lean = leanAt(ms);
  // it gives most as it lands, and the boughs push a little of it back
  const since = ms - FALL_HIT;
  const give = since <= 0 ? Math.max(0, (ms - FALL_HIT + 60) / 60) * 0.5 : since < 70 ? 0.5 + (since / 70) * 0.7 : 1.2 - 0.2 * Math.min(1, (since - 70) / 190);
  const down = Math.min(1, lean / 88);
  return { lean, wide: 1 - (1 - PRESSED) * give, tall: 1 - 0.04 * give, shade: 0.4 * down * down, over: 1 - down };
}

/** The pieces have finished their single hop by this many ms after the hit. */
export const FALL_PIECE_MS = 350;
/** Of the pieces, this many are leaves cut from the tree's own picture; the rest are broken branches. */
export const FALL_LEAVES = 4;
export const FALL_BRANCH = 'core/base-kit:items/branch';
/** The two halves of that picture, in its art pixels: x, y, width, height. */
export const FALL_BRANCH_ENDS = [[0, 26, 30, 20], [32, 16, 30, 18]] as const;

interface FallPiece {
  distance: number;
  row: number;
  turn: number;
  peak: number;
  duration: number;
}

/** Travel and ground rows in crown heights, with a different scatter for each tree. */
export function fallPieces(id: string): FallPiece[] {
  let seed = 2166136261;
  for (let i = 0; i < id.length; i++) seed = Math.imul(seed ^ id.charCodeAt(i), 16777619);
  const next = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  return Array.from({ length: FALL_LEAVES + 3 }, (_, i) => ({
    distance: (i % 3 === 1 ? -1 : 1) * (0.46 + next() * 0.52),
    row: (i - 2.5) * 0.19 + next() * 0.12,
    turn: (next() < 0.5 ? -1 : 1) * (24 + next() * 90),
    peak: 0.12 + next() * 0.19,
    duration: FALL_PIECE_MS - 95 * next(),
  }));
}

/** Pose on the fall's clock, relative to the piece's contact point on the ground. */
export function fallPiecePose(piece: FallPiece, ms: number): { x: number; lift: number; angle: number } {
  const t = Math.min(1, Math.max(0, (ms - FALL_HIT) / piece.duration));
  const out = t * (2 - t);
  return { x: out ? piece.distance * out : 0, lift: 4 * piece.peak * t * (1 - t), angle: out ? piece.turn * out : 0 };
}

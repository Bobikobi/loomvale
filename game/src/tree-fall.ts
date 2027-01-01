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

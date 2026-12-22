/**
 * A bush that parts for her (track #1310, step 5): when the figure walks into a leafy bush its clumps ease sideways, away from her, and settle back when she leaves.
 * Pure arithmetic, no engine: the glue (painted.ts stepPart) adds `partPush` to each clump's vertex shift. At rest, and out of reach, the push is 0,
 * so the picture is today's.
 */

/** The most a clump moves, in world px (4.8 art px at 4 to a world px; 0.75 could not be seen, so 1.2, judged on the clip of 22.12). */
export const MAX_PUSH = 1.2;
/** The ease of the push in and out, in ms (an exponential ease: the time to close 63% of the gap). */
export const PART_EASE_MS = 120;
/** The bush's own limits: a clump parts only for a bush an enterable foot stands in (leafy, 28 art px wide and up, 24 tall and up). */
export const ENTERABLE = { w: 28, h: 24 } as const;

export interface PartClump {
  /** The clump's middle, world px, across. */
  readonly cx: number;
  /** Half its width, world px. */
  readonly half: number;
}

/** True for a bush she can walk into: a leafy piece of the size, whose foot cell is not a blocker (`blocked`; painted.ts passes false: a clump parts only while her feet are in its foot band, which a blocked foot keeps her out of). */
export function enterable(w: number, h: number, blocked: boolean): boolean {
  return !blocked && w >= ENTERABLE.w && h >= ENTERABLE.h;
}

/** 0 at the edge of reach, 1 at her middle: smooth (zero slope at both ends), never a step. */
export function ease(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/**
 * Where the push of a clump wants to be: away from her along the across axis, strongest when she is in the clump's middle, zero beyond `half + figHalf` from it.
 * `fx` is her across place, `figHalf` her half width, both in world px. Exactly on the middle the push is 0 (no side to go to), and the sign flips across it.
 */
export function partTarget(clump: PartClump, fx: number, figHalf: number): number {
  const reach = clump.half + figHalf;
  const d = clump.cx - fx;
  const t = 1 - Math.abs(d) / reach;
  if (t <= 0) return 0;
  // the push is full a little off the middle and falls to 0 on it, so a clump does not flip from one side to the other at the middle
  const centre = Math.min(1, Math.abs(d) / (reach * 0.25));
  return Math.sign(d) * MAX_PUSH * ease(t) * ease(centre);
}

/** One step of the ease: the push moves toward its target by the share `dt / PART_EASE_MS` allows (exponential), so it never jumps. */
export function easePush(now: number, target: number, dt: number): number {
  const k = 1 - Math.exp(-Math.max(0, dt) / PART_EASE_MS);
  const next = now + (target - now) * k;
  return Math.abs(next) < 1e-4 ? 0 : next;
}

/**
 * Each clump's middle and half width in world px, from its mask (one byte a pixel, w x h art px): the columns it holds, the sprite's foot at `footX` (its middle across),
 * `art` art px to a world px.
 */
export function clumpSpans(masks: readonly Uint8Array[], w: number, h: number, footX: number, art: number): PartClump[] {
  return masks.map((m) => {
    let lo = w;
    let hi = -1;
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        if (!m[r * w + c]) continue;
        if (c < lo) lo = c;
        if (c > hi) hi = c;
      }
    }
    if (hi < lo) return { cx: footX, half: 0 };
    return { cx: footX + ((lo + hi + 1) / 2 - w / 2) / art, half: (hi - lo + 1) / 2 / art };
  });
}

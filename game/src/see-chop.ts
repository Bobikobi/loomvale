/**
 * The see-through opening in the oak that is being felled. Its crown stands before whoever works close under it and hid the head, the hands and the lifted axe. The oak is a thing of
 * the world and no piece of the painting, so the see-through (painted.ts stepSeeThrough) never reached it. The work itself names the tree here (world.ts `underCrown`): one tree at a time,
 * open from the last step of the walk to the end of the work, so it cannot open and shut within a blow. The tree stays drawn over the figure, its trunk and the rest of its crown whole.
 * Pure, no Phaser.
 */

/** The round over the body's own window: its middle this high over the sole, and its radius, art px on a body of `SEE_LOCAL.figH`. It holds both hands through the whole swing of every race (tools/test/fell-seen.test.ts). */
export const CHOP_ROUND = { up: 48, r: 24 } as const;

/** Half the height of the opening's picture without its soft edge, art px: the body's middle stays the picture's middle, so the mask, the night's light and the figure's window read one place. */
export const chopHalf = (figH: number, k: number): number => (CHOP_ROUND.up - figH / 2 + CHOP_ROUND.r) * k;

/** How much of the tree the round takes at (`dx`, `dy`) from the body's middle, art px and down the screen, on a body `k` times `figH`: 1 inside, falling to 0 over `edge`. */
export function chopRound(dx: number, dy: number, figH: number, k: number, edge: number): number {
  const d = Math.hypot(dx, dy + (CHOP_ROUND.up - figH / 2) * k) - CHOP_ROUND.r * k;
  return d <= 0 ? 1 : d >= edge ? 0 : 1 - d / edge;
}

/** What the opening needs to know of a tree: whether it still stands in the scene, and the picture it wears. */
export interface Crown {
  readonly active: boolean;
  readonly texture: { readonly key: string };
}

/** The one tree that is open, and how far (0 to 1). */
export class ChopOpening<S extends Crown> {
  tree: S | undefined;
  k = 0;
  private key = '';

  /** One frame: `want` is the tree the work names, `by` how far an opening goes in it. Returns the tree whose mask must be taken off now: it fell (it wears another picture), it is gone, another is felled, or it has closed. */
  step(want: S | undefined, by: number): S | undefined {
    const had = this.tree;
    if (had && (!had.active || had.texture.key !== this.key || (want !== undefined && want !== had))) this.tree = undefined;
    if (!this.tree && want?.active) {
      this.tree = want;
      this.key = want.texture.key;
      this.k = 0;
    }
    if (this.tree) {
      this.k = want ? Math.min(1, this.k + by) : Math.max(0, this.k - by);
      if (!want && this.k <= 0) this.tree = undefined;
    }
    return had !== this.tree ? had : undefined;
  }
}

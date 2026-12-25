/**
 * When the see-through window opens (painted.ts stepSeeThrough): only when what stands before the figure hides her. A crown over her legs hides nobody, and thinned there it made
 * her read as standing on the tree; it covers her legs now, as a tree does. The window is for a body the player would lose.
 * One exception: the few pieces cut from the painting along a square side (see-cut-side.ts).
 * Every point sampled on her drawn silhouette is marked by whatever covers it, over all the things before her together, so two crowns that hide half of her each count as one cover.
 * The points are the ones the pieces are tested against already, and the answer is read by the next frame: no second walk over the pieces.
 */

/** She is hidden once this share of her head's points, or of her whole body's, is covered; she is found again when both fall under the lower one, so the window does not flicker at one share. The lower one is the half: a cover of less than
 * half of her never keeps the window open, however hidden she was a step before (at tile 6,12 the crown covers 0.47 of her points and none of her head's). */
export const HIDDEN = { open: 0.55, close: 0.5 } as const;
/** The head and neck: this share of her drawn height, from the top. */
const HEAD = 0.3;

export class HiddenBody {
  /** whether she is hidden, by the last frame settled */
  now = false;
  private marks = new Uint8Array(0);

  /** Point `k` of her silhouette lies under a thing before her. */
  mark(k: number): void {
    if (k >= this.marks.length) {
      const more = new Uint8Array(Math.max(256, k + 1));
      more.set(this.marks);
      this.marks = more;
    }
    this.marks[k] = 1;
  }

  /** Whether point `k` is marked this frame already. */
  marked(k: number): boolean {
    return this.marks[k] === 1;
  }

  /** Reads the frame's marks against her points ([across, height over her soles]), and clears them for the next frame. */
  settle(points: readonly (readonly [number, number])[]): void {
    let top = 0;
    for (const p of points) top = Math.max(top, p[1]);
    let head = 0, headHid = 0, bodyHid = 0;
    for (let k = 0; k < points.length; k++) {
      const hid = this.marks[k] ?? 0;
      bodyHid += hid;
      if (points[k]![1] < top * (1 - HEAD)) continue;
      head++;
      headHid += hid;
    }
    this.marks.fill(0);
    const share = points.length ? Math.max(headHid / head, bodyHid / points.length) : 0;
    this.now = share >= (this.now ? HIDDEN.close : HIDDEN.open);
  }
}

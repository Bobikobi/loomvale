/** What the warm-up needs of the engine's pool of drawing contexts (Phaser's DrawingContextPool). */
export type CtxPool = { setMaxAge(ms: number): void; get(w: number, h: number): { release(): void } };

/** The framebuffers a land will ask for, made ahead one a step (B4c, `PaintedWorld.stepPoolWarm`). */
export class PoolWarm {
  private held: { release(): void }[] = [];

  constructor(
    private readonly pool: CtxPool,
    /** the sizes in the order they are made; two of one size in a row are two framebuffers */
    private readonly sizes: [w: number, h: number][],
  ) {}

  /** Makes one framebuffer; false when none is left. */
  step(): boolean {
    const next = this.sizes.shift();
    if (!next) return false;
    // two requests of one size are two framebuffers: the first is held until the second is made
    this.held.push(this.pool.get(next[0], next[1]));
    const then = this.sizes[0];
    if (this.held.length === 2 || !then || then[0] !== next[0] || then[1] !== next[1]) for (const c of this.held.splice(0)) c.release();
    return true;
  }
}

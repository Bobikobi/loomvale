/** What the warm-up needs of the engine's pool of drawing contexts (Phaser's DrawingContextPool). */
export type CtxPool = { setMaxAge(ms: number): void; get(w: number, h: number): { release(): void } };

type AsksStatus = { readonly FRAMEBUFFER_COMPLETE: number; checkFramebufferStatus(target: number): number };

/**
 * Runs `make` with the engine's question "is this framebuffer whole" answered here and not by the card. The card answers only after it has done all it was sent before, so in the
 * first seconds of a game, behind the land's uploads, one question held the page up to 57 ms. The making itself does not wait.
 */
function unasked<T>(gl: AsksStatus, make: () => T): T {
  const own = Object.getOwnPropertyDescriptor(gl, 'checkFramebufferStatus');
  Object.defineProperty(gl, 'checkFramebufferStatus', { configurable: true, value: () => gl.FRAMEBUFFER_COMPLETE });
  try {
    return make();
  } finally {
    if (own) Object.defineProperty(gl, 'checkFramebufferStatus', own);
    else delete (gl as Partial<AsksStatus>).checkFramebufferStatus;
  }
}

/** The framebuffers a land will ask for, made ahead one a step (B4c, `PaintedWorld.stepPoolWarm`). */
export class PoolWarm {
  private held: { release(): void }[] = [];
  private asked = false;

  constructor(
    private readonly pool: CtxPool,
    /** the sizes in the order they are made; two of one size in a row are two framebuffers */
    private readonly sizes: [w: number, h: number][],
    /** the card, when only the first framebuffer is to ask it whether it is whole: they are all of one make and differ in size alone */
    private readonly gl?: AsksStatus,
  ) {}

  /** Makes one framebuffer; false when none is left. */
  step(): boolean {
    const next = this.sizes.shift();
    if (!next) return false;
    // two requests of one size are two framebuffers: the first is held until the second is made
    const make = () => this.pool.get(next[0], next[1]);
    this.held.push(this.gl && this.asked ? unasked(this.gl, make) : make());
    this.asked = true;
    const then = this.sizes[0];
    if (this.held.length === 2 || !then || then[0] !== next[0] || then[1] !== next[1]) for (const c of this.held.splice(0)) c.release();
    return true;
  }
}

/** What the warm-up needs of the engine's pool of drawing contexts (Phaser's DrawingContextPool). */
export type CtxPool = { setMaxAge(ms: number): void; get(w: number, h: number): { release(): void } };

type AsksStatus = { readonly FRAMEBUFFER_COMPLETE: number; checkFramebufferStatus(target: number): number };

/**
 * The engine's question "is this framebuffer whole", answered here while `trust` is up. The card answers only after it has done all it was sent before, so in the first seconds of a
 * game, behind the land's uploads, one question held the page up to 57 ms. The making itself does not wait. Set on the context once and left there: a property put on and taken off
 * for each framebuffer would change the object's shape under every other call.
 */
class StatusGate {
  trust = false;
  /** the card has said of one framebuffer that it is whole */
  answered = false;

  constructor(gl: AsksStatus) {
    const ask = gl.checkFramebufferStatus;
    gl.checkFramebufferStatus = (target) => {
      if (this.trust) return gl.FRAMEBUFFER_COMPLETE;
      const status = ask.call(gl, target);
      this.answered ||= status === gl.FRAMEBUFFER_COMPLETE;
      return status;
    };
  }
}

/** The framebuffers a land will ask for, made ahead one a step (B4c, `PaintedMount.stepPoolWarm`). */
export class PoolWarm {
  private held: { release(): void }[] = [];
  private readonly gate?: StatusGate;

  constructor(
    private readonly pool: CtxPool,
    /** the sizes in the order they are made; two of one size in a row are two framebuffers */
    private readonly sizes: [w: number, h: number][],
    /** the card, when only the first framebuffer is to ask it whether it is whole: they are all of one make and differ in size alone */
    gl?: AsksStatus,
  ) {
    if (gl) this.gate = new StatusGate(gl);
  }

  /** Makes one framebuffer; false when none is left. */
  step(): boolean {
    const next = this.sizes.shift();
    if (!next) return false;
    // two requests of one size are two framebuffers: the first is held until the second is made
    // until the card has answered for one the question stands: the first request may find a spare in the pool, which asks nothing
    if (this.gate) this.gate.trust = this.gate.answered;
    try {
      this.held.push(this.pool.get(next[0], next[1]));
    } finally {
      if (this.gate) this.gate.trust = false;
    }
    const then = this.sizes[0];
    if (this.held.length === 2 || !then || then[0] !== next[0] || then[1] !== next[1]) for (const c of this.held.splice(0)) c.release();
    return true;
  }
}

/**
 * How long the grass's worker has said nothing, counted in seconds the main thread was free. A page still making its shaders holds the main thread for many seconds (a minute and more without a GPU), and
 * a worker's script loads through that thread: its silence is not the worker's then. The caller ticks once a second; a stretch the thread was held for is one tick, however long.
 */
export class GrassSilence {
  private free = 0;
  private last = 0;
  private since = 0;
  private held = 0;

  /** `limit`: the free seconds of silence that count as no answer. */
  constructor(private readonly limit: number) {}

  /** The worker was asked or spoke, at `now` (ms). Gives the silence that ends here and how much of it the main thread was held, ms. */
  word(now: number): { silent: number; held: number } {
    const out = { silent: now - this.since, held: this.held + Math.max(0, now - this.last - 1000) };
    this.free = 0;
    this.held = 0;
    this.since = now;
    this.last = now;
    return out;
  }

  /** A second has gone by; true on the one tick the silence reaches the limit. */
  tick(now: number): boolean {
    this.held += Math.max(0, now - this.last - 1000);
    this.last = now;
    return ++this.free === this.limit;
  }
}

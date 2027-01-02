/**
 * The painted land's pictures fetched from the moment its scene file is read, before the game boots (V5b): they used to wait in the boot loader's queue behind every kit
 * sprite, so their first byte came at 8.5 s on a phone's Fast 4G. A few at a time, so the kit's small files keep the rest of the connections; each is decoded as it lands.
 * The boot scene skips these keys in its loader and adds the decoded pictures as textures before the world starts.
 */

export interface EarlyPort<B, I> {
  fetch(url: string): Promise<B>;
  decode(blob: B, key: string): Promise<I>;
}

/** how many pictures are fetched at once: a phone keeps six connections to one host on HTTP/1.1, and the kit's many small files take the rest */
export const EARLY_AT_ONCE = 2;

export class EarlyImages<B, I> {
  private readonly done = new Map<string, Promise<I>>();
  /** the keys whose fetch or decode failed, with their file: the next `get` asks for it again */
  private readonly failed = new Map<string, string>();
  private readonly queue: { key: string; url: string; resolve: (i: I) => void; reject: (e: unknown) => void }[] = [];
  /** what each picture asked for is a part of */
  private readonly unit = new Map<string, string>();
  private running = 0;
  constructor(
    private readonly port: EarlyPort<B, I>,
    private readonly atOnce = EARLY_AT_ONCE,
  ) {}

  /** Queues the pictures in the order given (what the first frame needs first). `of`: what the picture is a part of; one part come for brings the others along (`get`). */
  want(items: readonly { key: string; url: string; of?: string }[]): void {
    for (const { key, url, of } of items) {
      if (this.done.has(key)) continue;
      if (of !== undefined) this.unit.set(key, of);
      this.done.set(
        key,
        new Promise<I>((resolve, reject) => {
          this.queue.push({ key, url, resolve, reject });
        }),
      );
    }
    this.pump();
  }

  has(key: string): boolean {
    return this.done.has(key);
  }

  keys(): string[] {
    return [...this.done.keys()];
  }

  /**
   * The decoded picture of a key asked for, or undefined if it was never asked. Where it is a part of a unit, whatever of that unit still waits goes to the front: the land's stream asks here
   * for what she stands in and walks toward, and the last it asked for is where she is now, not what the start or the title's view was thought to need.
   * One that failed is fetched again here, or the first failure would stand for good (public #1672).
   */
  get(key: string): Promise<I> | undefined {
    const url = this.failed.get(key);
    if (url !== undefined) {
      this.failed.delete(key);
      this.done.delete(key);
      this.want([{ key, url, of: this.unit.get(key) }]);
    }
    const of = this.unit.get(key);
    if (of !== undefined) this.queue.sort((a, b) => Number(this.unit.get(b.key) === of) - Number(this.unit.get(a.key) === of));
    return this.done.get(key);
  }

  private pump(): void {
    while (this.running < this.atOnce && this.queue.length) {
      const job = this.queue.shift()!;
      this.running++;
      this.port
        .fetch(job.url)
        .then((b) => this.port.decode(b, job.key))
        .then(job.resolve, (e: unknown) => {
          this.failed.set(job.key, job.url);
          job.reject(e);
        })
        .finally(() => {
          this.running--;
          this.pump();
        });
    }
  }
}

/** The browser's port: a fetch at high priority, decoded off the main thread by the image element. */
export const BROWSER_EARLY = {
  async fetch(url: string) {
    const res = await fetch(url, { priority: 'high' } as RequestInit);
    if (!res.ok) throw new Error(`early fetch: ${url} answered ${res.status}`);
    return res.blob();
  },
  async decode(blob: Blob) {
    const img = new Image();
    const src = URL.createObjectURL(blob);
    img.src = src;
    try {
      await img.decode();
    } finally {
      // the decoded picture stays with the element; the blob's address is no longer needed
      URL.revokeObjectURL(src);
    }
    return img;
  },
};

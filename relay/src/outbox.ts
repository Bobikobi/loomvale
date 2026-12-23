/**
 * The relay's side of the calls to the API. A call is put here and sent later: the tick never waits. One call at a
 * time for an account, so its `connect`, `moves` and `disconnect` arrive in order. The queue is bounded: when it is
 * full the oldest batch of moves goes. A connect or a disconnect says where an account stands now, so of those only
 * the latest one waits for each account, and the API must take either of them twice or without its other half.
 */

export interface MoveReport {
  at: [number, number];
  /** the relay's clock, milliseconds */
  ms: number;
  gait: number;
}

export interface Api {
  connect(account: string): Promise<void>;
  disconnect(account: string): Promise<void>;
  moves(account: string, moves: MoveReport[]): Promise<void>;
}

type Call = { account: string; run: () => Promise<void>; droppable: boolean };

export class Outbox {
  private queue: Call[] = [];
  private busy = new Set<string>();
  dropped = 0;
  failed = 0;

  constructor(private max = 4000, private parallel = 8) {}

  get size(): number {
    return this.queue.length;
  }

  push(account: string, run: () => Promise<void>, droppable: boolean): void {
    if (!droppable) {
      const stale = this.queue.findIndex((call) => !call.droppable && call.account === account);
      if (stale >= 0) this.queue.splice(stale, 1);
    }
    if (this.queue.length >= this.max) {
      const old = this.queue.findIndex((call) => call.droppable);
      // nothing to drop: then it holds connects and disconnects alone, at most one an account
      if (old >= 0) {
        this.queue.splice(old, 1);
        this.dropped++;
      }
    }
    this.queue.push({ account, run, droppable });
    queueMicrotask(() => this.pump());
  }

  private pump(): void {
    for (let i = 0; i < this.queue.length && this.busy.size < this.parallel; i++) {
      const call = this.queue[i]!;
      if (this.busy.has(call.account)) continue;
      this.queue.splice(i--, 1);
      this.busy.add(call.account);
      call
        .run()
        .catch(() => {
          this.failed++;
        })
        .finally(() => {
          this.busy.delete(call.account);
          this.pump();
        });
    }
  }
}

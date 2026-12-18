/**
 * The world's loose objects: what is not a piece of the painting (speed-sweep item 4, the plan's "one registry fed by add and remove events").
 *
 * The painted page asks two things of the scene's whole display list every frame: `hideAir` (which top-level objects wear an effect's or a sense's
 * texture, to hide them) and `stepStrips` (which sprites are actors, to ask the walls' strips). The list holds some two thousand children, nearly all of them
 * the painting's own pieces, which both loops skip after reading each one's texture key. The pieces do not change into actors, so the answer is kept: every object the
 * scene adds is classified once by its key (`isPiece`), the loose ones go in a set, and the two loops walk that set (a few hundred) instead. A loose object is still
 * judged by its key of this frame, so an actor that changes its sheet is read as before.
 *
 * Kept honest by three things: a count of everything added minus everything removed that must equal the display list's length (a miss, such as a direct write to the list, rebuilds the
 * set at once and is counted in `resyncs`); `check()` (hold `registrycheck`) compares the set with a full walk every frame; and `hold=noregistry` walks the whole list as before.
 */

interface Events {
  on(e: string, fn: (...a: never[]) => void): unknown;
  off(e: string, fn: (...a: never[]) => void): unknown;
}
export interface LooseWorld {
  events: Events;
  children: { list: unknown[] };
}

/** the rigs' reading (`window.__registry`): the loose set's size, the whole list's size, rebuilds, and what `check()` found */
export interface LooseStats {
  loose: number;
  total: number;
  resyncs: number;
  checks: number;
  /** objects a full walk found loose that the set lacked, or the set held that the scene no longer lists (cumulative) */
  mismatch: number;
  bad: string[];
  /** the set's keys by count, most first (digits as #): what the loose objects are, for a rig to read */
  look?: () => [string, number][];
}

export const LOOSE_STATS: LooseStats = ((globalThis as unknown as { __registry?: LooseStats }).__registry = { loose: 0, total: 0, resyncs: 0, checks: 0, mismatch: 0, bad: [] });

/** how many calls of `items` between two prunings of the set (two a frame: about every 16 frames) */
const PRUNE_EVERY = 32;

const keyOf = (o: unknown): string => (o as { texture?: { key?: string } } | null)?.texture?.key ?? '';

export class LooseList {
  private readonly set = new Set<object>();
  private total = 0;
  private calls = 0;
  private readonly onAdd = (o: unknown): void => {
    this.total++;
    if (o && !this.isPiece(keyOf(o))) this.set.add(o as object);
  };
  private readonly onRemove = (o: unknown): void => {
    this.total--;
    if (o) this.set.delete(o as object);
  };

  constructor(
    private readonly world: LooseWorld,
    /** whether a texture key is a piece of the painting, which is never an actor and never cut (painted.ts PIECE_KEY) */
    private readonly isPiece: (key: string) => boolean,
  ) {
    this.fill();
    LOOSE_STATS.look = () => {
      const h = new Map<string, number>();
      for (const o of this.set) {
        const k = (keyOf(o) || `<${(o as { type?: string }).type ?? '?'}>`).replace(/[0-9]+/g, '#').slice(0, 48);
        h.set(k, (h.get(k) ?? 0) + 1);
      }
      return [...h].sort((a, b) => b[1] - a[1]).slice(0, 20);
    };
    world.events.on('addedtoscene', this.onAdd);
    world.events.on('removedfromscene', this.onRemove);
  }

  /** Stops listening (the scene is built again). */
  detach(): void {
    this.world.events.off('addedtoscene', this.onAdd);
    this.world.events.off('removedfromscene', this.onRemove);
    this.set.clear();
  }

  private fill(): void {
    const list = this.world.children.list;
    this.set.clear();
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (o && !this.isPiece(keyOf(o))) this.set.add(o as object);
    }
    this.total = list.length;
  }

  /**
   * The loose objects now. A count that disagrees with the display list means an add or a remove went unheard: the set is made again, and counted. A piece of the painting is
   * often added under a placeholder key (the unit's own texture comes with its stream) and so is listed at first: every `PRUNE_EVERY` calls the ones whose key is now a piece's are
   * dropped (a piece does not turn into an actor again; `check` would see it if one did).
   */
  items(): Iterable<object> {
    if (this.total !== this.world.children.list.length) {
      this.fill();
      LOOSE_STATS.resyncs++;
    }
    if (++this.calls % PRUNE_EVERY === 0) {
      for (const o of this.set) if (this.isPiece(keyOf(o))) this.set.delete(o);
    }
    LOOSE_STATS.loose = this.set.size;
    LOOSE_STATS.total = this.total;
    return this.set;
  }

  /** Compares the set with a full walk of the list (an object whose key is not a piece's must be in the set; nothing may be in the set that the list lacks); returns the mismatches of this call. */
  check(): number {
    const list = this.world.children.list;
    let bad = 0;
    const note = (what: string, o: unknown): void => {
      bad++;
      if (LOOSE_STATS.bad.length < 8) LOOSE_STATS.bad.push(`${what} ${keyOf(o) || (o as { type?: string } | null)?.type || '?'}`);
    };
    const listed = new Set<unknown>(list);
    for (const o of list) if (o && !this.isPiece(keyOf(o)) && !this.set.has(o as object)) note('missing', o);
    for (const o of this.set) if (!listed.has(o)) note('stale', o);
    LOOSE_STATS.checks++;
    LOOSE_STATS.mismatch += bad;
    return bad;
  }
}

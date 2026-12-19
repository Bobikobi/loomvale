/**
 * The bag as a grid (DECISIONS.md, 2026-12-09, small cells 2026-12-19): each thing takes cells by its footprint, and only things that
 * fit in 2 x 2 small cells stack (`stacks`). Pure and integer-only; the kernel's replay and the client's drawing both read it.
 *
 * `player.bag` stays the counts. The layout (`player.layout`) says where each unit sits, and it is always
 * DERIVED from the counts: `reconcile` keeps every entry that is still true, takes a loss from the last entry of
 * its kind, and puts every gain at the first free spot (rows top to bottom, cells left to right). A unit that finds
 * no spot is reported as unplaced and is never thrown away: an old save that holds more than its grid fits keeps
 * what it has and takes nothing new until there is room.
 */

/** A cell on the grid, `[column, row]`, counted from the top left. */
export type Spot = readonly [number, number];

/** A footprint in cells, `[columns, rows]`. */
export type Size = readonly [number, number];

/** `n` units of one kind at a spot (the top left cell of the footprint). A thing that does not stack is always one unit. */
export interface LayoutEntry {
  item: string;
  at: [number, number];
  n: number;
}

export interface GridInput {
  /** the grid: columns and rows */
  grid: Size;
  /** how many of one stacking kind share a footprint */
  stack: number;
  /** the footprint of an item id (`DEFAULT_ITEM_SIZE` for an id with none) */
  sizeOf: (item: string) => Size;
  /** the units that need a cell: what is in the bag less what is on the body */
  loose: Readonly<Record<string, number>>;
  /** what the player has arranged so far; absent in a save from before the grid */
  layout?: readonly LayoutEntry[] | undefined;
}

export interface GridResult {
  layout: LayoutEntry[];
  /** units that found no spot, by item id (empty on a bag that fits) */
  unplaced: Record<string, number>;
}

/**
 * The footprint of a thing whose content names none: 2 x 2 small cells, the room one cell had before the grid was halved (DECISIONS.md,
 * 2026-12-19). The one place the default lives; `itemSize` reads it.
 */
export const DEFAULT_ITEM_SIZE: Size = [2, 2];

/** The largest footprint that still stacks: what fits in 2 x 2 small cells, the same set of things that were one cell before the halving. */
export const STACK_FOOTPRINT: Size = [2, 2];

/** Whether things with this footprint stack, `stack` of them to one footprint. The one test every rule of the bag asks (DECISIONS.md, 2026-12-19). */
export function stacks(size: Size): boolean {
  return size[0] <= STACK_FOOTPRINT[0] && size[1] <= STACK_FOOTPRINT[1];
}

/** A layout with every spot multiplied by `k`: the old bag's things at their old top left corners on the finer grid (kernel 0.53.0). */
export function scaleLayout(layout: readonly LayoutEntry[], k: number): LayoutEntry[] {
  return layout.map((e) => ({ item: e.item, at: [e.at[0] * k, e.at[1] * k], n: e.n }));
}

/** The cells a footprint at a spot covers sit inside the grid. */
export function inside(grid: Size, at: Spot, size: Size): boolean {
  return Number.isSafeInteger(at[0]) && Number.isSafeInteger(at[1]) && at[0] >= 0 && at[1] >= 0 && at[0] + size[0] <= grid[0] && at[1] + size[1] <= grid[1];
}

class Occupancy {
  readonly cells: Uint8Array;
  constructor(readonly grid: Size) {
    this.cells = new Uint8Array(grid[0] * grid[1]);
  }
  free(at: Spot, size: Size): boolean {
    if (!inside(this.grid, at, size)) return false;
    for (let y = at[1]; y < at[1] + size[1]; y++) for (let x = at[0]; x < at[0] + size[0]; x++) if (this.cells[y * this.grid[0] + x]) return false;
    return true;
  }
  take(at: Spot, size: Size): void {
    for (let y = at[1]; y < at[1] + size[1]; y++) for (let x = at[0]; x < at[0] + size[0]; x++) this.cells[y * this.grid[0] + x] = 1;
  }
  /** The first spot, rows top to bottom and cells left to right, where the footprint fits. */
  first(size: Size): [number, number] | undefined {
    for (let y = 0; y + size[1] <= this.grid[1]; y++) for (let x = 0; x + size[0] <= this.grid[0]; x++) if (this.free([x, y], size)) return [x, y];
    return undefined;
  }
}

/** The order things are placed in when several need a spot at once: the largest area first, then the taller, then by item id. */
function bySize(sizeOf: (item: string) => Size, a: string, b: string): number {
  const sa = sizeOf(a);
  const sb = sizeOf(b);
  return sb[0] * sb[1] - sa[0] * sa[1] || sb[1] - sa[1] || (a < b ? -1 : a > b ? 1 : 0);
}

/** The cells the entries cover: a stack covers its footprint once, whatever its count. */
export function cellsUsed(layout: readonly LayoutEntry[], sizeOf: (item: string) => Size): number {
  return layout.reduce((n, e) => n + sizeOf(e.item)[0] * sizeOf(e.item)[1], 0);
}

/**
 * The layout the counts need. Entries of the stored layout stay where they are while they are true: a known
 * item, a spot inside the grid that no earlier entry covers, a count within the stack. Everything else, and every
 * gain, goes to the first free spot in a fixed order (the largest first, then by item id), so the same state always gives the same layout.
 * When that leaves units with no spot but a full repack (`sortGrid`) would give them one, the bag settles itself into the repack:
 * a thing is refused only when it cannot fit at all, never because of where the earlier things happen to lie.
 */
export function reconcile(input: GridInput): GridResult {
  const kept = place(input);
  if (unplacedCount(kept) === 0) return kept;
  const packed = sortGrid(input);
  return unplacedCount(packed) < unplacedCount(kept) ? packed : kept;
}

function place(input: GridInput): GridResult {
  const { grid, stack, sizeOf, loose } = input;
  const cap = Math.max(1, stack);
  const occ = new Occupancy(grid);
  const kept: LayoutEntry[] = [];
  const have: Record<string, number> = {};
  for (const e of input.layout ?? []) {
    const want = loose[e.item] ?? 0;
    if (want <= 0 || !Number.isSafeInteger(e.n) || e.n < 1 || !Array.isArray(e.at)) continue;
    const size = sizeOf(e.item);
    // a loss comes off the last entry of its kind: an entry stops at what is still wanted
    const n = Math.min(stacks(size) ? Math.min(e.n, cap) : 1, want - (have[e.item] ?? 0));
    if (n < 1 || !occ.free(e.at, size)) continue;
    occ.take(e.at, size);
    kept.push({ item: e.item, at: [e.at[0], e.at[1]], n });
    have[e.item] = (have[e.item] ?? 0) + n;
  }
  const unplaced: Record<string, number> = {};
  for (const item of Object.keys(loose).sort((x, y) => bySize(sizeOf, x, y))) {
    let need = (loose[item] ?? 0) - (have[item] ?? 0);
    if (need <= 0) continue;
    const size = sizeOf(item);
    if (stacks(size)) {
      // first the stacks of its own that have room, in layout order
      for (const e of kept) {
        if (need <= 0) break;
        if (e.item !== item || e.n >= cap) continue;
        const add = Math.min(need, cap - e.n);
        e.n += add;
        need -= add;
      }
    }
    while (need > 0) {
      const at = occ.first(size);
      if (at === undefined) {
        unplaced[item] = need;
        break;
      }
      const n = stacks(size) ? Math.min(need, cap) : 1;
      occ.take(at, size);
      kept.push({ item, at, n });
      need -= n;
    }
  }
  return { layout: kept, unplaced };
}

/** How many units found no spot, in all. */
export function unplacedCount(r: GridResult): number {
  return Object.values(r.unplaced).reduce((n, v) => n + v, 0);
}

/**
 * Repack from nothing: the largest area first, then the taller, then by item id, each at the first free spot; a
 * stack of a cell is filled to the stack size before another is begun. The same counts always give the same layout.
 */
export function sortGrid(input: Omit<GridInput, 'layout'>): GridResult {
  const order = Object.keys(input.loose)
    .filter((id) => (input.loose[id] ?? 0) > 0)
    .sort((a, b) => bySize(input.sizeOf, a, b));
  const occ = new Occupancy(input.grid);
  const layout: LayoutEntry[] = [];
  const unplaced: Record<string, number> = {};
  const cap = Math.max(1, input.stack);
  for (const item of order) {
    let need = input.loose[item] ?? 0;
    const size = input.sizeOf(item);
    while (need > 0) {
      const at = occ.first(size);
      if (at === undefined) {
        unplaced[item] = need;
        break;
      }
      const n = stacks(size) ? Math.min(need, cap) : 1;
      occ.take(at, size);
      layout.push({ item, at, n });
      need -= n;
    }
  }
  return { layout, unplaced };
}

/** The entry that covers a cell. */
export function entryAt(layout: readonly LayoutEntry[], sizeOf: (item: string) => Size, cell: Spot): LayoutEntry | undefined {
  return layout.find((e) => {
    const s = sizeOf(e.item);
    return cell[0] >= e.at[0] && cell[0] < e.at[0] + s[0] && cell[1] >= e.at[1] && cell[1] < e.at[1] + s[1];
  });
}

/**
 * Move one entry so its top left cell lands on `to`. Refuses (a string) a cell off the grid, a spot another entry
 * covers, and nothing at `from`. Dropped on a stack of its own kind at its first cell, a thing that stacks merges
 * into it up to the stack size and the rest stays where it was.
 */
export function arrangeEntry(
  input: Pick<GridInput, 'grid' | 'stack' | 'sizeOf'> & { layout: readonly LayoutEntry[] },
  from: Spot,
  to: Spot,
): { layout: LayoutEntry[] } | { refused: string } {
  const { grid, sizeOf } = input;
  const cap = Math.max(1, input.stack);
  const layout = input.layout.map((e) => ({ item: e.item, at: [e.at[0], e.at[1]] as [number, number], n: e.n }));
  const moving = entryAt(layout, sizeOf, from);
  if (!moving) return { refused: 'There is nothing there to move.' };
  const size = sizeOf(moving.item);
  if (!inside(grid, to, size)) return { refused: 'That spot is off the bag.' };
  const rest = layout.filter((e) => e !== moving);
  const occ = new Occupancy(grid);
  for (const e of rest) occ.take(e.at, sizeOf(e.item));
  if (occ.free(to, size)) {
    moving.at = [to[0], to[1]];
    return { layout };
  }
  const target = stacks(size) ? rest.find((e) => e.item === moving.item && e.at[0] === to[0] && e.at[1] === to[1]) : undefined;
  if (target) {
    const move = Math.min(moving.n, cap - target.n);
    if (move < 1) return { refused: 'That stack is full.' };
    target.n += move;
    moving.n -= move;
    return { layout: layout.filter((e) => e.n > 0) };
  }
  return { refused: 'Something is already there.' };
}

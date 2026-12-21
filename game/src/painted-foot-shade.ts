/** What a piece of the painting gives the foot shade: its foot, its left edge and its size, in art px. */
export interface FootPiece {
  x0: number;
  fx: number;
  fy: number;
  w: number;
  h: number;
}

/**
 * Which pieces' feet stand in another piece's shadow, the standard's rule: a piece's silhouette laid down by the hour's shear, a foot shaded where it is solid. The feet never move, so they are
 * sorted by column once and each shadow asks only the feet its own columns hold: on the valley that is a small share of the 653 x 653 pairs a game minute cost (DECISIONS 2026-12-19).
 */
export class FootShade {
  /** the pieces by their foot's column */
  private readonly order: Int32Array;
  private readonly column: Float64Array;
  private readonly out: Uint8Array;
  /** the pairs the last call looked at: the counter of the cost */
  pairs = 0;

  constructor(private readonly pieces: readonly FootPiece[]) {
    this.order = Int32Array.from(pieces.keys()).sort((a, b) => pieces[a]!.fx - pieces[b]!.fx);
    this.column = Float64Array.from(this.order, (i) => pieces[i]!.fx);
    this.out = new Uint8Array(pieces.length);
  }

  /** 1 for every foot in shade at the hour's shear, 0 for the rest. `mass` pieces neither shade nor are shaded; `solid` reads piece j's silhouette at a row and a column. The array is this object's own, written over by the next call. */
  at(l: { sq: number; sl: number }, mass: readonly boolean[], solid: (j: number, row: number, col: number) => boolean): Uint8Array {
    const { pieces, order, column, out } = this;
    out.fill(0);
    this.pairs = 0;
    for (let j = 0; j < pieces.length; j++) {
      if (mass[j]) continue;
      const q = pieces[j]!;
      const sh = Math.max(1, Math.trunc(q.h * l.sq));
      const run = Math.trunc(sh * l.sl * 1.9);
      const py = q.fy - sh + 1 + Math.trunc(q.h * 0.03);
      const end = q.x0 + q.w + run + 2;
      for (let k = this.from(q.x0); k < order.length && column[k]! < end; k++) {
        const i = order[k]!;
        this.pairs++;
        if (i === j || out[i] || mass[i]) continue;
        const o = pieces[i]!;
        const yy = o.fy - py;
        if (yy < 0 || yy >= sh) continue;
        const sx = Math.floor(o.fx - q.x0 + (run * yy) / sh - run);
        const sy = Math.floor((yy * q.h) / sh);
        if (sx < 0 || sx >= q.w || sy < 0 || sy >= q.h) continue;
        if (solid(j, sy, sx)) out[i] = 1;
      }
    }
    return out;
  }

  /** The first place in the sorted feet at or right of a column. */
  private from(x: number): number {
    let lo = 0;
    let hi = this.column.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.column[mid]! < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
}

/** One value kept for as long as everything it was made from is the same. */
export class Kept<T> {
  private key?: readonly unknown[];
  private value?: T;

  get(key: readonly unknown[], make: () => T): T {
    const was = this.key;
    if (was && was.length === key.length && key.every((k, i) => Object.is(k, was[i]))) return this.value as T;
    this.value = make();
    this.key = key;
    return this.value;
  }
}

/**
 * Things that stand still, listed by the square of the land they lie in: what a question about one point reads instead of walking every piece of a land (653 pieces and 21 trees
 * in the valley: 3 to a square in the middle, 26 in the fullest). Numbers only: who asks knows what its numbers name. Asking makes nothing.
 */
const SQUARE = 32; // world px, two tiles

const NONE: readonly number[] = [];

export class PlaceGrid {
  private readonly squares = new Map<number, number[]>();
  size = 0;

  /** Thing `id` may have a pixel anywhere in the box [left, top, right, bottom] (world px, ends included). */
  add(id: number, box: readonly [number, number, number, number]): void {
    this.size++;
    for (let y = Math.floor(box[1] / SQUARE); y <= Math.floor(box[3] / SQUARE); y++) {
      for (let x = Math.floor(box[0] / SQUARE); x <= Math.floor(box[2] / SQUARE); x++) {
        const k = keyOf(x, y);
        const list = this.squares.get(k);
        if (list) list.push(id); else this.squares.set(k, [id]);
      }
    }
  }

  /** The things whose box reaches the square of this point, in the order they were added. The list is the grid's own: read, never kept or changed. */
  at(x: number, y: number): readonly number[] {
    return this.squares.get(keyOf(Math.floor(x / SQUARE), Math.floor(y / SQUARE))) ?? NONE;
  }
}

/** A square's number: a land may start left of or above the world's corner, so both are shifted to stay above 0. */
function keyOf(x: number, y: number): number {
  return (y + 32768) * 65536 + (x + 32768);
}

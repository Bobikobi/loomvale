/**
 * What counts as standing near a body for its covers (world.ts coversOf): the things whose feet are in front of hers (a few tiles at most, nothing the land draws is taller) and not
 * far to the side (with two tiles for her to go). One test, read by the scan of the scene's list (world.ts scanNear).
 */
import { T } from './config';

/** Whether a thing whose feet stand at (`atX`, `atY`) is near a body at (`px`, `py`). */
export function nearBy(atX: number, atY: number, px: number, py: number): boolean {
  return Math.abs(atX - px) <= 6 * T && atY >= py - 3 * T && atY <= py + 7 * T;
}

const ROW = 4 * T;
const ROWS = 64;
export const COVER_NEAR_LIMIT = 8192;

/** One gather's near anchors, by row. A query merges its rows in display-list order and checks the original near bounds. */
export class CoverNearIndex {
  private readonly rows = new Int32Array(ROWS);
  private readonly links = new Int32Array(COVER_NEAR_LIMIT);
  private readonly x = new Float64Array(COVER_NEAR_LIMIT);
  private readonly y = new Float64Array(COVER_NEAR_LIMIT);
  private readonly query = new Int32Array(4);
  private count = 0;

  reset(): void {
    this.rows.fill(-1);
  }

  /** Insert in reverse display-list order. */
  add(i: number, x: number, y: number): void {
    const row = Math.floor(y / ROW) & (ROWS - 1);
    this.x[i] = x;
    this.y[i] = y;
    this.links[i] = this.rows[row]!;
    this.rows[row] = i;
  }

  seek(y: number): void {
    const top = Math.floor((y - 3 * T) / ROW);
    const bottom = Math.floor((y + 7 * T) / ROW);
    this.count = bottom - top + 1;
    for (let i = 0; i < this.count; i++) this.query[i] = this.rows[(top + i) & (ROWS - 1)]!;
  }

  next(): number {
    let first = -1;
    let row = 0;
    for (let i = 0; i < this.count; i++) {
      const at = this.query[i]!;
      if (at >= 0 && (first < 0 || at < first)) {
        first = at;
        row = i;
      }
    }
    if (first >= 0) this.query[row] = this.links[first]!;
    return first;
  }

  near(i: number, x: number, y: number): boolean {
    return nearBy(this.x[i]!, this.y[i]!, x, y);
  }
}

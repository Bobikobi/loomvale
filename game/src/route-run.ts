/**
 * How long a straight walk really is. A tile check (`world.canWalk` per tile) says a column is open; the game's body is a 28 x 16 box that
 * stops on a trunk's or a prop's foot circle (`trunkDiscsOf`, `kitFeetOf`), so the same column can leave far fewer tiles. A recording rig that
 * picked its route by the tile check promised 21 to 23 tiles for a walk where the feet left 13 (15.12).
 *
 * `walkRun` walks the real `Walker` with one held direction over the same open tiles and the same discs the game uses, and counts the tiles it
 * crosses before it stops. The box, the tile size and the stop come from `walking.ts`. The time a tile takes is the one number copied: the empty-handed
 * (light) step of 364 ms, `load.light_step_ms` in `content/core/params.json`, pinned to it by `route-run.test.ts` (not `STEP_MS` of `config.ts`, 406, the
 * steady load: a walk with nothing in the hands is the light one). A run under a load passes `stepMs`.
 */
import { ART_PX, Walker, type Disc, type Open } from './walking';

/** The time a tile takes empty-handed, ms: `load.light_step_ms` of `content/core/params.json` (a test holds the two equal). */
export const LIGHT_STEP_MS = 364;

/** A tile and the held direction (a unit step, eight ways). */
export type Tile2 = readonly [number, number];

/** The tiles a tile check counts from `from` along `dir`, up to `cap`: every tile `open` says yes to, in a row. */
export function tileRun(from: Tile2, dir: Tile2, open: Open, cap = 64): number {
  let n = 0;
  for (let i = 1; i <= cap; i++) {
    const tx = from[0] + dir[0] * i;
    const ty = from[1] + dir[1] * i;
    if (!open(tx, ty, [tx - dir[0], ty - dir[1]])) break;
    n++;
  }
  return n;
}

/**
 * The tiles a body walks from the middle of `from`, holding `dir`, before it stops (no ground gained over `still` frames) or `cap` tiles are
 * behind it. `frameMs` and `stepMs` are the frame and the time a tile takes, as `Walker.frame` takes them.
 */
export function walkRun(from: Tile2, dir: Tile2, open: Open, discs: readonly Disc[] = [], opts: { cap?: number; frameMs?: number; stepMs?: number; still?: number } = {}): number {
  const { cap = 64, frameMs = 16, stepMs = LIGHT_STEP_MS, still = 30 } = opts;
  const w = new Walker();
  w.place(from);
  const reach = (): number => Math.max(Math.abs(Math.floor(w.x / ART_PX) - from[0]), Math.abs(Math.floor(w.y / ART_PX) - from[1]));
  let best = 0;
  let idle = 0;
  let px = w.x;
  let py = w.y;
  for (let f = 0; f < 200_000 && best < cap && idle < still; f++) {
    w.frame(dir, frameMs, stepMs, open, discs);
    best = Math.max(best, reach());
    idle = Math.hypot(w.x - px, w.y - py) < 0.05 ? idle + 1 : 0;
    px = w.x;
    py = w.y;
  }
  return Math.min(best, cap);
}

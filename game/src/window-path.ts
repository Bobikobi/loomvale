/**
 * Where the window on the town looks (window.ts): a slow round between two sides of the town, in map tiles, `x` and `y` the view's middle. Pure, so a test holds the narrow one
 * inside the one unit of the painting it is meant to stay in. The numbers are a proposal, not a pick.
 */
export interface WindowPath {
  /** the middle of the drift */
  x: number;
  y: number;
  /** how far it goes to each side */
  dx: number;
  dy: number;
  /** ms of one round */
  round: number;
}

/**
 * Where the painting's second unit begins to show, map tiles: its rectangle starts at 21, but a piece of it reaches over the seam from 19.97 (scene.json, `reach`), and the stream
 * fetches a unit whose reach is in view, about 5.6 MB more.
 */
export const UNIT_END = 19.9;
/** The painted land's first row, map tiles: over it lies nothing. */
const LAND_TOP = 1;
/** How far the narrow round rises and dips, tiles. */
const RISE = 0.45;
/** The west end of the narrow round, the view's middle: the elder by the wall. */
const WEST = 14.2;
/** The least the narrow round goes to and fro, tiles: a wider window starts further west for it. */
const LEAST = 2.4;

/**
 * A phone held upright (about 6 x 3 tiles in view): from the elder by the wall, along the houses' fronts, to the fire bowl of the square and back. `tiles` and `high`
 * are the camera's view (a screen of an odd pixel ratio sees more tiles in the same CSS width), so that no phone looks past the one unit.
 */
export function narrow(tiles: number, high: number): WindowPath {
  const east = UNIT_END - tiles / 2;
  const west = Math.min(WEST, east - LEAST);
  return { x: (west + east) / 2, y: Math.max(3.05, LAND_TOP + high / 2 + RISE), dx: (east - west) / 2, dy: RISE, round: 60_000 };
}
/** A wide window (about 13 x 4.5 tiles): the whole square, from the elder's wall to the town's east door. */
export const WIDE: WindowPath = { x: 18.9, y: 3.6, dx: 1.6, dy: 0.3, round: 60_000 };
/** CSS px from which the window is wide: where the home page's own window grows. */
export const WIDE_FROM = 600;

export const pathFor = (cssWidth: number, tiles: number, high: number): WindowPath => (cssWidth >= WIDE_FROM ? WIDE : narrow(tiles, high));

export function pathAt(p: WindowPath, ms: number): { x: number; y: number } {
  const a = (ms / p.round) * 2 * Math.PI;
  return { x: p.x - Math.cos(a) * p.dx, y: p.y - Math.sin(a) * p.dy };
}

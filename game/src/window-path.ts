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

/** Tiles are 64 CSS px in the window (one art pixel a CSS pixel, the phone camera at this height). */
const TILE_PX = 64;
/** Where the painting's north-west unit ends, map tiles: a view past it asks for a second unit, about 5.6 MB more. */
const UNIT_END = 21;
/** The west end of the narrow round, the view's middle: the elder by the wall. */
const WEST = 14.2;

/**
 * A phone held upright (about 6 x 3 tiles in view): from the elder by the wall, along the houses' fronts, to the fire bowl of the square and back. The wider the window, the shorter
 * the round, so that no phone looks past the one unit.
 */
export function narrow(cssWidth: number): WindowPath {
  const east = UNIT_END - cssWidth / TILE_PX / 2;
  return { x: (WEST + east) / 2, y: 3.05, dx: (east - WEST) / 2, dy: 0.45, round: 60_000 };
}
/** A wide window (about 13 x 4.5 tiles): the whole square, from the elder's wall to the town's east door. */
export const WIDE: WindowPath = { x: 18.9, y: 3.6, dx: 1.6, dy: 0.3, round: 60_000 };
/** CSS px from which the window is wide: where the home page's own window grows. */
export const WIDE_FROM = 600;

export const pathFor = (cssWidth: number): WindowPath => (cssWidth >= WIDE_FROM ? WIDE : narrow(cssWidth));

export function pathAt(p: WindowPath, ms: number): { x: number; y: number } {
  const a = (ms / p.round) * 2 * Math.PI;
  return { x: p.x - Math.cos(a) * p.dx, y: p.y - Math.sin(a) * p.dy };
}

/**
 * The walk to a work: a figure that stands further than `LIFT_SHIFT` from the spot its race works from goes there on its own feet, at the walk's pace and in the walk's
 * drawings, and the work is asked for when it stands (decisions/2026-12-24-axe-meets-the-trunk.md). What is left when the ground stops it is a shift of the drawing alone (`workStand`).
 */
import type { Tile } from '@game/kernel';
import { ART_PX, type Disc, type Open, type Walker } from './walking';

/** This much of the way, in game px, may be a shift of the drawn figure inside its first lift. */
export const LIFT_SHIFT = 2;

/** Nearer than this, in art px, the body is on its spot. */
const ON_SPOT = 0.01;
/** A frame that brings the body nearer by less than this share of its step has met the ground of the thing: it stands there. */
const GAINS = 0.2;

/** One frame of the walk to `spot` (art px): the tiles the feet entered, and whether the body stands now, on its spot or where the ground stopped it. */
export function walkToSpot(body: Walker, spot: readonly [number, number], ms: number, stepMs: number, open: Open, discs: readonly Disc[] = []): { tiles: Tile[]; stands: boolean } {
  const way = (): [number, number] => [spot[0] - body.x, spot[1] - body.y];
  const before = way();
  const far = Math.hypot(...before);
  const reach = Math.min(far, (ART_PX * ms) / stepMs);
  const tiles = far <= ON_SPOT ? [] : body.frame([before[0] / far, before[1] / far], (reach * stepMs) / ART_PX, stepMs, open, discs);
  const left = Math.hypot(...way());
  const stands = left <= ON_SPOT || far - left < reach * GAINS;
  if (stands) body.moving = false;
  return { tiles, stands };
}

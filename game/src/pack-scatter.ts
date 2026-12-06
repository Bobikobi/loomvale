import type { Tile } from '@game/kernel';
import { seeded } from './flicker';
import { stoneMotion, type Motion } from './stone-art';

export interface ScatterSpot {
  /** The centre of the drawing and its maximum side length, in tiles. */
  x: number;
  y: number;
  size: number;
}

type Point = Pick<ScatterSpot, 'x' | 'y'>;
const distanceSquared = (a: Point, b: Point): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const centre = ([x, y]: Tile): Point => ({ x: x + 0.5, y: y + 0.5 });

/** Choose widely spaced landing points on open ground. Keep the original count when some indices have been taken. */
export function scatterPack(id: number, from: Tile, count: number, canLand: (x: number, y: number) => boolean): ScatterSpot[] {
  if (count === 0) return [];
  const home = centre(from);
  const tiles: Tile[] = [];
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      // Keep only tiles with room inside the annulus. Even the closest corner of the fall tile is inside its inner edge.
      if ((dx === 0 && dy === 0) || Math.hypot(Math.max(0, Math.abs(dx) - 0.5), Math.max(0, Math.abs(dy) - 0.5)) >= 3) continue;
      const tile: Tile = [from[0] + dx, from[1] + dy];
      if (canLand(...tile)) tiles.push(tile);
    }
  }
  const confined = tiles.length === 0;
  if (confined) {
    if (!canLand(...from)) return [];
    tiles.push(from);
  }

  const random = seeded(id);
  // A common seeded offset varies the layout while keeping a minimum distance between adjacent slots.
  const shiftX = 0.5 + (random() - 0.5) * 0.38;
  const shiftY = 0.5 + (random() - 0.5) * 0.38;
  let subdivisions = 0;
  let candidates: Array<Point & { nearest: number }> = [];
  while (candidates.length < count) {
    subdivisions++;
    candidates = [];
    for (const [tx, ty] of tiles) {
      for (let row = 0; row < subdivisions; row++) {
        for (let col = 0; col < subdivisions; col++) {
          const p = { x: tx + (col + shiftX) / subdivisions, y: ty + (row + shiftY) / subdivisions };
          const d = distanceSquared(p, home);
          if (confined || (d >= 1 && d <= 9)) candidates.push({ ...p, nearest: Infinity });
        }
      }
    }
  }

  // Fit the whole picture inside its open tile, including the slots next to a blocked edge.
  const size = Math.min(0.52, 0.6 / subdivisions);
  let next = Math.floor(random() * candidates.length);
  const spots: ScatterSpot[] = [];
  while (spots.length < count) {
    const { x, y } = candidates.splice(next, 1)[0]!;
    const spot = { x, y, size };
    spots.push(spot);
    // Fill the widest gap next, so even a few finds fan out from the body's tile.
    let widest = -1;
    for (const [i, candidate] of candidates.entries()) {
      candidate.nearest = Math.min(candidate.nearest, distanceSquared(spot, candidate));
      if (candidate.nearest > widest) {
        widest = candidate.nearest;
        next = i;
      }
    }
  }
  return spots;
}

/** The small stone's arc and bounce, with fractional landing points and shorter travel for nearby drops. */
export function dropMotion(from: Tile, spot: ScatterSpot): Motion {
  const touch: Tile = [spot.x - 0.5, spot.y - 0.5];
  const ms = 470 + 120 * Math.sqrt(distanceSquared(centre(from), spot));
  return stoneMotion({ size: 'small', from, touch, at: touch, ms });
}

import { FACE_DISC_RADIUS } from './walking';

/**
 * What the painted valley holds of the animals' ground: the kernel's map is the content's own, tile by tile, and a wall or a stone face the painting draws
 * inside an open tile is no part of it, so a walking animal stood on the old bridge's stones. The tiles to shut are the painted land's walk map: every closed (`#`) cell, and every cell holding a
 * face disc (the lip of a stone face, walking.ts FACE_DISC_RADIUS), the same data the figure is held by. Pure; the scene lies at tile (x0, y0) of the map, `width` tiles wide and `height` tall (a tile outside is skipped). A disc is r 0.5 px on a 64 px cell, so the cell holding its centre is the cell it shuts; a face is as wide as the discs spaced along it.
 */

export interface WildGround {
  cell: number;
  cols: number;
  rows: number;
  cells: readonly string[];
  feet?: readonly (readonly [number, number, number])[];
}

/** The tiles (y * width + x, sorted) a walking animal never enters. */
export function shutTiles(scene: WildGround, x0: number, y0: number, width: number, height: number): number[] {
  const put = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && out.add(y * width + x);
  const out = new Set<number>();
  for (let cy = 0; cy < scene.rows; cy++) {
    for (let cx = 0; cx < scene.cols; cx++) {
      if (scene.cells[cy]?.[cx] === '#') put(cx + x0, cy + y0);
    }
  }
  for (const [x, y, r] of scene.feet ?? []) {
    if (r !== FACE_DISC_RADIUS) continue;
    const cx = Math.floor(x / scene.cell);
    const cy = Math.floor(y / scene.cell);
    if (cx >= 0 && cy >= 0 && cx < scene.cols && cy < scene.rows) put(cx + x0, cy + y0);
  }
  return [...out].sort((a, b) => a - b);
}

import { ONE_TREE } from './painted-wind';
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

/** What a swimmer's body needs of a tile, in scene px of a 64 px tile: half its width to each side of the middle, and its length up from the tile's foot, where a body stands (the drawn trout is 33 long). */
export const SWIM_BODY = { half: 17, length: 34 } as const;

/** The drawn water of a land: a texel is water from alpha 128, `cell` scene px wide (the still water's baked field, water-rects.ts). */
export interface DrawnWater {
  alpha: ArrayLike<number>;
  gw: number;
  gh: number;
  cell: number;
}

/** Whether the box (scene px) lies on drawn water everywhere. */
function isWet(water: DrawnWater, px: number, py: number, w: number, h: number): boolean {
  for (let ty = Math.floor(py / water.cell); ty * water.cell < py + h; ty++) {
    for (let tx = Math.floor(px / water.cell); tx * water.cell < px + w; tx++) {
      if (tx < 0 || ty < 0 || tx >= water.gw || ty >= water.gh || water.alpha[ty * water.gw + tx]! < 128) return false;
    }
  }
  return true;
}

/** How far past its muzzle a drinking animal's water may begin, scene px: it stands in the middle of a bank tile, its muzzle a little short of the tile's edge. */
export const MUZZLE_REACH = 10;

/** The first drawn water at a muzzle (scene px) or just past it the way it faces (`toward` +1 or -1); undefined when it is not at the water's edge. */
export function waterAtMuzzle(water: DrawnWater | undefined, px: number, py: number, toward: number): [number, number] | undefined {
  if (!water) return undefined;
  for (let d = 0; d <= MUZZLE_REACH; d++) if (isWet(water, px + d * toward, py, 1, 1)) return [px + d * toward, py];
  return undefined;
}

/** The room the two fish of a fishing spot circle in, to each side of its middle, scene px: their loop (fishing.ts silhouettes, 6 by 2.7 world px) and half a drawn trout. */
export const FISH_ROOM = { x: 38, y: 25 } as const;
/** How far from its tile's middle a fishing spot's fish and float may be drawn, scene px: a tile and three quarters (the river is narrow at its north end, where only its middle has the room). */
export const FISH_REACH = 112;

/**
 * Where a fishing spot is drawn: the nearest place to its tile's middle (scene px) with `FISH_ROOM` of drawn water around it. A spot's tile is water in the map and may be sand in the
 * painting, so its fish circled over the shore. Undefined when no such place lies within `FISH_REACH`, or the water is not read yet.
 */
export function openWater(water: DrawnWater | undefined, px: number, py: number): [number, number] | undefined {
  if (!water) return undefined;
  const n = Math.ceil(FISH_REACH / water.cell);
  let best: [number, number] | undefined;
  let far = FISH_REACH ** 2 + 1;
  for (let j = -n; j <= n; j++) {
    for (let i = -n; i <= n; i++) {
      const dx = i * water.cell;
      const dy = j * water.cell;
      const d = dx * dx + dy * dy;
      if (d < far && isWet(water, px + dx - FISH_ROOM.x, py + dy - FISH_ROOM.y, FISH_ROOM.x * 2, FISH_ROOM.y * 2)) [best, far] = [[px + dx, py + dy], d];
    }
  }
  return best;
}

/**
 * The tiles (y * mapWidth + x, sorted) a swimmer never enters: the map calls a river tile water from bank to bank, and the painting draws sand over part of it, so a trout lay on the
 * shore. A tile is open when the body is over drawn water everywhere it can be drawn while it stands there or passes to the next open tile (steps go N, E, S and W): the middle column over
 * the tile's whole height, for a step up or down, and the lower rows over its whole width, for a step to the side. Without the field (`water` undefined: not read yet) every tile is shut,
 * so a swimmer keeps to the place it lives at. The scene's first tile is map tile (x0, y0).
 */
export function dryTiles(water: DrawnWater | undefined, tile: number, x0: number, y0: number, width: number, height: number): number[] {
  const out: number[] = [];
  const wet = (px: number, py: number, w: number, h: number): boolean => water !== undefined && isWet(water, px, py, w, h);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = (x - x0) * tile;
      const py = (y - y0) * tile;
      const open = wet(px + tile / 2 - SWIM_BODY.half, py, SWIM_BODY.half * 2, tile) && wet(px, py + tile - SWIM_BODY.length, tile, SWIM_BODY.length);
      if (!open) out.push(y * width + x);
    }
  }
  return out;
}

/** A drawn piece of the land, scene px: its box, and the row its foot stands on. */
export interface DrawnPiece {
  kind: string;
  x0: number;
  y0: number;
  w: number;
  h: number;
  fy: number;
}

/** The crown a bird goes up into over a tile, in map tiles: its middle, and the row the tree's foot stands on (the tree's own depth). */
export interface Crown {
  x: number;
  y: number;
  foot: number;
}

/**
 * What a drawn tree must be for an animal to stand under it, in scene px of a 64 px tile: at least `tall` from foot to top (a tile's animal is some 45), and its foot from `front` above the foot of
 * the tile, where the animal stands, to `behind` below it. So the animal stands before the trunk with the leaves over its back and is seen there; behind the trunk the crown would hide it.
 */
export const SHELTER_TREE = { tall: 60, front: 48, behind: 16, side: 0.1, middle: 0.6 } as const;

/**
 * The tiles (y * width + x) with a drawn tree over them, each with that tree's crown, the tallest where there are more. The map's grove is whole fields, and the painting stands a tree here and
 * there on it, so a deer sent to any grove tile stood in the rain on open grass. The tile's middle lies under the crown when it is at least a tenth of its width (`side`) inside it.
 */
export function crownTiles(pieces: readonly DrawnPiece[], cell: number, x0: number, y0: number, width: number, height: number): Map<number, Crown> {
  const out = new Map<number, Crown>();
  const tall = new Map<number, number>();
  for (const o of pieces) {
    if (!ONE_TREE.has(o.kind) || o.h < SHELTER_TREE.tall) continue;
    const side = o.w * SHELTER_TREE.side;
    const crown: Crown = { x: x0 + (o.x0 + o.w / 2) / cell, y: y0 + (o.fy + 1 - o.h * SHELTER_TREE.middle) / cell, foot: y0 + (o.fy + 1) / cell };
    // the tile's foot is its lower edge, (y - y0 + 1) * cell, and its middle (x - x0 + 0.5) * cell
    for (let y = Math.ceil((o.fy - SHELTER_TREE.behind) / cell) + y0 - 1; (y - y0 + 1) * cell <= o.fy + SHELTER_TREE.front; y++) {
      for (let x = Math.ceil((o.x0 + side) / cell - 0.5) + x0; (x - x0 + 0.5) * cell <= o.x0 + o.w - side; x++) {
        const i = y * width + x;
        if (x < 0 || y < 0 || x >= width || y >= height || o.h <= (tall.get(i) ?? 0)) continue;
        tall.set(i, o.h);
        out.set(i, crown);
      }
    }
  }
  return out;
}

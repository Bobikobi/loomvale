/**
 * The valley's dead screens (public #1028, F8): a list, no look change. A "screen" is a window of the painted valley the size the camera shows, 640 x 360
 * painted px, taken every 160 px plus a far-edge window where needed. The numbers come from the manifest's public scene, unit pictures and the core map:
 *
 *  1. lightness spread: p95 - p5 of the window's luma (BT.601, 0 to 255);
 *  2. edge density: pixels whose luma gradient is at least EDGE_LEVEL, per 1,000 px;
 *  3. placed objects: scene.json objects whose foot point lies in the window;
 *  4. what crosses it: paths (core map `:`), water (scene or core map `~`) and walls (scene `#`), each present when at least CROSS_CELLS centres lie in it;
 *  5. walkable share: the scene's `.` cells over all cells whose centre lies in the window.
 *
 * Emptiness (0 to 100) is the mean of three flatness terms, each one minus the window's percentile rank among all windows (ties take their average rank):
 * emptiness = 100 x mean(1 - rank(spread), 1 - rank(edge density), 1 - rank(objects)). It says how flat the screen is next to the rest of this valley, not
 * how it compares with any other game. What crosses and the walkable share sit beside it, unscored, for the reader.
 *
 * Pure functions, so a test pins the window arithmetic; the reading of pictures and the files are in dead-screens-cli.ts.
 */
import { lumaPercentiles, type Rgba } from './painted-golden';

/** the screen the camera shows, in painted px, and the step between two windows */
export const WINDOW_W = 640;
export const WINDOW_H = 360;
export const STRIDE = 160;
/** a pixel is an edge when its luma gradient (the central differences' length, luma levels per px) is at least this */
export const EDGE_LEVEL = 16;
/** a path, river or wall crosses a window when at least this many cells of it lie in it */
export const CROSS_CELLS = 2;

export interface Win {
  col: number;
  row: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Sample full windows at the fixed stride, adding a final origin to cover any remainder at the right and bottom. */
export function windowGrid(width: number, height: number): Win[] {
  const origins = (size: number, span: number): number[] => {
    const last = size - span;
    if (last < 0) return [];
    const offsets = Array.from({ length: Math.floor(last / STRIDE) + 1 }, (_, i) => i * STRIDE);
    if (offsets.at(-1) !== last) offsets.push(last);
    return offsets;
  };
  const xs = origins(width, WINDOW_W);
  return origins(height, WINDOW_H).flatMap((y, row) => xs.map((x, col) => ({ col, row, x, y, w: WINDOW_W, h: WINDOW_H })));
}

/** The pixels of a window as a picture of its own. */
export function crop(img: Rgba, win: Win): Rgba {
  const data = new Uint8Array(win.w * win.h * 4);
  for (let r = 0; r < win.h; r++) {
    const from = ((win.y + r) * img.width + win.x) * 4;
    data.set(img.data.subarray(from, from + win.w * 4), r * win.w * 4);
  }
  return { width: win.w, height: win.h, data };
}

/** The window's lightness spread: p95 - p5 of its luma. */
export function lumaSpread(img: Rgba, win: Win): number {
  const p = lumaPercentiles(crop(img, win));
  return Math.round((p.p95 - p.p5) * 10) / 10;
}

/** Edges per 1,000 px of the window: the pixels (not on its border) whose central-difference luma gradient is at least `level`. */
export function edgeDensity(img: Rgba, win: Win, level = EDGE_LEVEL): number {
  const luma = (x: number, y: number): number => {
    const i = (y * img.width + x) * 4;
    return 0.299 * img.data[i]! + 0.587 * img.data[i + 1]! + 0.114 * img.data[i + 2]!;
  };
  let edges = 0;
  for (let y = win.y + 1; y < win.y + win.h - 1; y++) {
    for (let x = win.x + 1; x < win.x + win.w - 1; x++) {
      const gx = (luma(x + 1, y) - luma(x - 1, y)) / 2;
      const gy = (luma(x, y + 1) - luma(x, y - 1)) / 2;
      if (Math.hypot(gx, gy) >= level) edges++;
    }
  }
  return Math.round((edges * 1000) / (win.w * win.h) * 10) / 10;
}

/** Whether a point lies in a window (the right and bottom edges belong to the next window). */
export const inWindow = (win: Win, x: number, y: number): boolean => x >= win.x && x < win.x + win.w && y >= win.y && y < win.y + win.h;

/** How many foot points lie in the window. */
export function objectsIn(feet: readonly { fx: number; fy: number }[], win: Win): number {
  let n = 0;
  for (const o of feet) if (inWindow(win, o.fx, o.fy)) n++;
  return n;
}

export interface CellCounts {
  total: number;
  walkable: number;
  path: number;
  water: number;
  wall: number;
}

/** The scene's cells whose centre lies in the window, by letter: `.` walkable, `~` water, `#` wall. */
export function cellsIn(cells: readonly string[], ground: readonly string[], cell: number, win: Win): CellCounts {
  const out: CellCounts = { total: 0, walkable: 0, path: 0, water: 0, wall: 0 };
  for (let cy = Math.floor(win.y / cell); cy <= Math.floor((win.y + win.h) / cell); cy++) {
    for (let cx = Math.floor(win.x / cell); cx <= Math.floor((win.x + win.w) / cell); cx++) {
      const c = cells[cy]?.[cx];
      if (c === undefined || !inWindow(win, cx * cell + cell / 2, cy * cell + cell / 2)) continue;
      out.total++;
      const g = ground[cy]?.[cx];
      if (c === '.') out.walkable++;
      if (g === ':') out.path++;
      if (c === '~' || g === '~') out.water++;
      if (c === '#') out.wall++;
    }
  }
  return out;
}

/** The percentile rank of each value among all of them, 0 for the lowest to 1 for the highest; equal values share their average rank. */
export function percentRanks(values: readonly number[]): number[] {
  const n = values.length;
  if (n < 2) return values.map(() => 0);
  const order = values.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const ranks = new Array<number>(n).fill(0);
  for (let i = 0; i < n; ) {
    let j = i;
    while (j + 1 < n && order[j + 1]![0] === order[i]![0]) j++;
    const rank = (i + j) / 2 / (n - 1);
    for (let k = i; k <= j; k++) ranks[order[k]![1]] = rank;
    i = j + 1;
  }
  return ranks;
}

/** Emptiness 0 to 100 per window from its three flatness terms (see the head of this file). */
export function emptiness(spread: readonly number[], edges: readonly number[], objects: readonly number[]): number[] {
  const a = percentRanks(spread);
  const b = percentRanks(edges);
  const c = percentRanks(objects);
  return a.map((_, i) => Math.round((100 * (3 - a[i]! - b[i]! - c[i]!)) / 3 * 10) / 10);
}

/** A window's centre, in painted px. */
export const centreOf = (win: Win): [number, number] => [win.x + win.w / 2, win.y + win.h / 2];

/** Whether a camera centre along the route falls within half a stride, on each axis, of the window centre. */
export function onRoute(win: Win, route: readonly (readonly [number, number])[]): boolean {
  const [cx, cy] = centreOf(win);
  return route.some(([x, y]) => Math.abs(x - cx) <= STRIDE / 2 && Math.abs(y - cy) <= STRIDE / 2);
}

/** Four-way shortest path over a grid of open tiles, if the destination can be reached. */
export function shortestPath(
  from: readonly [number, number],
  to: readonly [number, number],
  size: readonly [number, number],
  open: (x: number, y: number) => boolean,
): [number, number][] | undefined {
  const key = (x: number, y: number): number => y * size[0] + x;
  const prev = new Map<number, number>([[key(from[0], from[1]), -1]]);
  const queue: [number, number][] = [[from[0], from[1]]];
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i]!;
    if (x === to[0] && y === to[1]) {
      const path: [number, number][] = [];
      for (let k = key(x, y); k !== -1; k = prev.get(k)!) path.push([k % size[0], Math.floor(k / size[0])]);
      return path.reverse();
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size[0] || ny >= size[1] || prev.has(key(nx, ny)) || !open(nx, ny)) continue;
      prev.set(key(nx, ny), key(x, y));
      queue.push([nx, ny]);
    }
  }
  return undefined;
}

/** Composites `src` (RGBA) over `dst` at (dx, dy): straight alpha over, the part that falls outside `dst` clipped. `from` and `size` cut a rectangle out of `src`. */
export function alphaOver(dst: Rgba, src: Rgba, dx: number, dy: number, from: readonly [number, number] = [0, 0], size: readonly [number, number] = [src.width, src.height]): void {
  for (let r = 0; r < size[1]; r++) {
    const y = dy + r;
    if (y < 0 || y >= dst.height) continue;
    for (let c = 0; c < size[0]; c++) {
      const x = dx + c;
      if (x < 0 || x >= dst.width) continue;
      const s = ((from[1] + r) * src.width + from[0] + c) * 4;
      const a = src.data[s + 3]! / 255;
      if (a === 0) continue;
      const d = (y * dst.width + x) * 4;
      for (let k = 0; k < 3; k++) dst.data[d + k] = Math.round(src.data[s + k]! * a + dst.data[d + k]! * (1 - a));
      dst.data[d + 3] = Math.round(255 * (a + (dst.data[d + 3]! / 255) * (1 - a)));
    }
  }
}

export interface Scored {
  win: Win;
  empty: number;
}

/** Highest emptiness first, with ties ordered from the top-left. */
export function emptiest<T extends Scored>(rows: readonly T[], n: number): T[] {
  return [...rows].sort((a, b) => b.empty - a.empty || a.win.y - b.win.y || a.win.x - b.win.x).slice(0, n);
}

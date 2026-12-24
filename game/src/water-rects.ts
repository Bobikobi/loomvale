/**
 * Where the still water's shader can write (#1204 speed, "the still water is drawn only where there is water"). STILL_FS (waterstill.ts) returns the identity (1 for the
 * darks pass, 0 for the lights pass) at every pixel whose water texel is dry, and inside the smooth box at every pixel whose 4 x 4 texels round it hold less than half a
 * coverage; so the two quads of a unit need cover only the pixels that can leave that rule. This file is the pure reading of that: from the baked field's alpha it makes,
 * once when the field loads, the few tight rectangles of each unit, and nothing else (no engine, no texture).
 */
import { STILL, STILL_CELL, type StillScene, smoothBoxOf } from './waterstill';

/** A rectangle in scene px, the rows counted from the top as the pictures are. */
export interface PxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What the reading needs of the land: the field's alpha (a texel is water from 128), its grid, the scene pixels a texel spans, the scene's size and the smooth box. */
export interface WaterReach {
  /** the field's alpha a texel, rows from the top as the picture is */
  alpha: ArrayLike<number>;
  gw: number;
  gh: number;
  /** scene pixels per texel (uFieldCell) */
  cell: number;
  width: number;
  height: number;
  /** scene pixels per effect cell (uArt) and where the cells start against the plate's pixels (STILL.grid): the shader takes a pixel's cell, and the field at that cell's centre */
  art: number;
  offset: readonly [number, number];
  /** scene.json water.smooth as the shader reads it (smoothBoxOf: x0, y0, x1, y1 in scene px, the rows counted from the bottom); all zero is nowhere */
  smooth: readonly [number, number, number, number];
}

/** The reach of a land from its scene data and the field's alpha. */
export function reachOf(scene: Pick<StillScene, 'width' | 'height' | 'water'>, alpha: ArrayLike<number>, gw: number, gh: number, cell: number): WaterReach {
  return { alpha, gw, gh, cell, art: STILL_CELL, offset: [STILL.grid.x, STILL.grid.y], width: scene.width, height: scene.height, smooth: smoothBoxOf(scene) };
}

/** A rectangle's part of its unit's own pictures (plate, tone, shadows) in their texture coordinate, which runs up from the unit's bottom: (x, y, w, h) shares, (0, 0, 1, 1) for the whole unit. */
export function partOf(u: PxRect, r: PxRect): [number, number, number, number] {
  return [(r.x - u.x) / u.w, (u.y + u.h - r.y - r.h) / u.h, r.w / u.w, r.h / u.h];
}

/** How far, in texels, the shader's 4 x 4 B-spline reaches from the texel that holds the pixel: the pixel's cell centre is in texel t, the 4 x 4 start is at t - 1 or t, so t - 2 .. t + 2. */
const SMOOTH_REACH = 2;

/** The centre of the effect cell a scene pixel lies in, as the shader makes it (`a = floor((pos + offset) / uArt)`, `centre = (a + 0.5) * uArt`; the rows counted from the bottom). */
function cellCentre(r: WaterReach, px: number, py: number): [number, number] {
  const ax = Math.floor((px + 0.5 + r.offset[0]) / r.art);
  const ay = Math.floor((r.height - py - 0.5 + r.offset[1]) / r.art);
  return [(ax + 0.5) * r.art, (ay + 0.5) * r.art];
}

/** The texel column the pixel's cell reads: `floor(centre / cell)`, the sampler clamping to the field's edge (a scene a few pixels wider than the grid reads its last texel). */
export function texelColOf(r: WaterReach, px: number): number {
  return Math.min(r.gw - 1, Math.max(0, Math.floor(cellCentre(r, px, 0)[0] / r.cell)));
}

/** The texel row (counted from the top, as the field's picture is) a scene pixel row reads: the shader counts from the bottom. */
export function texelRowOf(r: WaterReach, py: number): number {
  const up = Math.min(r.gh - 1, Math.max(0, Math.floor(cellCentre(r, 0, py)[1] / r.cell)));
  return r.gh - 1 - up;
}

/** Whether the shader's smooth box holds the cell centre of this pixel (scene px, rows from the bottom). */
export function inSmoothBox(r: WaterReach, px: number, py: number): boolean {
  const [x0, y0, x1, y1] = r.smooth;
  const [cx, cy] = cellCentre(r, px, py);
  return cx >= x0 && cx < x1 && cy >= y0 && cy < y1;
}

const wet = (r: WaterReach, tx: number, ty: number): boolean => tx >= 0 && ty >= 0 && tx < r.gw && ty < r.gh && r.alpha[ty * r.gw + tx]! >= 128;

/** Whether the shader can write a non-identity colour at this scene pixel: its texel is water, or, inside the smooth box, one of the texels the spline reaches is. */
export function canWrite(r: WaterReach, px: number, py: number): boolean {
  const tx = texelColOf(r, px);
  const ty = texelRowOf(r, py);
  if (wet(r, tx, ty)) return true;
  if (!inSmoothBox(r, px, py)) return false;
  for (let dy = -SMOOTH_REACH; dy <= SMOOTH_REACH; dy++) for (let dx = -SMOOTH_REACH; dx <= SMOOTH_REACH; dx++) if (wet(r, tx + dx, ty + dy)) return true;
  return false;
}

/** The scene pixels a texel span covers inside [lo, hi): from the first pixel whose texel is in the span to the last. */
function pixelsOf(texelOf: (p: number) => number, lo: number, hi: number, t0: number, t1: number): [number, number] | undefined {
  let a = -1;
  let b = -1;
  for (let p = lo; p < hi; p++) {
    const t = texelOf(p);
    if (t >= t0 && t <= t1) {
      if (a < 0) a = p;
      b = p;
    }
  }
  return a < 0 ? undefined : [a, b + 1];
}

/** What a draw is worth in pixels of the same shader: a rectangle that adds less waste than this is not worth a pair of quads of its own. */
export const DRAW_COST_PX = 8000;

/**
 * The rectangles of one unit (scene px, inside the unit) that hold every pixel the shader can write, disjoint (two quads over one pixel would blend it twice), few
 * (each is a pair of draws): the box of the texels that can matter, cut again and again along the row or column that takes off the most, while the cut saves more than
 * `drawCost` pixels and there are fewer than `maxRects`. A unit with no water gives none.
 */
export function unitRects(r: WaterReach, unit: PxRect, maxRects = 6, drawCost = DRAW_COST_PX): PxRect[] {
  const ux1 = unit.x + unit.w;
  const uy1 = unit.y + unit.h;
  // the texels the unit's pixels read, and whether each can matter (its own water, or water within reach inside the smooth box)
  const cols: number[] = [];
  for (let px = unit.x; px < ux1; px++) {
    const t = texelColOf(r, px);
    if (cols[cols.length - 1] !== t) cols.push(t);
  }
  const rows: number[] = [];
  for (let py = unit.y; py < uy1; py++) {
    const t = texelRowOf(r, py);
    if (rows[rows.length - 1] !== t) rows.push(t);
  }
  const cw = cols.length;
  const rh = rows.length;
  const mark = new Uint8Array(cw * rh);
  // a texel matters when a pixel on it can be written: its own water everywhere, the reach of water only where the smooth box lies over it (the box's texels are found by their pixels)
  for (let j = 0; j < rh; j++) {
    for (let i = 0; i < cw; i++) {
      const tx = cols[i]!;
      const ty = rows[j]!;
      if (wet(r, tx, ty)) mark[j * cw + i] = 1;
    }
  }
  const [bx0, by0, bx1, by1] = r.smooth;
  if (bx1 > bx0 && by1 > by0) {
    for (let j = 0; j < rh; j++) {
      for (let i = 0; i < cw; i++) {
        if (mark[j * cw + i]) continue;
        const tx = cols[i]!;
        const ty = rows[j]!;
        // a texel whose pixels may lie in the box (the box's edges are kept whole texels or not, so the test is by the texel's own pixel span, widened by a pixel)
        const slack = r.cell + r.art + Math.abs(r.offset[0]) + Math.abs(r.offset[1]);
        const x0 = tx * r.cell - slack;
        const x1 = (tx + 1) * r.cell + slack;
        const yUp1 = (r.gh - ty) * r.cell + slack;
        const yUp0 = (r.gh - 1 - ty) * r.cell - slack;
        if (x1 <= bx0 || x0 >= bx1 || yUp1 <= by0 || yUp0 >= by1) continue;
        let near = false;
        for (let dy = -SMOOTH_REACH; dy <= SMOOTH_REACH && !near; dy++) for (let dx = -SMOOTH_REACH; dx <= SMOOTH_REACH && !near; dx++) near = wet(r, tx + dx, ty + dy);
        if (near) mark[j * cw + i] = 1;
      }
    }
  }
  // the box of every texel that matters, then cut where a cut saves the most: a box is cut along a row or a column into two tight boxes while that takes off more than a draw is worth
  interface Box {
    i0: number;
    i1: number;
    j0: number;
    j1: number;
  }
  const tight = (i0: number, i1: number, j0: number, j1: number): Box | undefined => {
    let a0 = cw;
    let a1 = -1;
    let b0 = rh;
    let b1 = -1;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        if (!mark[j * cw + i]) continue;
        if (i < a0) a0 = i;
        if (i > a1) a1 = i;
        if (j < b0) b0 = j;
        if (j > b1) b1 = j;
      }
    }
    return a1 < 0 ? undefined : { i0: a0, i1: a1, j0: b0, j1: b1 };
  };
  const size = (b: Box): number => (b.i1 - b.i0 + 1) * (b.j1 - b.j0 + 1);
  /** the best cut of a box: its two tight halves and the texels the cut takes off, by one pass over the box for each row's and column's extent */
  const cutOf = (b: Box): { gain: number; a: Box; b: Box } | undefined => {
    const w = b.i1 - b.i0 + 1;
    const h = b.j1 - b.j0 + 1;
    const rowLo = new Int32Array(h).fill(w);
    const rowHi = new Int32Array(h).fill(-1);
    const colLo = new Int32Array(w).fill(h);
    const colHi = new Int32Array(w).fill(-1);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        if (!mark[(b.j0 + j) * cw + b.i0 + i]) continue;
        if (i < rowLo[j]!) rowLo[j] = i;
        if (i > rowHi[j]!) rowHi[j] = i;
        if (j < colLo[i]!) colLo[i] = j;
        if (j > colHi[i]!) colHi[i] = j;
      }
    }
    let best: { gain: number; a: Box; b: Box } | undefined;
    const whole = size(b);
    // cuts along rows: the rows above the cut, the rows below it (prefix and suffix extents)
    const preLo = new Int32Array(h);
    const preHi = new Int32Array(h);
    let lo = w;
    let hi = -1;
    for (let j = 0; j < h; j++) {
      lo = Math.min(lo, rowLo[j]!);
      hi = Math.max(hi, rowHi[j]!);
      preLo[j] = lo;
      preHi[j] = hi;
    }
    let sLo = w;
    let sHi = -1;
    const firstRow = rowHi.findIndex((v) => v >= 0);
    let lastRow = h - 1;
    while (lastRow >= 0 && rowHi[lastRow]! < 0) lastRow--;
    for (let j = h - 1; j >= 1; j--) {
      sLo = Math.min(sLo, rowLo[j]!);
      sHi = Math.max(sHi, rowHi[j]!);
      if (j - 1 < firstRow || sHi < 0) continue;
      // rows 0..j-1 above, j..h-1 below
      const a: Box = { i0: b.i0 + preLo[j - 1]!, i1: b.i0 + preHi[j - 1]!, j0: b.j0 + firstRow, j1: b.j0 + j - 1 };
      const c: Box = { i0: b.i0 + sLo, i1: b.i0 + sHi, j0: b.j0 + j, j1: b.j0 + lastRow };
      const gain = whole - size(a) - size(c);
      if (!best || gain > best.gain) best = { gain, a, b: c };
    }
    // cuts along columns
    const cPreLo = new Int32Array(w);
    const cPreHi = new Int32Array(w);
    lo = h;
    hi = -1;
    for (let i = 0; i < w; i++) {
      lo = Math.min(lo, colLo[i]!);
      hi = Math.max(hi, colHi[i]!);
      cPreLo[i] = lo;
      cPreHi[i] = hi;
    }
    const firstCol = colHi.findIndex((v) => v >= 0);
    let lastCol = w - 1;
    while (lastCol >= 0 && colHi[lastCol]! < 0) lastCol--;
    sLo = h;
    sHi = -1;
    for (let i = w - 1; i >= 1; i--) {
      sLo = Math.min(sLo, colLo[i]!);
      sHi = Math.max(sHi, colHi[i]!);
      if (i - 1 < firstCol || sHi < 0) continue;
      const a: Box = { i0: b.i0 + firstCol, i1: b.i0 + i - 1, j0: b.j0 + cPreLo[i - 1]!, j1: b.j0 + cPreHi[i - 1]! };
      const c: Box = { i0: b.i0 + i, i1: b.i0 + lastCol, j0: b.j0 + sLo, j1: b.j0 + sHi };
      const gain = whole - size(a) - size(c);
      if (!best || gain > best.gain) best = { gain, a, b: c };
    }
    return best;
  };
  const first = tight(0, cw - 1, 0, rh - 1);
  if (!first) return [];
  const leaves: { box: Box; cut: ReturnType<typeof cutOf> }[] = [{ box: first, cut: cutOf(first) }];
  const texelPx = r.cell * r.cell;
  for (;;) {
    if (leaves.length >= maxRects) break;
    let pick = -1;
    for (let k = 0; k < leaves.length; k++) {
      const c = leaves[k]!.cut;
      if (c && c.gain * texelPx >= drawCost && (pick < 0 || c.gain > leaves[pick]!.cut!.gain)) pick = k;
    }
    if (pick < 0) break;
    const { a, b } = leaves[pick]!.cut!;
    leaves.splice(pick, 1, { box: a, cut: cutOf(a) }, { box: b, cut: cutOf(b) });
  }
  const boxes: PxRect[] = [];
  for (const { box } of leaves) {
    const xs = pixelsOf((p) => texelColOf(r, p), unit.x, ux1, cols[box.i0]!, cols[box.i1]!);
    const ys = pixelsOf((p) => texelRowOf(r, p), unit.y, uy1, rows[box.j0]!, rows[box.j1]!);
    if (xs && ys) boxes.push({ x: xs[0], y: ys[0], w: xs[1] - xs[0], h: ys[1] - ys[0] });
  }
  return boxes;
}

/** A window of the scene in scene px (y down): the camera's view. */
export interface PxView {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** What a camera needs to say where it looks (Phaser's own fields): scroll in world px, size in screen px, zoom. */
export interface CamLook {
  scrollX: number;
  scrollY: number;
  width: number;
  height: number;
  zoom: number;
}

/**
 * The scene px a camera will draw this frame, from its scroll, size and zoom (its `worldView` is the last frame's until its own pre-render), `margin` scene px added on each side
 * (the pixel rounding of the scroll, and a camera shake, which moves the picture by up to that much). `at` is the picture's corner in the world, `k` the scene px per world px.
 */
export function cameraView(c: CamLook, at: readonly [number, number], k: number, margin: number): PxView {
  const vw = c.width / c.zoom;
  const vh = c.height / c.zoom;
  const wx = c.scrollX + c.width * 0.5 - vw * 0.5;
  const wy = c.scrollY + c.height * 0.5 - vh * 0.5;
  return { x0: (wx - at[0]) * k - margin, y0: (wy - at[1]) * k - margin, x1: (wx + vw - at[0]) * k + margin, y1: (wy + vh - at[1]) * k + margin };
}

/** The window that holds all the given windows (the cameras that draw this frame share one target). */
export function unionView(views: readonly PxView[]): PxView {
  return views.reduce((a, v) => ({ x0: Math.min(a.x0, v.x0), y0: Math.min(a.y0, v.y0), x1: Math.max(a.x1, v.x1), y1: Math.max(a.y1, v.y1) }));
}

/**
 * The window cut to the picture (`w` x `h` scene px: no water lies outside it) and to what a target can hold: at most `max` cells each way, less the slack a target is asked with. Past
 * that the window keeps its middle (a zoom-out far beyond the land, or a land wider than a texture, loses the water at its far edges rather than the frame).
 */
export function fitView(v: PxView, w: number, h: number, max: number): PxView {
  const cap = Math.max(2, max - TARGET_SLACK - 4);
  const side = (a: number, b: number, whole: number): [number, number] => {
    let lo = Math.max(0, Math.floor(a));
    let hi = Math.min(whole, Math.ceil(b));
    if (hi - lo > cap) {
      const mid = (lo + hi) / 2;
      lo = Math.floor(mid - cap / 2);
      hi = lo + cap;
    }
    return hi > lo ? [lo, hi] : [0, 0];
  };
  const [x0, x1] = side(v.x0, v.x1, w);
  const [y0, y1] = side(v.y0, v.y1, h);
  return { x0, y0, x1, y1 };
}

/** The cells a target is made larger than the view it was asked for, so a view that grows or shrinks by a few cells does not make a target a frame. */
export const TARGET_SLACK = 64;

/**
 * The part of a rectangle the view can show, rounded outward to whole scene px (an effect cell is one scene px, so the cells at the view's edge are worked out whole): the part the cell
 * route works out and draws this frame. Undefined when none of it is in view.
 */
export function visiblePart(r: PxRect, v: PxView): PxRect | undefined {
  const x0 = Math.max(r.x, Math.floor(v.x0));
  const y0 = Math.max(r.y, Math.floor(v.y0));
  const x1 = Math.min(r.x + r.w, Math.ceil(v.x1));
  const y1 = Math.min(r.y + r.h, Math.ceil(v.y1));
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : undefined;
}

/** The size the cell target needs for a view: whole scene px of the view and a cell of margin each side, even (a dynamic texture is made even). */
export function targetSizeOf(v: PxView): { w: number; h: number } {
  const even = (n: number): number => n + (n % 2);
  return { w: even(Math.ceil(v.x1) - Math.floor(v.x0) + 2), h: even(Math.ceil(v.y1) - Math.floor(v.y0) + 2) };
}

/**
 * Whether the cell route is the cheaper one this frame: it works the water out once per cell the cameras see, the screen route once per pixel, so it pays where every visible camera
 * draws a cell as one pixel or more (`zoom` is a camera's canvas pixels per world unit, `scenePxPerWorld` the cells in one). A camera that sees more cells than it has pixels (the maze
 * peek's, fitted to a whole frame of the map; a phone's at the peek is about 0.3 of a pixel a cell) sends the frame to the screen route; no camera at all keeps the cell route.
 */
export function cellRoutePays(zooms: readonly number[], scenePxPerWorld: number): boolean {
  return zooms.every((z) => z >= scenePxPerWorld);
}

/**
 * Writes `value` into a mask of the scene's pixels (its width x height) wherever it is 0 and the pixel's own texel is water; what is in the mask already stays. In slices: a yield about every
 * 60,000 pixels written.
 */
export function* markWater(r: WaterReach, mask: Uint8Array, value: number): Generator<void, void, void> {
  // the first pixel of each texel column, one more for the end: the columns' order is the pixels'
  const col = new Int32Array(r.gw + 1).fill(r.width);
  for (let px = r.width - 1; px >= 0; px--) col[texelColOf(r, px)] = px;
  for (let t = r.gw - 1; t >= 0; t--) if (col[t]! > col[t + 1]!) col[t] = col[t + 1]!;
  let n = 0;
  for (let py = 0; py < r.height; py++) {
    const texels = texelRowOf(r, py) * r.gw;
    const row = py * r.width;
    for (let t = 0; t < r.gw; t++) {
      if (r.alpha[texels + t]! < 128) continue;
      for (let i = row + col[t]!; i < row + col[t + 1]!; i++) if (mask[i] === 0) mask[i] = value;
      n += r.cell;
    }
    if (n >= 60_000) {
      n = 0;
      yield;
    }
  }
}

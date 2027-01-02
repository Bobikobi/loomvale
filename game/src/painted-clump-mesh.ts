/**
 * A leafy bush drawn as one mesh (track #1310): its clumps (painted-clumps.ts) lie in one sheet a unit, and each clump is a few bands, one under the other, whose edges lean by the clump's own continuous lean, so a
 * gust moves a clump by the screen pixel and no frame of the bush is baked. Every quad costs the main thread a turn a frame, so there are few, and each is only as wide as its clump is there. At rest the picture is the drawn bush pixel for pixel.
 *
 * The geometry, the sheet and the follow rules are pure (no Phaser): the mesh object is handed in, so a test drives them with a fake. The sprite of the piece stays on the display list and
 * `visible`, because the shadow, the night's pool, the see-through and the grass read it; it is only kept from the camera's draw (the way hold-rows.ts keeps a foot row off), and
 * the mesh follows its tint, alpha, visibility and depth.
 */
import { BUSH_HOLD, rippleWeight, rowsOf, shiftWeight, type ClumpBush } from './painted-clumps';
import { flatNormals, HOLD_SHARE } from './painted-wind';

/** the tallest a mesh sheet may be (a unit with more bushes than this holds keeps its bushes whole): under every GPU's texture limit */
export const MESH_SHEET_MAX = 4096;

/** the widest a mesh sheet may be: a sheet is only as wide as its longest row */
export const MESH_SHEET_WIDE = 2048;

/** the width of a bush's strip in the sheet: its clumps' cells side by side, each as wide as the clump, a px of nothing between */
export const stripWidth = (b: Pick<ClumpBush, 'cells'>): number => b.cells.reduce((a, c) => a + c.w + 1, 0);

/** Lays the bushes' strips in rows of at most `most` px with a px between: where each strip starts, and the sheet's size. */
export function layoutMesh(bushes: readonly Pick<ClumpBush, 'h' | 'cells'>[], most: number = MESH_SHEET_WIDE): { at: { x: number; y: number }[]; wide: number; high: number } {
  const at: { x: number; y: number }[] = [];
  let px = 0;
  let py = 0;
  let row = 0;
  let wide = 1;
  for (const b of bushes) {
    const sw = stripWidth(b);
    if (px > 0 && px + sw > most) {
      px = 0;
      py += row + 1;
      row = 0;
    }
    at.push({ x: px, y: py });
    px += sw;
    wide = Math.max(wide, px);
    row = Math.max(row, b.h);
  }
  return { at, wide, high: py + row + 1 };
}

/**
 * Draws one bush's clumps into the colour and relief sheets at `at`: each clump in its own cell, its own pixels and the opaque pixels of its neighbours within the bleed. A blended pixel held by
 * several clumps is drawn by the first, so it is never drawn twice and never dropped.
 */
export function paintMesh(b: ClumpBush, at: { x: number; y: number }, outC: Uint8ClampedArray, outN: Uint8ClampedArray, outW: number): void {
  const { w, h, masks, cells } = b;
  for (const [j, m] of masks.entries()) {
    const cell = cells[j]!;
    for (let r = 0; r < h; r++)
      for (let c = cell.from; c < cell.from + cell.w; c++) {
        if (!m[r * w + c]) continue;
        const from = (r * w + c) * 4;
        // a blended pixel held by several clumps is drawn by the first that holds it only, so it is drawn once (twice it would be blended twice) and never dropped
        if ((b.colour[from + 3] ?? 0) < 250) {
          let first = 0;
          while (!masks[first]![r * w + c]) first++;
          if (first !== j) continue;
        }
        const to = ((at.y + r) * outW + at.x + cell.x + c - cell.from) * 4;
        for (let k = 0; k < 4; k++) outC[to + k] = b.colour[from + k] ?? 0;
        for (let k = 0; k < 4; k++) outN[to + k] = b.normal[from + k] ?? 0;
      }
  }
}

/** A clump sheet's blank relief: flat normals under every pixel. */
export const blankRelief = (w: number, h: number): Uint8ClampedArray => flatNormals(w * h);

/** the bands a clump bends in, above the quad of its held foot: between two edges a row leans by what lies between them, 0.02 screen px off the curve */
export const BANDS = 6;

export interface MeshGeometry {
  /** x, y, u, v for each vertex, four a quad: top left, top right, bottom left, bottom right */
  vertices: number[];
  /** the quads as Mesh2D's ordered triangles: a, b, c, page for two triangles each */
  indices: number[];
  /** the opaque rows of the bush: a lean moves none above `top` and none below `foot` */
  top: number;
  foot: number;
  /** the rows the bands meet at, from the top down, and each one's shares of lean, ripple and push, worked out once */
  edges: number[];
  lean: number[];
  ripple: number[];
  push: number[];
  /** each quad's clump, the edge at its top (the next is at its bottom), and its sides at rest */
  quads: { clump: number; edge: number; left: number; right: number }[];
}

/** The rows the bands meet at: the top, `BANDS` even steps down to where the held foot begins, and the last row's end. */
export function bandEdges(top: number, foot: number, hold: number): number[] {
  const held = Math.round(foot - hold * (foot - top));
  const out = new Set<number>();
  for (let i = 0; i <= BANDS; i++) out.add(top + Math.round(((held - top) * i) / BANDS));
  return [...out.add(foot + 1)];
}

/**
 * The mesh of one bush whose strip starts at `at` in a sheet `wide` x `high`: x from -w/2 to w/2 and y from -h to 0 about the bush's foot (the sprite's origin), the texture's v counting from
 * the bottom. `hold` is the share of its height that stands. At rest the strip's texels fall on the bush's pixels one to one.
 */
export function meshGeometry(b: Pick<ClumpBush, 'w' | 'h' | 'masks' | 'cells' | 'colour'>, at: { x: number; y: number }, wide: number, high: number, hold: number = BUSH_HOLD): MeshGeometry {
  const { w, h } = b;
  const { top, foot } = rowsOf(b.colour, w, h);
  const edges = bandEdges(top, foot, hold);
  const vertices: number[] = [];
  const indices: number[] = [];
  const quads: MeshGeometry['quads'] = [];
  for (const [clump, m] of b.masks.entries()) {
    const cell = b.cells[clump]!;
    for (let edge = 0; edge + 1 < edges.length; edge++) {
      const r0 = edges[edge]!;
      const r1 = edges[edge + 1]!;
      let lo = w;
      let hi = -1;
      for (let r = r0; r < r1; r++) for (let c = 0; c < w; c++) if (m[r * w + c]) { lo = Math.min(lo, c); hi = Math.max(hi, c); }
      if (hi < 0) continue;
      const left = lo - w / 2;
      const right = hi + 1 - w / 2;
      const u0 = (at.x + cell.x + lo - cell.from) / wide;
      const u1 = (at.x + cell.x + hi + 1 - cell.from) / wide;
      const tl = vertices.length / 4;
      for (const r of [r0, r1]) vertices.push(left, r - h, u0, 1 - (at.y + r) / high, right, r - h, u1, 1 - (at.y + r) / high);
      indices.push(tl, tl + 2, tl + 1, 0, tl + 2, tl + 1, tl + 3, 0);
      quads.push({ clump, edge, left, right });
    }
  }
  const share = (f: typeof shiftWeight): number[] => edges.map((r) => f(r, top, foot, hold));
  const push = edges.map((r) => shiftWeight(r, top, foot, HOLD_SHARE) ** 1.3);
  return { vertices, indices, top, foot, edges, lean: share(shiftWeight), ripple: share(rippleWeight), push, quads };
}

/** Moves each clump's bands by its lean, ripple and any walking push (art px): the edges' x only, in place. */
export function leanMesh(g: MeshGeometry, ks: readonly number[], qs?: readonly number[], pushes?: readonly number[]): void {
  for (let i = 0; i < g.quads.length; i++) {
    const { clump, edge, left, right } = g.quads[i]!;
    const k = ks[clump]!;
    const q = qs?.[clump] ?? 0;
    const upper = k * g.lean[edge]! + q * g.ripple[edge]!;
    const lower = k * g.lean[edge + 1]! + q * g.ripple[edge + 1]!;
    const at = i * 16;
    g.vertices[at] = left + upper;
    g.vertices[at + 4] = right + upper;
    g.vertices[at + 8] = left + lower;
    g.vertices[at + 12] = right + lower;
  }
  if (!pushes) return;
  for (let i = 0; i < g.quads.length; i++) {
    const { clump, edge } = g.quads[i]!;
    const push = pushes[clump]!;
    if (push === 0) continue;
    const upper = push * g.push[edge]!;
    const lower = push * g.push[edge + 1]!;
    const at = i * 16;
    g.vertices[at] = g.vertices[at]! + upper;
    g.vertices[at + 4] = g.vertices[at + 4]! + upper;
    g.vertices[at + 8] = g.vertices[at + 8]! + lower;
    g.vertices[at + 12] = g.vertices[at + 12]! + lower;
  }
}

/** What the mesh needs of a Mesh2D (a fake in a test). */
export interface MeshLike {
  tint: number;
  setVisible(on: boolean): unknown;
  setAlpha(a: number): unknown;
  setDepth(d: number): unknown;
  destroy(): void;
}

/** What it needs of the piece's sprite: the camera's bit that keeps it from being drawn (Phaser's own per-camera switch, which leaves it `visible`). */
export interface SpriteLike {
  cameraFilter: number;
}

/**
 * One drawn bush: the mesh, and the sprite it stands in for. The sprite stays on the display list for what reads it and is kept off the camera while the mesh is what shows; the mesh
 * follows the sprite's tint, alpha, visibility and depth through the setters below, which the piece's own setters call.
 *
 * - `want`: the sprite's visibility (the streaming shows and hides it); `reach`: the bush is near the view (a bush out of view is not submitted, and its lean is not worked out);
 * - `see`: the see-through mask is on the sprite: the mask is a filter of the sprite, so while it lasts the sprite is drawn, with its own lean, and the mesh is not.
 */
export class BushMesh {
  private want: boolean;
  private reach = false;
  /** whether the camera bit on the sprite is ours (set by us, so only we give it back) */
  private held = false;

  constructor(
    readonly mesh: MeshLike,
    private readonly spr: SpriteLike & { visible: boolean },
    private readonly camera: number,
    readonly geometry: MeshGeometry,
    /** whether the mask is on the sprite already: a bush's mesh comes in with the wind, some time after the sprite, and she may stand behind it by then (a mesh drawn over an open window hides it) */
    private seeing: boolean,
  ) {
    this.want = spr.visible;
    this.apply();
  }

  get see(): boolean {
    return this.seeing;
  }

  /** whether the mesh is the one drawn now */
  get drawn(): boolean {
    return this.want && this.reach && !this.seeing;
  }

  setTint(rgb: number): void {
    this.mesh.tint = rgb;
  }

  setAlpha(a: number): void {
    this.mesh.setAlpha(a);
  }

  setDepth(d: number): void {
    this.mesh.setDepth(d);
  }

  setVisible(on: boolean): void {
    this.want = on;
    this.apply();
  }

  /** the bush came within the view's reach or left it */
  setReach(near: boolean): void {
    if (near === this.reach) return;
    this.reach = near;
    this.apply();
  }

  /** the see-through mask went on or off the sprite */
  setSee(on: boolean): void {
    if (on === this.seeing) return;
    this.seeing = on;
    this.apply();
  }

  /** the clumps' leans, ripples and any walking pushes now (art px, one each) */
  lean(ks: readonly number[], qs?: readonly number[], pushes?: readonly number[]): void {
    leanMesh(this.geometry, ks, qs, pushes);
  }

  destroy(): void {
    if (this.held) this.spr.cameraFilter &= ~this.camera;
    this.held = false;
    this.mesh.destroy();
  }

  private apply(): void {
    this.mesh.setVisible(this.drawn);
    // the sprite is kept off the camera while the mesh may be the one shown (a bush out of reach keeps its sprite, so a camera that jumps shows a bush at once); it is drawn again for the see-through
    const keep = this.reach && !this.seeing;
    if (keep && !this.held && !(this.spr.cameraFilter & this.camera)) {
      this.spr.cameraFilter |= this.camera;
      this.held = true;
    } else if (!keep && this.held) {
      this.spr.cameraFilter &= ~this.camera;
      this.held = false;
    }
  }
}

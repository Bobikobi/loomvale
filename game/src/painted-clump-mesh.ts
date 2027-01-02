/**
 * A leafy bush drawn as one mesh (track #1310): its clumps (painted-clumps.ts) are strips of rows in one sheet a unit, and each row's vertices lean by the clump's own continuous lean, so a
 * gust moves a clump by the screen pixel and no frame of the bush is baked. At rest the picture is the drawn bush pixel for pixel.
 *
 * The geometry, the sheet and the follow rules are pure (no Phaser): the mesh object is handed in, so a test drives them with a fake. The sprite of the piece stays on the display list and
 * `visible`, because the shadow, the night's pool, the see-through and the grass read it; it is only kept from the camera's draw (the way hold-rows.ts keeps a foot row off), and
 * the mesh follows its tint, alpha, visibility and depth.
 */
import { rippleWeight, rowsOf, shiftWeight, type ClumpBush } from './painted-clumps';
import { flatNormals } from './painted-wind';

/** the tallest a mesh sheet may be (a unit with more bushes than this holds keeps its bushes whole): under every GPU's texture limit */
export const MESH_SHEET_MAX = 4096;

/** the width of a bush's strip in the sheet: its clumps side by side, a px of nothing between */
export const stripWidth = (b: Pick<ClumpBush, 'w' | 'masks'>): number => b.masks.length * (b.w + 1);

/** Lays the bushes' strips in rows of `wide` px with a px between: where each strip starts, and the sheet's height. */
export function layoutMesh(bushes: readonly Pick<ClumpBush, 'w' | 'h' | 'masks'>[], wide: number): { at: { x: number; y: number }[]; high: number } {
  const at: { x: number; y: number }[] = [];
  let px = 0;
  let py = 0;
  let row = 0;
  for (const b of bushes) {
    const sw = stripWidth(b);
    if (px + sw + 1 > wide) {
      px = 0;
      py += row + 1;
      row = 0;
    }
    at.push({ x: px, y: py });
    px += sw + 1;
    row = Math.max(row, b.h);
  }
  return { at, high: py + row + 1 };
}

/**
 * Draws one bush's clumps into the colour and relief sheets at `at`: clump j at x + j * (w + 1), its own pixels and the opaque pixels of its neighbours within the bleed. A blended pixel held by
 * several clumps is drawn by the first, so it is never drawn twice and never dropped.
 */
export function paintMesh(b: ClumpBush, at: { x: number; y: number }, outC: Uint8ClampedArray, outN: Uint8ClampedArray, outW: number): void {
  const { w, h, masks } = b;
  const n = masks.length;
  for (let j = 0; j < n; j++) {
    const m = masks[j]!;
    for (let r = 0; r < h; r++)
      for (let c = 0; c < w; c++) {
        if (!m[r * w + c]) continue;
        const from = (r * w + c) * 4;
        // a blended pixel held by several clumps is drawn by the first that holds it only, so it is drawn once (twice it would be blended twice) and never dropped
        if ((b.colour[from + 3] ?? 0) < 250) {
          let first = 0;
          while (!masks[first]![r * w + c]) first++;
          if (first !== j) continue;
        }
        const to = ((at.y + r) * outW + at.x + j * (w + 1) + c) * 4;
        for (let k = 0; k < 4; k++) outC[to + k] = b.colour[from + k] ?? 0;
        for (let k = 0; k < 4; k++) outN[to + k] = b.normal[from + k] ?? 0;
      }
  }
}

/** A clump sheet's blank relief: flat normals under every pixel. */
export const blankRelief = (w: number, h: number): Uint8ClampedArray => flatNormals(w * h);

export interface MeshGeometry {
  /** x, y, u, v for each vertex: clump j's row r has a vertex at each side, (j * (h + 1) + r) * 2 and the next */
  vertices: number[];
  /** the quads as Mesh2D's ordered triangles: a, b, c, page for two triangles each */
  indices: number[];
  /** the opaque rows of the bush: a lean moves none above `top` and none below `foot` */
  top: number;
  foot: number;
  /** each row's share of a lean and of the ripple, h + 1 of each, worked out once */
  lean: Float32Array;
  ripple: Float32Array;
  quads: number;
}

/**
 * The mesh of one bush whose strip starts at `at` in a sheet `wide` x `high`: x from -w/2 to w/2 and y from -h to 0 about the bush's foot (the sprite's origin), the texture's v counting from
 * the bottom. `hold` is the share of its height that stands (a bush's when left out). At rest the strip's texels fall on the bush's pixels one to one.
 */
export function meshGeometry(b: Pick<ClumpBush, 'w' | 'h' | 'masks' | 'colour'>, at: { x: number; y: number }, wide: number, high: number, hold?: number): MeshGeometry {
  const { w, h } = b;
  const n = b.masks.length;
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j < n; j++) {
    const v0 = vertices.length / 4;
    const x0 = at.x + j * (w + 1);
    for (let r = 0; r <= h; r++) {
      const v = 1 - (at.y + r) / high;
      vertices.push(-w / 2, -h + r, x0 / wide, v, w / 2, -h + r, (x0 + w) / wide, v);
    }
    for (let r = 0; r < h; r++) {
      const tl = v0 + r * 2;
      indices.push(tl, tl + 2, tl + 1, 0, tl + 2, tl + 1, tl + 3, 0);
    }
  }
  const { top, foot } = rowsOf(b.colour, w, h);
  const share = (f: typeof shiftWeight): Float32Array => Float32Array.from({ length: h + 1 }, (_, r) => f(r, top, foot, hold));
  return { vertices, indices, top, foot, lean: share(shiftWeight), ripple: share(rippleWeight), quads: n * h };
}

/** Moves each clump's rows to its lean and its ripple now (art px, one of each a clump): the rows' x only, in place. */
export function leanMesh(g: MeshGeometry, w: number, h: number, ks: readonly number[], qs?: readonly number[]): void {
  for (let j = 0; j < ks.length; j++) {
    const k = ks[j]!;
    const q = qs?.[j] ?? 0;
    let at = j * (h + 1) * 8;
    for (let r = 0; r <= h; r++, at += 8) {
      const by = k * g.lean[r]! + q * g.ripple[r]!;
      g.vertices[at] = by - w / 2;
      g.vertices[at + 4] = by + w / 2;
    }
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
    private readonly w: number,
    private readonly h: number,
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

  /** the clumps' leans and ripples now (art px, one each) */
  lean(ks: readonly number[], qs?: readonly number[]): void {
    leanMesh(this.geometry, this.w, this.h, ks, qs);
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

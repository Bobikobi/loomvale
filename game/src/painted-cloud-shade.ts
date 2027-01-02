/**
 * Cloud shade over the painted ground (public #1028 F5): soft shadows of clouds drift across the plate by day, under every standing
 * object and the figure, above the ground. The classic door's ink and darkest value (sky.ts: `#172a52` at 34%) on a patch of this door's own,
 * because the classic patch (192 world units, a view is 160 wide, a rim of about two units) read here as a lattice of identical hard blocks:
 *   - the patch is wrapped gradient noise, 768 world units a side, with a rim of some twenty units from clear to whole;
 *   - the sun sets the strength: none at night, little at dawn and dusk, all of it by the late morning (`shadeStrength`, from the hour's `elev`);
 *   - the wind sets the drift: the world table's wind, its direction and its speed against the engine's default front, so a still world
 *     holds its clouds still and the default wind gives the classic door's own drift (`driftStep`);
 *   - the shade is cut to the land's rectangle, anchored on the world's own grid, so two lands that meet show one sky (`shadeCells`).
 * The functions are pure; `CloudShade` is the thin Phaser part (a few images of one baked patch, cropped, one batch). It never reads or
 * writes the plate, so the figure's rim (`groundUnder` reads the static plate) does not see it.
 */
import type * as Phaser from 'phaser';

import { CLOUD_ALPHA, CLOUD_DRIFT, CLOUD_INK } from './sky';
import { LIFT, cloudDepth } from './painted-sun';
import { FIGURE_ART } from './wind-field';

/** Where the layer stands: over the ground (0.5) and its wall shade (0.53 is the next), under the walls (0.55) and everything that stands. */
export const SHADE_DEPTH = 0.52;
/** The sun's height (the table's `elev`) at which the shade begins and at which it is whole: no shade below the first, all of it from the second. */
export const SHADE_ELEV = { from: 0.1, whole: 0.6 } as const;

/** The patch's side in world units: wide enough that a view (160 units) never holds two of the same cloud. */
export const SHADE_TILE = 768;
/** World units a baked pixel covers: the rim is soft, so a coarse patch filtered smooth carries it. */
export const SHADE_TEXEL = 2;
/** The patch in baked pixels, and the texture with its border of one pixel, which carries the far side so that repeats meet without a seam. */
const TEX = SHADE_TILE / SHADE_TEXEL;
export const SHADE_TEX = TEX + 2;
const SIDE = SHADE_TILE;
/** The noise's octaves: lattice cell in world units (each divides the patch, so it wraps) and weight. */
const OCTAVES = [[128, 0.64], [64, 0.26], [32, 0.1]] as const;
const SEED = 7;
/** The noise level at a cloud's half shade (about three tenths of the sky is at half or more: a few clouds), and half the rim in noise levels. */
const BAR = 0.082;
const RIM = 0.1;
/** `Phaser.Textures.FilterMode.LINEAR`, by its number: this module takes Phaser's types only, so a test can read its pixels. */
const LINEAR = 0;
/** Longest step of the clock the drift takes, ms: a stalled tab does not throw the sky across the land. */

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** Each octave's gradients, one per lattice point of its patch, as `cos, sin` pairs: worked out once, so a row of the bake is a few sums. */
const GRADIENTS: Float64Array[] = OCTAVES.map(([cell], octave) => {
  const n = SHADE_TILE / cell;
  const out = new Float64Array(2 * n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(octave + SEED, 1442695041)) >>> 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
      const a = (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 2 * Math.PI;
      out.set([Math.cos(a), Math.sin(a)], 2 * (j * n + i));
    }
  }
  return out;
});

/** Gradient noise at a world point inside the patch, on one octave's lattice, which wraps with the patch. */
function noise(x: number, y: number, octave: number): number {
  const cell = OCTAVES[octave]![0];
  const g = GRADIENTS[octave]!;
  const n = SHADE_TILE / cell;
  const i = Math.floor(x / cell);
  const j = Math.floor(y / cell);
  const fx = x / cell - i;
  const fy = y / cell - j;
  const i1 = (i + 1) % n;
  const row = j * n;
  const next = ((j + 1) % n) * n;
  const tl = g[2 * (row + i)]! * fx + g[2 * (row + i) + 1]! * fy;
  const tr = g[2 * (row + i1)]! * (fx - 1) + g[2 * (row + i1) + 1]! * fy;
  const bl = g[2 * (next + i)]! * fx + g[2 * (next + i) + 1]! * (fy - 1);
  const br = g[2 * (next + i1)]! * (fx - 1) + g[2 * (next + i1) + 1]! * (fy - 1);
  const u = fade(fx);
  const top = tl + u * (tr - tl);
  return top + fade(fy) * (bl + u * (br - bl) - top);
}

/** The rows `y0` up to `y1` of the texture (`SHADE_TEX` a side, the border included) as RGBA bytes: the ink at the cloud's own strength. */
export function shadeRows(out: Uint8ClampedArray, y0: number, y1: number): void {
  const at = (k: number): number => (((k - 1 + TEX) % TEX) + 0.5) * SHADE_TEXEL;
  for (let y = y0; y < y1; y++) {
    for (let x = 0; x < SHADE_TEX; x++) {
      let f = 0;
      for (let o = 0; o < OCTAVES.length; o++) f += OCTAVES[o]![1] * noise(at(x), at(y), o);
      const t = Math.min(1, Math.max(0, (f - BAR + RIM) / (2 * RIM)));
      const i = 4 * (y * SHADE_TEX + x);
      out[i] = CLOUD_INK[0];
      out[i + 1] = CLOUD_INK[1];
      out[i + 2] = CLOUD_INK[2];
      out[i + 3] = Math.round(CLOUD_ALPHA * t * t * (3 - 2 * t));
    }
  }
}

/** The whole texture at once (the layer bakes it a few rows a frame). */
export function shadePixels(): Uint8ClampedArray {
  const out = new Uint8ClampedArray(SHADE_TEX * SHADE_TEX * 4);
  shadeRows(out, 0, SHADE_TEX);
  return out;
}

/** How much of its full shade the sky casts at a sun height: 0 at night (the table's night rows stand at 0.05), rising smoothly to 1. */
export function shadeStrength(elev: number): number {
  const t = Math.min(1, Math.max(0, (elev - SHADE_ELEV.from) / (SHADE_ELEV.whole - SHADE_ELEV.from)));
  return t * t * (3 - 2 * t);
}

/** World units a second the shade drifts at the engine's default front: the classic door's own drift. */
const DRIFT = Math.hypot(CLOUD_DRIFT.x, CLOUD_DRIFT.y);

/** Accumulated drift wraps at the seam of the existing cloud tile. */
export function driftStep(at: readonly [number, number], x: number, y: number): [number, number] {
  const k = DRIFT / (2.5 * FIGURE_ART);
  const wrap = (v: number): number => ((v % SIDE) + SIDE) % SIDE;
  return [wrap(at[0] + x * k), wrap(at[1] + y * k)];
}

export interface ShadeCell {
  /** where the patch's own corner stands for this repeat, in world units (the image's origin: the crop is drawn where it lies on the patch) */
  px: number;
  py: number;
  /** the crop of the patch it shows, in baked pixels of the patch (the texture's border not counted) */
  cx: number;
  cy: number;
  cw: number;
  ch: number;
}

/**
 * The cells that cover a rectangle of the world (`x`, `y`, `w`, `h` in world units) with the patch drifted by `off`: the patch repeats on the world's
 * own grid, each repeat cropped to the rectangle, so the cells touch and never overlap (a translucent shade doubles where two copies overlap).
 */
export function shadeCells(rect: { x: number; y: number; w: number; h: number }, off: readonly [number, number]): ShadeCell[] {
  const out: ShadeCell[] = [];
  const clamp = (v: number): number => Math.min(TEX, Math.max(0, Math.round(v / SHADE_TEXEL)));
  const i0 = Math.floor((rect.x - off[0]) / SIDE);
  const j0 = Math.floor((rect.y - off[1]) / SIDE);
  for (let j = j0; off[1] + j * SIDE < rect.y + rect.h; j++) {
    for (let i = i0; off[0] + i * SIDE < rect.x + rect.w; i++) {
      const px = off[0] + i * SIDE;
      const py = off[1] + j * SIDE;
      const cx = clamp(rect.x - px);
      const cy = clamp(rect.y - py);
      const cw = clamp(rect.x + rect.w - px) - cx;
      const ch = clamp(rect.y + rect.h - py) - cy;
      if (cw > 0 && ch > 0) out.push({ px, py, cx, cy, cw, ch });
    }
  }
  return out;
}

/** The layer: the patch baked a few rows a frame (the classic door's way), then a pool of cropped images of it, moved and faded each frame. */
export class CloudShade {
  private readonly out = new Uint8ClampedArray(SHADE_TEX * SHADE_TEX * 4);
  private rows = 0;
  private baked = false;
  private readonly images: Phaser.GameObjects.Image[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly noCast: Set<Phaser.GameObjects.GameObject>,
    /** the land's rectangle in world units */
    private readonly rect: { x: number; y: number; w: number; h: number },
    /** where the patch's corner lies before the wind has moved it, in world units */
    private off: [number, number] = [0, 0],
  ) { this.home = [...off]; }

  /** One frame: bake a little more of the patch while it is unbaked, then drift it on the wind and fade it with the sun. `elev` is the hour's sun height. */
  private readonly home: [number, number];

  step(drift: readonly [number, number], elev: number): void {
    const strength = shadeStrength(elev) * this.cover;
    this.strength = strength;
    // a second mount of the land finds the patch already in the texture manager
    if (!this.baked && this.scene.textures.exists('painted:cloud-shade')) this.baked = true;
    if (!this.baked) {
      // a few rows a frame from the first, so the patch is whole long before the first morning's shade is wanted
      this.bake(1.5);
      return;
    }
    this.off = driftStep(this.home, drift[0], drift[1]);
    const active = this.active;
    const x = active ? Math.round(this.off[0] * 2) : 0;
    const y = active ? Math.round(this.off[1] * 2) : 0;
    const depth = active ? 1 + Math.round(this.strength * 20) : 0;
    if (x !== this.liftX || y !== this.liftY || depth !== this.liftDepth) {
      this.liftX = x;
      this.liftY = y;
      this.liftDepth = depth;
      this.liftRevision++;
    }
    const cells = strength > 0 && this.on ? shadeCells(this.rect, this.off) : [];
    for (let k = 0; k < Math.max(cells.length, this.images.length); k++) {
      const cell = cells[k];
      if (!cell) {
        this.images[k]?.setVisible(false);
        continue;
      }
      const img = (this.images[k] ??= this.makeImage());
      // one pixel in, past the texture's border
      img.setCrop(cell.cx + 1, cell.cy + 1, cell.cw, cell.ch).setPosition(cell.px - SHADE_TEXEL, cell.py - SHADE_TEXEL).setAlpha(strength).setVisible(true);
    }
  }

  /** False under an overcast sky or on a clear day: no patch is drawn and none lifts a shadow (one even light). */
  private on = true;
  liftRevision = 0;
  private liftX = 0;
  private liftY = 0;
  private liftDepth = 0;
  /** The sun's cloud strength at the last step (shadeStrength of the hour), 0 to 1. */
  private strength = 0;
  /** The patch's alpha at each baked pixel, kept for the point reads and the lift (read from the texture, so a second mount reads what the first baked). */
  private alpha?: Uint8ClampedArray;
  /** The patch as a white mask on a canvas of its own, its alpha the cloud's whole depth (0 to 255 for 0 to CLOUD_ALPHA): what cuts a shadow's alpha where a cloud lies. */
  private mask?: HTMLCanvasElement;

  /** Turns the patches on or off with the sky (weather and the day's cover): off, every image hides and the depth reads 0. */
  private cover = 1;

  setOn(on: boolean, cover = 1): void {
    this.cover = cover;
    if (this.on === on) return;
    this.on = on;
    if (!on) for (const img of this.images) img.setVisible(false);
  }

  /** Whether any cloud lies over the land now. */
  get active(): boolean {
    return this.on && this.strength > 0 && this.baked;
  }

  /** The patch's alpha, read once from the baked texture. */
  private read(): Uint8ClampedArray | undefined {
    if (this.alpha) return this.alpha;
    const tex = this.scene.textures.exists('painted:cloud-shade') ? (this.scene.textures.get('painted:cloud-shade') as Phaser.Textures.CanvasTexture) : undefined;
    const ctx = tex?.getContext?.();
    if (!tex || !ctx) return undefined;
    const data = ctx.getImageData(0, 0, SHADE_TEX, SHADE_TEX).data;
    const a = new Uint8ClampedArray(SHADE_TEX * SHADE_TEX);
    for (let i = 0; i < a.length; i++) a[i] = data[4 * i + 3]!;
    this.alpha = a;
    return a;
  }

  /**
   * The depth of the cloud over a world point now, 0 to 1 (painted-sun.ts cloudDepth): the patch read at the point, filtered the way the layer draws it. 0 where no cloud is drawn.
   * The patch repeats every SHADE_TILE units from the drift's offset; baked pixel i (the texture's border is pixel 0) covers the SHADE_TEXEL units from i x SHADE_TEXEL, its centre half a pixel in.
   */
  depthAt(x: number, y: number): number {
    if (!this.active) return 0;
    const a = this.read();
    if (!a) return 0;
    const wrap = (v: number): number => ((v % SIDE) + SIDE) % SIDE;
    const u = wrap(x - this.off[0]) / SHADE_TEXEL - 0.5;
    const v = wrap(y - this.off[1]) / SHADE_TEXEL - 0.5;
    const i0 = Math.floor(u);
    const j0 = Math.floor(v);
    const fx = u - i0;
    const fy = v - j0;
    const at = (i: number, j: number): number => a[(((j % TEX) + TEX) % TEX + 1) * SHADE_TEX + (((i % TEX) + TEX) % TEX + 1)]!;
    const top = at(i0, j0) * (1 - fx) + at(i0 + 1, j0) * fx;
    const bottom = at(i0, j0 + 1) * (1 - fx) + at(i0 + 1, j0 + 1) * fx;
    return cloudDepth(top * (1 - fy) + bottom * fy, this.strength);
  }

  /** What changes the lift: the patch's offset on a half unit and the sun's strength on a twentieth. A shadow canvas is cut again only when this moves. */
  liftKey(): string {
    return this.active ? `${Math.round(this.off[0] * 2)},${Math.round(this.off[1] * 2)},${Math.round(this.strength * 20)}` : '';
  }

  /**
   * Cuts the clouds' depth out of a shadow canvas: where a cloud lies the shadow's alpha is multiplied by 1 - LIFT x depth (destination-out of the mask at that alpha), so a shadow fades under a cloud
   * to the overcast floor and nothing else on the canvas is touched. `ctx` is the canvas of a plane laid at world (x0, y0), `density` canvas pixels a world unit.
   */
  paintLift(ctx: CanvasRenderingContext2D, x0: number, y0: number, density: number): void {
    if (!this.active) return;
    const a = this.read();
    if (!a) return;
    if (!this.mask) {
      const c = document.createElement('canvas');
      c.width = TEX;
      c.height = TEX;
      const m = c.getContext('2d')!;
      const img = m.createImageData(TEX, TEX);
      for (let j = 0; j < TEX; j++) {
        for (let i = 0; i < TEX; i++) {
          const k = 4 * (j * TEX + i);
          img.data[k] = img.data[k + 1] = img.data[k + 2] = 255;
          img.data[k + 3] = Math.round((255 * Math.min(CLOUD_ALPHA, a[(j + 1) * SHADE_TEX + i + 1]!)) / CLOUD_ALPHA);
        }
      }
      m.putImageData(img, 0, 0);
      this.mask = c;
    }
    const w = ctx.canvas.width / density;
    const h = ctx.canvas.height / density;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = LIFT * this.strength;
    ctx.imageSmoothingEnabled = true;
    const i0 = Math.floor((x0 - this.off[0]) / SIDE);
    const j0 = Math.floor((y0 - this.off[1]) / SIDE);
    for (let j = j0; this.off[1] + j * SIDE < y0 + h; j++) {
      for (let i = i0; this.off[0] + i * SIDE < x0 + w; i++) {
        ctx.drawImage(this.mask, (this.off[0] + i * SIDE - x0) * density, (this.off[1] + j * SIDE - y0) * density, SIDE * density, SIDE * density);
      }
    }
    ctx.restore();
  }

  private makeImage(): Phaser.GameObjects.Image {
    const img = this.scene.add.image(0, 0, 'painted:cloud-shade').setOrigin(0).setScale(SHADE_TEXEL).setDepth(SHADE_DEPTH);
    this.noCast.add(img);
    return img;
  }

  /** Bakes rows of the patch for up to `budgetMs`, and gives the texture to the manager when it is whole. */
  private bake(budgetMs: number): void {
    const t0 = performance.now();
    do {
      const to = Math.min(SHADE_TEX, this.rows + 4);
      shadeRows(this.out, this.rows, to);
      this.rows = to;
    } while (this.rows < SHADE_TEX && performance.now() - t0 < budgetMs);
    if (this.rows < SHADE_TEX) return;
    this.baked = true;
    if (this.scene.textures.exists('painted:cloud-shade')) return;
    const tex = this.scene.textures.createCanvas('painted:cloud-shade', SHADE_TEX, SHADE_TEX);
    if (!tex) return;
    const ctx = tex.getContext();
    const data = ctx.createImageData(SHADE_TEX, SHADE_TEX);
    data.data.set(this.out);
    ctx.putImageData(data, 0, 0);
    tex.refresh();
    // the game draws whole pixels; this layer is shade laid over them, filtered smooth
    tex.setFilter(LINEAR);
  }
}

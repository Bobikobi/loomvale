/**
 * Cloud shade over the painted ground (public #1028 F5): soft shadows of clouds drift across the plate by day, under every standing
 * object and the figure, above the ground. The classic door has had them since 20.10 (sky.ts: one 192 world unit patch of `#172a52` at
 * 34%, baked from `cloudField`); this reuses that patch and that field, and adds three things the painted door needs:
 *   - the sun sets the strength: none at night, little at dawn and dusk, all of it by the late morning (`shadeStrength`, from the hour's `elev`);
 *   - the wind sets the drift: the world table's wind, its direction and its speed against the engine's default front, so a still world
 *     holds its clouds still and the default wind gives the classic door's own drift (`driftStep`);
 *   - the shade is cut to the land's rectangle, anchored on the world's own grid, so two lands that meet show one sky (`shadeCells`).
 * The functions are pure; `CloudShade` is the thin Phaser part (a few images of one baked patch, cropped, one batch). It never reads or
 * writes the plate, so the figure's rim (`groundUnder` reads the static plate) does not see it.
 */
import type * as Phaser from 'phaser';

import { AIR_DENSITY, CLOUD_DRIFT, CLOUD_TILE, cloudRows } from './sky';
import { WIND_NONE, type Wind } from './wind';

/** How much of the sky the painted lands carry: the "a few clouds" weight of sky.ts `CLOUD_BUCKETS` (the day's own cover is not read here yet). */
export const SHADE_COVER = 0.55;
/** Where the layer stands: over the ground (0.5) and its wall shade (0.53 is the next), under the walls (0.55) and everything that stands. */
export const SHADE_DEPTH = 0.52;
/** The sun's height (the table's `elev`) at which the shade begins and at which it is whole: no shade below the first, all of it from the second. */
export const SHADE_ELEV = { from: 0.1, whole: 0.6 } as const;

/** The patch's side in world units, and in baked pixels. */
const SIDE = CLOUD_TILE;
const TEX = CLOUD_TILE * AIR_DENSITY;
/** Longest step of the clock the drift takes, ms: a stalled tab does not throw the sky across the land. */
const MAX_STEP_MS = 100;

/** How much of its full shade the sky casts at a sun height: 0 at night (the table's night rows stand at 0.05), rising smoothly to 1. */
export function shadeStrength(elev: number): number {
  const t = Math.min(1, Math.max(0, (elev - SHADE_ELEV.from) / (SHADE_ELEV.whole - SHADE_ELEV.from)));
  return t * t * (3 - 2 * t);
}

/** World units a second the shade drifts at the engine's default front: the classic door's own drift. */
const DRIFT = Math.hypot(CLOUD_DRIFT.x, CLOUD_DRIFT.y);

/**
 * The patch's offset after `dtMs` of the clock on `wind`, in world units, kept inside one patch: the shade moves the way the wind goes
 * (x right, y down) at the classic drift scaled by the world's front speed against the default one. A wind of no speed leaves it where it is.
 */
export function driftStep(at: readonly [number, number], wind: Pick<Wind, 'x' | 'y' | 'speed'>, dtMs: number): [number, number] {
  const len = Math.hypot(wind.x, wind.y);
  const dt = Math.min(MAX_STEP_MS, Math.max(0, dtMs)) / 1000;
  const k = len > 1e-9 ? (DRIFT * (wind.speed / WIND_NONE[2]) * dt) / len : 0;
  const wrap = (v: number): number => ((v % SIDE) + SIDE) % SIDE;
  return [wrap(at[0] + wind.x * k), wrap(at[1] + wind.y * k)];
}

export interface ShadeCell {
  /** where the patch's own corner stands for this repeat, in world units (the image's origin: the crop is drawn where it lies on the patch) */
  px: number;
  py: number;
  /** the crop of the patch it shows, in baked pixels */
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
  const clamp = (v: number): number => Math.min(TEX, Math.max(0, Math.round(v * AIR_DENSITY)));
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
  private readonly out = new Uint8ClampedArray(TEX * TEX * 4);
  private rows = 0;
  private baked = false;
  private off: [number, number] = [0, 0];
  private readonly images: Phaser.GameObjects.Image[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly noCast: Set<Phaser.GameObjects.GameObject>,
    /** the land's rectangle in world units */
    private readonly rect: { x: number; y: number; w: number; h: number },
  ) {}

  /** One frame: bake a little more of the patch while it is unbaked, then drift it on the wind and fade it with the sun. `elev` is the hour's sun height. */
  step(dtMs: number, wind: Wind, elev: number): void {
    const strength = shadeStrength(elev);
    // a second mount of the land finds the patch already in the texture manager
    if (!this.baked && this.scene.textures.exists('painted:cloud-shade')) this.baked = true;
    if (!this.baked) {
      // a few rows a frame from the first, so the patch is whole long before the first morning's shade is wanted
      this.bake(1.5);
      return;
    }
    this.off = driftStep(this.off, wind, dtMs);
    const cells = strength > 0 ? shadeCells(this.rect, this.off) : [];
    for (let k = 0; k < Math.max(cells.length, this.images.length); k++) {
      const cell = cells[k];
      if (!cell) {
        this.images[k]?.setVisible(false);
        continue;
      }
      const img = (this.images[k] ??= this.makeImage());
      img.setCrop(cell.cx, cell.cy, cell.cw, cell.ch).setPosition(cell.px, cell.py).setAlpha(strength).setVisible(true);
    }
  }

  private makeImage(): Phaser.GameObjects.Image {
    const img = this.scene.add.image(0, 0, 'painted:cloud-shade').setOrigin(0).setScale(1 / AIR_DENSITY).setDepth(SHADE_DEPTH);
    this.noCast.add(img);
    return img;
  }

  /** Bakes rows of the patch for up to `budgetMs`, and gives the texture to the manager when it is whole. */
  private bake(budgetMs: number): void {
    const t0 = performance.now();
    do {
      const to = Math.min(TEX, this.rows + 8);
      cloudRows(this.out, TEX, SHADE_COVER, this.rows, to);
      this.rows = to;
    } while (this.rows < TEX && performance.now() - t0 < budgetMs);
    if (this.rows < TEX) return;
    this.baked = true;
    if (this.scene.textures.exists('painted:cloud-shade')) return;
    const tex = this.scene.textures.createCanvas('painted:cloud-shade', TEX, TEX);
    if (!tex) return;
    const ctx = tex.getContext();
    const data = ctx.createImageData(TEX, TEX);
    data.data.set(this.out);
    ctx.putImageData(data, 0, 0);
    tex.refresh();
  }
}

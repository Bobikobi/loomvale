/**
 * The kit's trees, logs and berry bush in the painting's own colours, with each tree kind its own tone, on a painted land (the owner's pick of 06.12, S2b "Take 2", and his notes of 22:12 and
 * 22:4x; the rules are in painted-bark-core.ts, pure and tested). The thin Phaser part: for a kit piece placed in the land, one recoloured copy of its texture (made once per piece and per
 * variant, the first time one stands in the land) takes the place of the kit's own. The copy is a bundle sprite of its own (the kit's entry, copied under the copy's key), so everything that
 * reads a kit piece by its key (its density and size, its feet, its shadow) reads the same numbers; its alpha is the kit's, so the shadow it throws is the kit's.
 * Two callers: `dress`, once, for what the land has placed when it lights its kit; and `skin`, for a tree that changes its picture (an oak that is felled becomes a stump, then a sapling).
 */
import * as Phaser from 'phaser';
import { app } from './app';
import { familyOf } from './nodedrawing';
import barkData from './painted-bark.json';
import { SPREAD, barkNameOf, kindOf, readBarkSet, recolour, shiftTrunk, trunkShift, variantOf, type BarkSet, type RawBarkSet, type Recoloured } from './painted-bark-core';

/** the bark data a place gives, by scene id (painted-bark.json: docs/art/reuse/painted-bark/ramps.py writes the ramps, the kinds are written by hand); undefined for a land that has none */
export function barkSetOf(sceneId: string): BarkSet | undefined {
  const raw = (barkData as unknown as Record<string, RawBarkSet | undefined>)[sceneId];
  return raw && readBarkSet(raw);
}

export class PaintedBark {
  readonly base = new Map<string, Recoloured | null>();
  /** milliseconds spent making the copies, and how many (a rig reads them) */
  spent = 0;
  made = 0;

  constructor(private readonly textures: Phaser.Textures.TextureManager, private readonly set: BarkSet, private readonly spread = SPREAD) {}

  /** The key a kit piece is drawn from at a place (world units): its own, or the recoloured copy for its kind and its tree's variant. */
  skin(key: string, x: number, y: number): string {
    const name = barkNameOf(familyOf(app.bundle, key));
    if (!name) return key;
    const kind = kindOf(this.set, name);
    if (!kind) return key;
    const v = kind.spread > 0 ? variantOf(x, y) : 0;
    const nk = `bark${v}:${key}`;
    if (this.textures.exists(nk) || this.make(key, name, nk, v)) return nk;
    return key;
  }

  /** A kit piece takes the painting's colours: its texture is swapped for the recoloured copy. */
  dress(o: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite): void {
    const nk = this.skin(o.texture.key, o.x, o.y);
    if (nk === o.texture.key) return;
    const { scaleX, scaleY, originX, originY } = o;
    o.setTexture(nk);
    o.setOrigin(originX, originY).setScale(scaleX, scaleY);
  }

  private make(key: string, name: string, nk: string, v: number): boolean {
    const t0 = performance.now();
    const t = this.textures.exists(key) ? this.textures.get(key) : undefined;
    const frame = t?.get('__BASE');
    const img = t?.source[0]?.image as CanvasImageSource | undefined;
    const kind = kindOf(this.set, name);
    if (!t || !img || !frame || !kind || frame.cutX !== 0 || frame.cutY !== 0) return false;
    let base = this.base.get(key);
    if (base === undefined) {
      const c = document.createElement('canvas');
      c.width = frame.cutWidth;
      c.height = frame.cutHeight;
      const x = c.getContext('2d', { willReadFrequently: true })!;
      x.drawImage(img, 0, 0);
      base = recolour(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height, name, this.set);
      this.base.set(key, base);
    }
    if (!base) return false;
    const w = frame.cutWidth;
    const h = frame.cutHeight;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const data = shiftTrunk(base, trunkShift(kind, v, this.spread), this.set.ramps.wood);
    c.getContext('2d')!.putImageData(new ImageData(data as unknown as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
    this.textures.addCanvas(nk, c)?.setFilter(Phaser.Textures.FilterMode.NEAREST);
    const sprites = app.bundle?.sprites as Record<string, unknown> | undefined;
    if (sprites && sprites[key] && !sprites[nk]) sprites[nk] = sprites[key];
    this.spent += performance.now() - t0;
    this.made++;
    return true;
  }
}

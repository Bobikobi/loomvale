/**
 * The kit's trees, logs and berry bush in the painting's own colours, with each tree kind its own tone, on a painted land (the owner's pick of 06.12, S2b "Take 2", and his notes of 22:12 and
 * 22:4x; the rules are in painted-bark-core.ts, pure and tested). The thin Phaser part: for a kit piece placed in the land, one recoloured copy of its texture (made once per piece and per
 * variant, the first time one stands in the land) takes the place of the kit's own. The copy is a bundle sprite of its own (the kit's entry, copied under the copy's key), so everything that
 * reads a kit piece by its key (its density and size, its feet, its shadow) reads the same numbers; its alpha is the kit's, so the shadow it throws is the kit's.
 * Two callers: `dress`, once, for what the land has placed when it lights its kit; and `skin`, for a tree that changes its picture (an oak that is felled becomes a stump, then a sapling).
 */
import * as Phaser from 'phaser';
import { app } from './app';
import { T } from './config';
import { firstRow } from './map-shift';
import { familyOf } from './nodedrawing';
import barkData from './painted-bark.json';
import { SPREAD, barkNameOf, kindOf, readBarkSet, recolourSteps, shiftTrunkSteps, trunkShift, variantOf, type BarkSet, type Kind, type RawBarkSet, type Recoloured } from './painted-bark-core';
import carriedData from './painted-carried.json';
import { CopyCounts, CopySlice, type Why } from './tree-copies';
import { keepAlpha, type SheetAlpha } from './sheet-alpha';
import { carriedSheetOf, carriedTones, dressCarried, type CarriedZones } from './painted-carried-core';

/** The kit's picture of the large stone, the one the lift and carry clips hold. */
const GROUND_STONE = 'core/base-kit:items/stone';
const ZONES = carriedData as unknown as CarriedZones;

/** the bark data a place gives, by scene id (painted-bark.json: docs/art/reuse/painted-bark/ramps.py writes the ramps, the kinds are written by hand); undefined for a land that has none */
export function barkSetOf(sceneId: string): BarkSet | undefined {
  const raw = (barkData as unknown as Record<string, RawBarkSet | undefined>)[sceneId];
  return raw && readBarkSet(raw);
}

/** What of a texture's storage a sheet written over needs: its own settings, handed back as they were. */
interface SheetStore {
  readonly flipY: boolean;
  readonly wrapS: number;
  readonly wrapT: number;
  readonly minFilter: number;
  readonly magFilter: number;
  readonly format: number;
  update(source: unknown, width: number, height: number, flipY: boolean, wrapS: number, wrapT: number, minFilter: number, magFilter: number, format: number): void;
}

/** The key of a copy this class made, seated on stone or not. */
const COPY_KEY = /^(?:stone:)?bark\d+:/;

export class PaintedBark {
  readonly base = new Map<string, Recoloured | null>();
  /** milliseconds spent making the copies, and how many (a rig reads them) */
  spent = 0;
  made = 0;
  /** the same copies by why they were made, and the copies seated on stone (painted.ts `stoneSkin`), each with its longest */
  readonly counts = new CopyCounts();
  why: Why = 'other';

  constructor(private readonly textures: Phaser.Textures.TextureManager, private readonly set: BarkSet, private readonly spread = SPREAD) {}

  /** The key a kit piece is drawn from at a place (world units): its own, or the recoloured copy for its kind and its tree's variant. */
  skin(key: string, x: number, y: number): string {
    // a copy is its own skin (a stone that leaves the ground is drawn from the picture it lay in): made again from itself it would be recoloured twice
    if (COPY_KEY.test(key)) return key;
    const copy = this.copyOf(key, x, y);
    if (!copy || this.pending.has(copy.nk)) return key;
    if (this.textures.exists(copy.nk)) return copy.nk;
    const t0 = performance.now();
    const result = new CopySlice(this.make(copy)).step(true);
    if (result.done && result.value !== key) {
      const ms = performance.now() - t0;
      this.spent += ms;
      this.made++;
      this.count(result.value, ms);
      return result.value;
    }
    return key;
  }

  /** The key `skin` would give, without making anything: undefined while its copy has still to be made. */
  had(key: string, x: number, y: number): string | undefined {
    if (COPY_KEY.test(key)) return key;
    const copy = this.copyOf(key, x, y);
    if (!copy) return key;
    return !this.pending.has(copy.nk) && this.textures.exists(copy.nk) ? copy.nk : undefined;
  }

  copyOf(key: string, x: number, y: number): BarkCopy | undefined {
    const name = barkNameOf(familyOf(app.bundle, key));
    const kind = name && kindOf(this.set, name);
    if (!name || !kind || this.base.get(key) === null) return undefined;
    const v = kind.spread > 0 ? this.variantAt(x, y) : 0;
    return { key, name, kind, v, nk: `bark${v}:${key}` };
  }

  private readonly pending = new Set<string>();
  private readonly sources = new Map<string, ImageData>();
  private readonly alpha = new WeakMap<Recoloured, SheetAlpha>();

  releaseSources(needed: (key: string) => boolean): void {
    for (const key of this.sources.keys()) if (!needed(key)) this.sources.delete(key);
  }

  private variantAt(x: number, y: number): number {
    // Count from the map's first row so the tone survives rows being added above it.
    return variantOf(x, y - firstRow(app.bundle!.map) * T);
  }

  /** Counts one copy under why it was made. */
  count(of: string, ms: number): void {
    this.counts.add(this.why, of, ms);
  }

  /** A kit piece takes the painting's colours: its texture is swapped for the recoloured copy. */
  dress(o: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite): void {
    const nk = this.skin(o.texture.key, o.x, o.y);
    if (nk === o.texture.key) return;
    const { scaleX, scaleY, originX, originY } = o;
    o.setTexture(nk);
    o.setOrigin(originX, originY).setScale(scaleX, scaleY);
  }

  /** The lift and carry sheets whose stone still wears the kit's greys, and the ground's colours for it. */
  private carried: string[] | undefined;
  private tones: Map<number, number> | undefined;

  /**
   * The large stone in a figure's lift and carry sheets takes the colours it has on this land's ground (painted-carried-core.ts), one sheet a call, each once, as the sheets of a race arrive:
   * asked at the slow beat, never by the frame; the sheet on screen (`shown`) goes first. True when it did one. The sheet's own texture is written over (every reader of a clip knows it by its key, and its silhouette is the same), so nothing is drawn or kept more.
   */
  stepCarried(shown: string): boolean {
    const sprites = app.bundle?.sprites;
    if (!sprites) return false;
    this.carried ??= Object.keys(sprites).filter((k) => ZONES[carriedSheetOf(k) ?? '']);
    const key = this.carried.includes(shown) ? shown : this.carried.find((k) => this.textures.exists(k));
    if (!key || !(this.tones ??= this.stoneTones())) return false; // the ground's stone is not here yet: asked again
    const sheet = this.pixels(key);
    if (!sheet) return false;
    this.carried.splice(this.carried.indexOf(key), 1);
    const t0 = performance.now();
    const { width, height } = sheet;
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const data = dressCarried(sheet.data, width, height, sprites[key]!.w, ZONES[carriedSheetOf(key)!]!, this.tones);
    c.getContext('2d')!.putImageData(new ImageData(data as unknown as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0);
    const source = this.textures.get(key).source[0]!;
    source.image = c as unknown as HTMLImageElement;
    const g = source.glTexture as unknown as SheetStore | null;
    g?.update(c, width, height, g.flipY, g.wrapS, g.wrapT, g.minFilter, g.magFilter, g.format);
    const ms = performance.now() - t0;
    this.spent += ms;
    this.made++;
    this.counts.add('other', key, ms);
    return true;
  }

  private stoneTones(): Map<number, number> | undefined {
    if (!this.textures.exists(GROUND_STONE)) return undefined;
    this.skin(GROUND_STONE, 0, firstRow(app.bundle!.map) * T); // makes the ground's copy where none lies in sight yet
    const to = this.base.get(GROUND_STONE);
    const from = to && this.pixels(GROUND_STONE);
    return from && to ? carriedTones(from.data, to.data, from.width) : undefined;
  }

  /** A whole texture's pixels, or undefined where it has no picture to read. */
  private pixels(key: string): ImageData | undefined {
    const source = this.textures.get(key).source[0];
    const img = source?.image as CanvasImageSource | undefined;
    if (!source || !img) return undefined;
    const c = document.createElement('canvas');
    c.width = source.width;
    c.height = source.height;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.drawImage(img, 0, 0);
    return x.getImageData(0, 0, c.width, c.height);
  }

  /** The canvas is filled, uploaded and given its normal data on successive frames. */
  *make(copy: BarkCopy, normal?: (key: string, immediate: boolean) => boolean): Generator<void | 'frame', string, boolean> {
    const { key, name, nk, kind, v } = copy;
    if (this.textures.exists(nk)) return nk;
    const frame = this.textures.exists(key) ? this.textures.get(key).get('__BASE') : undefined;
    const img = frame?.source.image as CanvasImageSource | undefined;
    if (!img || !frame || frame.cutX !== 0 || frame.cutY !== 0) {
      this.base.set(key, null);
      return key;
    }
    const w = frame.cutWidth;
    const h = frame.cutHeight;
    let uploaded = false;
    let complete = false;
    this.pending.add(nk);
    try {
      let base = this.base.get(key);
      if (!base) {
        let pixels = this.sources.get(key);
        if (!pixels) {
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d', { willReadFrequently: true })!;
          ctx.drawImage(img, 0, 0);
          pixels = ctx.getImageData(0, 0, w, h);
          this.sources.set(key, pixels);
          c.width = 0;
          yield 'frame';
        }
        base = yield* recolourSteps(pixels.data, w, h, name, this.set, normal !== undefined);
        this.base.set(key, base);
        this.sources.delete(key);
      }
      let alpha = this.alpha.get(base);
      if (!alpha) {
        const bytes = new Uint8Array(w * h);
        for (let y = 0; y < h; y++) {
          if (y % 4 === 0) yield;
          for (let i = y * w; i < (y + 1) * w; i++) bytes[i] = base.data[i * 4 + 3]!;
        }
        this.alpha.set(base, (alpha = { w, h, alpha: bytes }));
      }
      const data = yield* shiftTrunkSteps(base, trunkShift(kind, v, this.spread), this.set.ramps.wood);
      yield 'frame';
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d')!.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
      yield 'frame';
      // A plain texture uploads the canvas without CanvasTexture's extra CPU readback.
      if (!this.textures.addImage(nk, c as unknown as HTMLImageElement)) return key;
      uploaded = true;
      keepAlpha(c, alpha, true);
      let immediate = yield 'frame';
      while (normal && !normal(nk, immediate)) immediate = yield 'frame';
      const sprites = app.bundle?.sprites as Record<string, unknown> | undefined;
      if (sprites && sprites[key] && !sprites[nk]) sprites[nk] = sprites[key];
      complete = true;
      return nk;
    } finally {
      this.pending.delete(nk);
      if (uploaded && !complete) this.textures.remove(nk);
    }
  }
}

interface BarkCopy {
  key: string;
  name: string;
  kind: Kind;
  v: number;
  nk: string;
}

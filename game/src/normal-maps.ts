/**
 * The sprites' normal maps (the depth track, #1204): a sheet the bundle marks `normal` has `<name>_n.png` beside it (tools/src/kit/normals.ts makes it, half the sheet's
 * size, RGB: right, up, toward the viewer). The map is fetched the first time a lit sprite shows that sheet, never at the boot (a race's sheets are some 2 MB together):
 * until it is here the sprite is lit as a flat card, as before.
 *
 * When it comes it serves both lights: the day's sun reads it as the texture's normal data (Phaser's lights pipeline samples it at the frame's own coordinates, so half the
 * size is the same picture), and the night's pool reads its pixels and the sheet's alpha (painted-pool.ts casters, pool-casters.ts).
 */
import type * as Phaser from 'phaser';

import { SELF_LIT } from './kitart';
import { type SheetMaps, coloursOf, glowOf } from './pool-casters';

/** A sheet's normal map's url, beside the sheet's own. */
export function normalUrl(url: string): string {
  return url.replace(/\.png$/, '_n.png');
}

/** The pixels of a picture, through a canvas of its own size (undefined where the page cannot read them). */
function pixelsOf(src: CanvasImageSource & { width: number; height: number }): ImageData | undefined {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return undefined;
  ctx.drawImage(src, 0, 0);
  try {
    return ctx.getImageData(0, 0, c.width, c.height);
  } catch {
    return undefined;
  }
}

/**
 * The bundle's key of a sheet a texture was copied from: a kit piece on the painted land may show a recoloured copy (its bark in the painting's colours, `bark0:`; its
 * roots faded into stone, `stone:`), whose silhouette is its sheet's, so its sheet's normal map serves it.
 */
export function sheetKeyOf(key: string): string {
  return key.replace(/^(?:stone:|bark\d+:)+/, '');
}

export class NormalMaps {
  private readonly asked = new Set<string>();
  private readonly ready = new Map<string, SheetMaps>();
  private readonly textures: Phaser.Textures.TextureManager;
  private readonly sprites: Readonly<Record<string, { url: string; normal?: true }>>;
  /** how many maps came and how many could not be had (a measure's counters) */
  readonly counts = { asked: 0, ready: 0, failed: 0 };

  constructor(textures: Phaser.Textures.TextureManager, sprites: Readonly<Record<string, { url: string; normal?: true }>>) {
    this.textures = textures;
    this.sprites = sprites;
  }

  /** the copies of a sheet shown under keys of their own (`sheetKeyOf`), each given the map as its normal data too when it comes */
  private readonly copies = new Map<string, Set<string>>();
  private readonly img = new Map<string, HTMLImageElement>();

  /** Whether the sheet under `key` has a normal map at all. */
  has(key: string): boolean {
    return this.sprites[sheetKeyOf(key)]?.normal === true;
  }

  /** The sheet's maps, asking for them the first time: undefined until they have come (and for good where the sheet has none or they could not be had). `key` may name a copy of the sheet (`sheetKeyOf`). */
  of(key: string): SheetMaps | undefined {
    const sheet = sheetKeyOf(key);
    if (sheet !== key) {
      let set = this.copies.get(sheet);
      if (!set) this.copies.set(sheet, (set = new Set()));
      if (!set.has(key)) {
        set.add(key);
        // a copy made after the map came takes it at once
        const img = this.img.get(sheet);
        if (img && this.textures.exists(key)) this.textures.get(key).setDataSource(img);
      }
      key = sheet;
    }
    const r = this.ready.get(key);
    if (r || this.asked.has(key)) return r;
    this.asked.add(key);
    const info = this.sprites[key];
    if (!info?.normal) return undefined;
    this.counts.asked++;
    const img = new Image();
    img.onload = () => this.adopt(key, img);
    img.onerror = () => {
      this.counts.failed++;
    };
    img.src = normalUrl(info.url);
    return undefined;
  }

  private adopt(key: string, img: HTMLImageElement): void {
    if (!this.textures.exists(key)) {
      this.counts.failed++;
      return;
    }
    const tex = this.textures.get(key);
    const sheet = tex.getSourceImage() as unknown as CanvasImageSource & { width: number; height: number };
    const n = pixelsOf(img);
    const a = pixelsOf(sheet);
    if (!n || !a) {
      this.counts.failed++;
      return;
    }
    const alpha = new Uint8Array(a.width * a.height);
    for (let i = 0; i < alpha.length; i++) alpha[i] = a.data[i * 4 + 3]!;
    // a sheet that is a light itself (a camp fire, a lamp): its flame's pixels show as drawn under the night's pool
    const glow = SELF_LIT.test(key) ? glowOf(a.data, alpha.length) : undefined;
    this.ready.set(key, { normal: n.data, nw: n.width, nh: n.height, alpha, aw: a.width, ah: a.height, colours: coloursOf(a.data, alpha.length), glow });
    // the day's sun reads the same map as the texture's normal data, on the sheet and on every copy of it shown so far
    tex.setDataSource(img);
    this.img.set(key, img);
    for (const c of this.copies.get(key) ?? []) if (this.textures.exists(c)) this.textures.get(c).setDataSource(img);
    this.counts.ready++;
  }
}

/**
 * The alpha of a texture's frame (one byte a pixel, the frame's own cut), read once through a canvas and kept: what the night's pool needs of a sprite drawn in front of a lit
 * body (pool-casters.ts `coverCaster`). undefined where the frame has no picture the page can read (a render texture, a picture from elsewhere).
 */
export class FrameAlpha {
  private readonly seen = new Map<string, { alpha: Uint8Array; w: number; h: number } | undefined>();

  of(frame: Phaser.Textures.Frame): { alpha: Uint8Array; w: number; h: number } | undefined {
    const key = `${frame.texture.key}#${frame.name}`;
    if (this.seen.has(key)) return this.seen.get(key);
    let got: { alpha: Uint8Array; w: number; h: number } | undefined;
    const src = frame.source.image as unknown;
    const w = frame.cutWidth;
    const h = frame.cutHeight;
    if (w > 0 && h > 0 && (src instanceof HTMLImageElement || src instanceof HTMLCanvasElement || (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap))) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(src, frame.cutX, frame.cutY, w, h, 0, 0, w, h);
        try {
          const d = ctx.getImageData(0, 0, w, h).data;
          const alpha = new Uint8Array(w * h);
          for (let i = 0; i < alpha.length; i++) alpha[i] = d[i * 4 + 3]!;
          got = { alpha, w, h };
        } catch {
          got = undefined;
        }
      }
    }
    this.seen.set(key, got);
    return got;
  }
}

/**
 * The sprites' normal maps (the depth track, #1204): a sheet the bundle marks `normal` has `<name>_n.png` beside it (tools/src/kit/normals.ts makes it, half the sheet's
 * size, RGB: right, up, toward the viewer). The map is fetched the first time a lit sprite shows that sheet, never at the boot (a race's sheets are some 2 MB together):
 * until it is here the sprite is lit as a flat card, as before. The player's own standing and walking sheets are fetched ahead of that (`ahead`), a few steps a frame
 * (`pump`): by a torch the flat card showed as one bright frame at the first step.
 *
 * When it comes it serves both lights: the day's sun reads it as the texture's normal data (Phaser's lights pipeline samples it at the frame's own coordinates, so half the
 * size is the same picture), and the night's pool reads its pixels and the sheet's alpha (painted-pool.ts casters, pool-casters.ts).
 */
import type * as Phaser from 'phaser';

import { isElfSheet, notSkin, skinSteps } from './elf-skin';
import { type SheetColours, type SheetMaps, coloursSteps } from './pool-casters';
import { keepAlpha, WHOLE_PX } from './sheet-alpha';

/** A sheet's normal map's url, beside the sheet's own. */
export function normalUrl(url: string): string {
  return url.replace(/\.png$/, '_n.png');
}

/** A sheet's emissive mask's url, beside the sheet's own (tools/src/kit/emissive.ts). */
export function emissiveUrl(url: string): string {
  return url.replace(/\.png$/, '_e.png');
}

/** The pixels a mask marks as a light: one byte a pixel, 1 where the mask is opaque. */
export function maskBits(rgba: ArrayLike<number>, n: number): Uint8Array {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = rgba[i * 4 + 3]! >= 128 ? 1 : 0;
  return out;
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
 * The same, in steps: a picture over `WHOLE_PX` is read in bands of rows (about `SLICE_PX` pixels each), one band a step, so no step holds the page for a large sheet's read
 * (held-torch.ts spreads it over frames). A smaller one is read whole in one step: a band of it costs what the whole does. The generator returns the pixels as `pixelsOf` does.
 */
const SLICE_PX = 8192;

/** What a stepped job is doing now (a proof rig's label: held-torch.ts names the steps that ran long by it). */
export const workStage = { at: '' };

function* pixelsSteps(src: CanvasImageSource & { width: number; height: number }): Generator<void, ImageData | undefined> {
  const w = src.width;
  const h = src.height;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx || !w || !h) return undefined;
  const data = new Uint8ClampedArray(w * h * 4);
  const rows = w * h <= WHOLE_PX ? h : Math.max(1, Math.floor(SLICE_PX / w));
  try {
    for (let y = 0; y < h; y += rows) {
      const bh = Math.min(rows, h - y);
      workStage.at = `read ${w}x${h} band ${y}`;
      ctx.drawImage(src, 0, y, w, bh, 0, y, w, bh);
      data.set(ctx.getImageData(0, y, w, bh).data, y * w * 4);
      yield;
    }
  } catch {
    return undefined;
  }
  return new ImageData(data, w, h);
}

/**
 * The bundle's key of a sheet a texture was copied from: a kit piece on the painted land may show a recoloured copy (its bark in the painting's colours, `bark0:`; its
 * roots faded into stone, `stone:`), whose silhouette is its sheet's, so its sheet's normal map serves it. A piece that wears the painting's own drawing (`cut0:`) has another
 * silhouette: that key is a sheet of its own.
 */
export function sheetKeyOf(key: string): string {
  return key.replace(/^(?:stone:|bark\d+:)+/, '');
}

/** Maps made in the page for sheets made in the page (painted-cuts.ts), each made when a light first asks for it. */
const offered = new Map<string, () => HTMLCanvasElement>();

/** A sheet made in the page says how its normal map is made: nothing is fetched for it. */
export function offerMap(key: string, make: () => HTMLCanvasElement): void {
  offered.set(key, make);
}

/** How many sheets' maps are on their way at once when they are fetched ahead. */
const FETCHES = 2;
/** The share of a frame's budget after which no further step of an elf's skin begins, so the last one begun still ends inside the budget. */
const SKIN_SHARE = 0.5;

export class NormalMaps {
  private readonly asked = new Set<string>();
  private readonly ready = new Map<string, SheetMaps>();
  private readonly textures: Phaser.Textures.TextureManager;
  private readonly sprites: Readonly<Record<string, { url: string; w?: number; h?: number; normal?: true; emissive?: true }>>;
  /** how many maps came and how many could not be had (a measure's counters) */
  readonly counts = { asked: 0, ready: 0, failed: 0 };

  constructor(textures: Phaser.Textures.TextureManager, sprites: Readonly<Record<string, { url: string; w?: number; h?: number; normal?: true; emissive?: true }>>) {
    this.textures = textures;
    this.sprites = sprites;
  }

  /** the copies of a sheet shown under keys of their own (`sheetKeyOf`), each given the map as its normal data too when it comes */
  private readonly copies = new Map<string, Set<string>>();
  private readonly img = new Map<string, HTMLImageElement | HTMLCanvasElement>();

  /** Whether the sheet under `key` has a normal map at all. */
  has(key: string): boolean {
    return this.sprites[sheetKeyOf(key)]?.normal === true;
  }

  /** The sheets whose maps are wanted before they show and are neither here nor failed; of them, those not asked for yet, in order; those on their way; and those being read, a generator each (`adoptSteps`). */
  private readonly wanted = new Set<string>();
  private waiting: string[] = [];
  private readonly coming = new Set<string>();
  private readonly reading = new Map<string, Generator<void>>();
  private wantSkins = false;
  /** the sheets whose maps are here and whose skin is still being found, a generator each; and the one of them that shows now, which goes first */
  private readonly skinning = new Map<string, Generator<void>>();
  private skinFirst = '';
  /** a map was given to the card since the last `pump` */
  private gave = false;

  /** An elf's sheets are read for their bare skin too (elf-skin.ts): on while the player is an elf. Turned on later, the sheets already here are read as well. */
  set skins(on: boolean) {
    if (on && !this.wantSkins) for (const [key, maps] of this.ready) this.queueSkin(key, maps);
    this.wantSkins = on;
  }

  /** Wants the maps of these sheets before any of them shows, in this order; `pump` does the work. A later call puts its own list in the place of what still waits. */
  ahead(keys: Iterable<string>): void {
    this.waiting = [...new Set([...keys].map(sheetKeyOf))].filter((key) => this.has(key) && !this.asked.has(key) && !offered.has(key));
    for (const key of this.waiting) this.wanted.add(key);
  }

  /** Whether the sheet under `key` was asked for ahead and its map is not here yet. */
  awaited(key: string): boolean {
    return this.wanted.has(sheetKeyOf(key));
  }

  /**
   * One frame's share of `ahead`: at most `FETCHES` pictures on their way, their reads in steps for about `budgetMs`, and one map given a frame at most, none in a frame that gave
   * one already (each is an upload to the graphics card). A sheet whose own picture is not here yet waits, and lets the next one go first. The skin of the elf's sheet that shows goes before the reads, every other sheet's after them all; a frame that looks for skin does nothing else.
   */
  pump(budgetMs: number): void {
    for (const key of this.coming.size < FETCHES ? this.waiting : []) {
      if (!this.textures.exists(key)) continue;
      this.waiting = this.waiting.filter((k) => k !== key);
      this.asked.add(key);
      this.coming.add(key);
      this.bring(key, (img, mask) => {
        // shown while it was on its way: it is needed now, not in its turn
        if (this.coming.delete(key)) this.reading.set(key, this.adoptSteps(key, img, mask));
        else this.adopt(key, img, mask);
      });
      if (this.coming.size >= FETCHES) break;
    }
    // a sheet shown before its turn was read whole since the last frame: the queue leaves this frame to it
    const gave = this.gave;
    this.gave = false;
    if (gave || this.pumpSkin(this.skinFirst, budgetMs * SKIN_SHARE)) return;
    const next = this.reading.entries().next().value;
    if (!next) {
      this.pumpSkin(this.skinning.keys().next().value, budgetMs * SKIN_SHARE);
      return;
    }
    const [key, steps] = next;
    const t0 = performance.now();
    do {
      if (!steps.next().done) continue;
      this.reading.delete(key);
      this.gave = false;
      return;
    } while (performance.now() - t0 < budgetMs);
  }

  private queueSkin(key: string, maps: SheetMaps): void {
    if (maps.colours && !maps.glow && !maps.skin && !this.skinning.has(key) && isElfSheet(key)) this.skinning.set(key, this.findSkin(key, maps, maps.colours));
  }

  /** One frame's share of finding the skin of the sheet under `key`, true when there was some to find. */
  private pumpSkin(key: string | undefined, budgetMs: number): boolean {
    const steps = key === undefined ? undefined : this.skinning.get(key);
    if (key === undefined || !steps) return false;
    const t0 = performance.now();
    do {
      if (!steps.next().done) continue;
      this.skinning.delete(key);
      // the marks go up to the card when the body is next filled: no map is given in the frame after
      this.gave = true;
      return true;
    } while (performance.now() - t0 < budgetMs);
    return true;
  }

  private *findSkin(key: string, maps: SheetMaps, colours: SheetColours): Generator<void> {
    const { w = maps.aw, h = maps.ah } = this.sprites[key] ?? {};
    maps.skin = yield* skinSteps(colours, maps.alpha, maps.aw, maps.ah, w, h, notSkin(key));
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
    if (r) {
      if (this.skinning.has(key)) this.skinFirst = key;
      return r;
    }
    // asked for ahead and shown before its turn: a read under way is finished in this frame, a picture still on its way is read the moment it lands
    const steps = this.reading.get(key);
    if (steps) {
      this.reading.delete(key);
      while (!steps.next().done);
      return this.ready.get(key);
    }
    this.coming.delete(key);
    if (this.asked.has(key)) return undefined;
    this.asked.add(key);
    this.waiting = this.waiting.filter((k) => k !== key);
    const info = this.sprites[key];
    if (!info?.normal) return undefined;
    const make = offered.get(key);
    if (make) {
      this.give(key, make());
      return this.ready.get(key);
    }
    this.bring(key, (img, mask) => this.adopt(key, img, mask));
    return undefined;
  }

  /** Fetches the pictures of a sheet's map and hands them to `landed` once all are here. */
  private bring(key: string, landed: (img: HTMLImageElement, mask?: HTMLImageElement) => void): void {
    const info = this.sprites[key]!;
    this.counts.asked++;
    // a sheet that is a light itself waits for its mask too: it is never lit by the pool without knowing which of its pixels are the flame
    const img = new Image();
    const mask = info.emissive ? new Image() : undefined;
    let left = mask ? 2 : 1;
    let failed = false;
    for (const [i, url] of [[img, normalUrl(info.url)], [mask, emissiveUrl(info.url)]] as const) {
      if (!i) continue;
      i.onload = () => {
        if (--left === 0) landed(img, mask);
      };
      i.onerror = () => {
        if (!failed) this.counts.failed++;
        failed = true;
        this.coming.delete(key);
        this.wanted.delete(key);
      };
      i.src = url;
    }
  }

  /** The alpha already read of the sheet under exactly `key` (not of a copy shown under another key), one byte a pixel at the sheet's size: what `FrameAlpha` cuts a frame from instead of reading the picture again. */
  alphaOf(key: string): { alpha: Uint8Array; aw: number; ah: number } | undefined {
    return this.ready.get(key);
  }

  /** A sheet composed in the page (held-torch.ts) is never fetched: its map comes by `give`. */
  claim(key: string): void {
    this.asked.add(key);
  }

  /** The map of a composed sheet, made in the page. */
  give(key: string, map: HTMLCanvasElement): void {
    this.counts.asked++;
    this.adopt(key, map);
  }

  /** The same, in steps (a sheet's pictures read, its alpha, its colours, each in slices) for a caller that spreads it over frames (held-torch.ts). */
  *giveSteps(key: string, map: HTMLCanvasElement): Generator<void> {
    this.counts.asked++;
    yield* this.adoptSteps(key, map);
  }

  /** The map of a composed sheet whose reads were made elsewhere (the torch's worker, held-torch.ts): `map` is the picture the day's sun reads, `maps` its pixels and the sheet's, in one step. */
  giveMade(key: string, map: HTMLCanvasElement, maps: SheetMaps): void {
    this.counts.asked++;
    if (!this.textures.exists(key)) {
      this.counts.failed++;
      return;
    }
    this.ready.set(key, maps);
    this.lend(key, this.textures.get(key), map);
  }

  /** The day's sun reads the map as the texture's normal data, on the sheet and on every copy of it shown so far. */
  private lend(key: string, tex: Phaser.Textures.Texture, img: HTMLImageElement | HTMLCanvasElement): void {
    this.gave = true;
    tex.setDataSource(img);
    this.img.set(key, img);
    for (const c of this.copies.get(key) ?? []) if (this.textures.exists(c)) this.textures.get(c).setDataSource(img);
    this.counts.ready++;
  }

  private adopt(key: string, img: HTMLImageElement | HTMLCanvasElement, mask?: HTMLImageElement): void {
    const steps = this.adoptSteps(key, img, mask);
    while (!steps.next().done);
  }

  private *adoptSteps(key: string, img: HTMLImageElement | HTMLCanvasElement, mask?: HTMLImageElement): Generator<void> {
    yield* this.readSteps(key, img, mask);
    this.wanted.delete(key);
  }

  private *readSteps(key: string, img: HTMLImageElement | HTMLCanvasElement, mask?: HTMLImageElement): Generator<void> {
    if (!this.textures.exists(key)) {
      this.counts.failed++;
      return;
    }
    const tex = this.textures.get(key);
    const sheet = tex.getSourceImage() as unknown as CanvasImageSource & { width: number; height: number };
    const n = yield* pixelsSteps(img);
    const a = yield* pixelsSteps(sheet);
    const e = mask ? pixelsOf(mask) : undefined;
    if (!n || !a || (mask && (e?.width !== a.width || e.height !== a.height))) {
      this.counts.failed++;
      return;
    }
    workStage.at = 'alpha';
    const alpha = new Uint8Array(a.width * a.height);
    for (let i = 0; i < alpha.length; i++) {
      alpha[i] = a.data[i * 4 + 3]!;
      if ((i + 1) % 262144 === 0) yield;
    }
    // a sheet that is a light itself (a camp fire, a lamp): the pixels its mask marks show as drawn under the night's pool
    const glow = e ? maskBits(e.data, alpha.length) : undefined;
    workStage.at = 'colours';
    const paint = coloursSteps(a.data, alpha.length);
    let colours: SheetColours | undefined;
    for (;;) {
      const r = paint.next();
      if (r.done) {
        colours = r.value;
        break;
      }
      yield;
    }
    keepAlpha(sheet, { w: a.width, h: a.height, alpha });
    workStage.at = 'ready';
    const maps: SheetMaps = { normal: n.data, nw: n.width, nh: n.height, alpha, aw: a.width, ah: a.height, colours, glow };
    this.ready.set(key, maps);
    this.lend(key, tex, img);
    // the skin is found after, a little a frame (`pump`): a sheet shown before its turn is read whole in one frame already, and shows without it until then
    if (this.wantSkins) this.queueSkin(key, maps);
  }
}

/**
 * The alpha of a texture's frame (one byte a pixel, the frame's own cut), read once through a canvas and kept: what the night's pool needs of a sprite drawn in front of a lit
 * body (pool-casters.ts `coverCaster`). undefined where the frame has no picture the page can read (a render texture, a picture from elsewhere).
 */
export class FrameAlpha {
  private readonly seen = new Map<string, { alpha: Uint8Array; w: number; h: number } | undefined>();
  /** the whole sheet's alpha where it is read already (NormalMaps.alphaOf): a frame is then cut from it, not read through a canvas again (a read of a sheet on the graphics card waits for the card) */
  private readonly sheets?: (key: string) => { alpha: Uint8Array; aw: number; ah: number } | undefined;

  constructor(sheets?: (key: string) => { alpha: Uint8Array; aw: number; ah: number } | undefined) {
    this.sheets = sheets;
  }

  of(frame: Phaser.Textures.Frame): { alpha: Uint8Array; w: number; h: number } | undefined {
    const key = `${frame.texture.key}#${frame.name}`;
    if (this.seen.has(key)) return this.seen.get(key);
    let got: { alpha: Uint8Array; w: number; h: number } | undefined;
    const src = frame.source.image as unknown as { width: number; height: number };
    const w = frame.cutWidth;
    const h = frame.cutHeight;
    const sheet = this.sheets?.(frame.texture.key);
    if (sheet && w > 0 && h > 0 && frame.source === frame.texture.source[0] && sheet.aw === src.width && sheet.ah === src.height && frame.cutX >= 0 && frame.cutY >= 0 && frame.cutX + w <= sheet.aw && frame.cutY + h <= sheet.ah) {
      const alpha = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) alpha.set(sheet.alpha.subarray((frame.cutY + y) * sheet.aw + frame.cutX, (frame.cutY + y) * sheet.aw + frame.cutX + w), y * w);
      got = { alpha, w, h };
    } else if (w > 0 && h > 0 && (src instanceof HTMLImageElement || src instanceof HTMLCanvasElement || (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap))) {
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

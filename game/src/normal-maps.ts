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

import { CoverAlphaAhead, type CoverTextures, type NearCover } from './cover-alpha-ahead';
import { type SheetColours, type SheetMaps, coloursSteps } from './pool-casters';
import { alphaKnown, alphaOfRgba, keepAlpha, sheetAlpha, WHOLE_PX } from './sheet-alpha';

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
  return key.replace(/^(?:seat[\da-f]+:|stone:|bark\d+:)+/, '');
}

/** Maps made in the page for sheets made in the page (painted-cuts.ts), each made when a light first asks for it. */
const offered = new Map<string, () => HTMLCanvasElement>();

/** A sheet made in the page says how its normal map is made: nothing is fetched for it. */
export function offerMap(key: string, make: () => HTMLCanvasElement): void {
  offered.set(key, make);
}

/** How many sheets' maps are on their way at once when they are fetched ahead. */
const FETCHES = 2;

/**
 * Of the sheets in view whose maps have landed, how many are read a frame at most, and for how long after the first of them is done, ms. A read waits until the graphics card has drawn what it was given,
 * and the reads after it in the same frame do not wait again, so the first is read whatever it costs and a few go with it. Chosen, not measured on a card (the speed guard, 27.12).
 */
export const IN_VIEW_MAPS = 4;
export const IN_VIEW_MS = 4;

export class NormalMaps {
  private readonly asked = new Set<string>();
  private readonly fetching = new Set<string>();
  private readonly ready = new Map<string, SheetMaps>();
  private readonly textures: Phaser.Textures.TextureManager;
  private readonly sprites: Readonly<Record<string, { url: string; normal?: true; emissive?: true }>>;
  /** how many maps came and how many could not be had (a measure's counters) */
  readonly counts = { asked: 0, ready: 0, failed: 0 };

  constructor(textures: Phaser.Textures.TextureManager, sprites: Readonly<Record<string, { url: string; normal?: true; emissive?: true }>>) {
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
  /** Of the sheets being read, those shown before their pictures landed. Each stands flat already, so it waits for its turn (`readInView`) and is never finished in the frame that asks: some 40 of them land when a game begins. */
  private readonly landed = new Set<string>();
  private readonly reading = new Map<string, Generator<void>>();
  /** a map was given to the card since the last `pump` */
  private gave = false;
  private lentOn = -1;

  /** Wants the maps of these sheets before any of them shows, in this order; `pump` does the work. A later call puts its own list in the place of what still waits. */
  ahead(keys: Iterable<string>): void {
    this.waiting = [...new Set([...keys].map(sheetKeyOf))].filter((key) => this.has(key) && !this.asked.has(key) && !offered.has(key));
    for (const key of this.waiting) this.wanted.add(key);
  }

  /** Wants these sheets' maps too, after everything that waits already. A sheet that a later `ahead` took off the list is put on it again. */
  also(keys: Iterable<string>): void {
    for (const key of new Set([...keys].map(sheetKeyOf))) {
      if (!this.has(key) || this.asked.has(key) || offered.has(key) || this.waiting.includes(key)) continue;
      this.waiting.push(key);
      this.wanted.add(key);
    }
  }

  /** Whether the sheet's map is here; asks for nothing (`of` does). A map that could not be had is never here. */
  here(key: string): boolean {
    return this.ready.has(sheetKeyOf(key));
  }

  /** Whether the sheet under `key` was asked for ahead and its map is not here yet. */
  awaited(key: string): boolean {
    return this.wanted.has(sheetKeyOf(key));
  }

  /**
   * One frame's share of `ahead`: at most `FETCHES` pictures on their way, their reads in steps for about `budgetMs`, and one map given a frame at most, none in a frame that gave
   * one already (each is an upload to the graphics card). The sheets already in view go before these (`readInView`, by `far`: how far from her each sheet stands, the nearest first), and a frame that reads one of them reads none asked for ahead. A sheet whose own picture is not here yet waits, and lets the next one go first.
   */
  pump(budgetMs: number, far?: ReadonlyMap<string, number>): void {
    for (const key of this.coming.size < FETCHES ? this.waiting : []) {
      if (!this.textures.exists(key)) continue;
      this.waiting = this.waiting.filter((k) => k !== key);
      this.asked.add(key);
      this.coming.add(key);
      this.bring(key, (img, mask) => {
        // shown while it was on its way: the next frame that shows it reads it whole (`of`)
        this.coming.delete(key);
        this.reading.set(key, this.adoptSteps(key, img, mask));
      });
      if (this.coming.size >= FETCHES) break;
    }
    // a sheet shown before its turn was read whole since the last frame: the queue leaves this frame to it
    const gave = this.gave;
    this.gave = false;
    if (gave) return;
    if (this.landed.size > 0) return this.readInView(far);
    const next = this.reading.entries().next().value;
    if (!next) return;
    const [key, steps] = next;
    const t0 = performance.now();
    do {
      if (!steps.next().done) continue;
      this.reading.delete(key);
      this.gave = false;
      return;
    } while (performance.now() - t0 < budgetMs);
  }

  /** One frame's share of the sheets that stand flat in view, each read whole: spread by the budget, the last of forty would stand flat for seconds. A large sheet is read alone in its frame. */
  private readInView(far?: ReadonlyMap<string, number>): void {
    let read = 0;
    let since = 0;
    while (this.landed.size > 0) {
      // the nearest of those that wait, chosen when a turn comes: beside her, in a light, the step from flat to lit is seen (the look session, 27.12). One that stands nowhere now goes last, the oldest first.
      let key: string | undefined;
      for (const k of this.landed) if (key === undefined || (far?.get(k) ?? Infinity) < (far?.get(key) ?? Infinity)) key = k;
      if (key === undefined) break;
      const large = this.large(key);
      if (read > 0 && (large || performance.now() - since >= IN_VIEW_MS)) break;
      const steps = this.reading.get(key)!;
      this.landed.delete(key);
      this.reading.delete(key);
      while (!steps.next().done);
      if (++read === 1) since = performance.now();
      if (large || read >= IN_VIEW_MAPS) break;
    }
    this.gave = false;
  }

  /** Whether a sheet in view waits for its turn: only then does the caller say how far each stands (`pump`). */
  get waits(): boolean {
    return this.landed.size > 0;
  }

  private large(key: string): boolean {
    if (!this.textures.exists(key)) return false;
    const { width, height } = this.textures.get(key).getSourceImage() as { width: number; height: number };
    return width * height > WHOLE_PX;
  }

  /** Make a tree copy's normal data ready off screen. Give a late map to the flat copy when it comes. */
  warmCopy(key: string, immediate: boolean, waitedMs: number): boolean {
    const sheet = sheetKeyOf(key);
    if (!this.has(sheet)) return true;
    if (!immediate && offered.has(sheet) && !this.asked.has(sheet)) {
      this.of(sheet);
      return false;
    }
    if (!immediate && !this.here(sheet) && (this.wanted.has(sheet) || this.fetching.has(sheet) || this.reading.has(sheet) || !this.asked.has(sheet))) {
      this.also([sheet]);
      if (waitedMs < 2000) return false;
      this.rememberCopy(sheet, key);
      return true;
    }
    if (!immediate && this.lentOn === this.textures.game.loop.frame) return false;
    this.of(key);
    return true;
  }

  /** Lets a copy's name go with its texture. */
  forget(key: string): void {
    this.copies.get(sheetKeyOf(key))?.delete(key);
  }

  private rememberCopy(sheet: string, key: string): boolean {
    if (key === sheet) return false;
    let set = this.copies.get(sheet);
    if (!set) this.copies.set(sheet, (set = new Set()));
    if (set.has(key)) return false;
    set.add(key);
    return true;
  }

  /** The sheet's maps, asking for them the first time: undefined until they have come (and for good where the sheet has none or they could not be had). `key` may name a copy of the sheet (`sheetKeyOf`). */
  of(key: string): SheetMaps | undefined {
    const sheet = sheetKeyOf(key);
    if (this.rememberCopy(sheet, key)) {
      // a copy made after the map came takes it at once
      const img = this.img.get(sheet);
      if (img && this.textures.exists(key)) this.textures.get(key).setDataSource(img);
    }
    key = sheet;
    const r = this.ready.get(key);
    if (r) return r;
    // asked for ahead and shown before its turn: a read under way is finished in this frame, a picture still on its way is read in the first frame after it lands
    const steps = this.reading.get(key);
    if (steps) {
      if (this.landed.has(key)) return undefined;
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
    // never read in the load event: the read waits for the graphics card, and there it takes the gap between two frames, in which the page answers everything else (#1019)
    this.bring(key, (img, mask) => {
      // one of her own (`ahead`) is read whole by the next frame that shows it
      if (!this.wanted.has(key)) this.landed.add(key);
      this.reading.set(key, this.adoptSteps(key, img, mask));
    });
    return undefined;
  }

  /** Fetches the pictures of a sheet's map and hands them to `landed` once all are here. */
  private bring(key: string, landed: (img: HTMLImageElement, mask?: HTMLImageElement) => void): void {
    const info = this.sprites[key]!;
    this.counts.asked++;
    this.fetching.add(key);
    // a sheet that is a light itself waits for its mask too: it is never lit by the pool without knowing which of its pixels are the flame
    const img = new Image();
    const mask = info.emissive ? new Image() : undefined;
    let left = mask ? 2 : 1;
    let failed = false;
    for (const [i, url] of [[img, normalUrl(info.url)], [mask, emissiveUrl(info.url)]] as const) {
      if (!i) continue;
      i.onload = () => {
        if (--left === 0) {
          this.fetching.delete(key);
          landed(img, mask);
        }
      };
      i.onerror = () => {
        if (!failed) this.counts.failed++;
        failed = true;
        this.coming.delete(key);
        this.fetching.delete(key);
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
    this.lentOn = this.textures.game.loop.frame;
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
    this.ready.set(key, { normal: n.data, nw: n.width, nh: n.height, alpha, aw: a.width, ah: a.height, colours, glow });
    this.lend(key, tex, img);
  }
}

/**
 * The alpha of a texture's frame (one byte a pixel, the frame's own cut), read once through a canvas and kept: what the night's pool needs of a sprite drawn in front of a lit
 * body (pool-casters.ts `coverCaster`). undefined where the frame has no picture the page can read (a render texture, a picture from elsewhere).
 */
export class FrameAlpha {
  private readonly seen = new Map<string, { alpha: Uint8Array; w: number; h: number } | undefined>();
  private ahead?: CoverAlphaAhead;

  constructor(
    private readonly sheets?: (key: string) => { alpha: Uint8Array; aw: number; ah: number } | undefined,
    private readonly counts?: { readNow: number; plainImages: number },
  ) {}

  askNear(list: readonly NearCover[], textures: CoverTextures, skip?: (o: object) => unknown): void {
    (this.ahead ??= new CoverAlphaAhead()).askNear(list, textures, skip, (frame) => this.normalOf(frame) !== undefined);
  }

  stopAhead(): void {
    this.ahead?.stop();
  }

  private normalOf(frame: Phaser.Textures.Frame) {
    if (frame.source !== frame.texture.source[0]) return undefined;
    const sheet = this.sheets?.(frame.texture.key);
    const src = frame.source.image as unknown as { width: number; height: number } | undefined;
    return sheet && src && sheet.aw === src.width && sheet.ah === src.height ? sheet : undefined;
  }

  of(frame: Phaser.Textures.Frame): { alpha: Uint8Array; w: number; h: number } | undefined {
    const key = `${frame.texture.key}#${frame.name}`;
    if (this.seen.has(key)) return this.seen.get(key);
    let got: { alpha: Uint8Array; w: number; h: number } | undefined;
    const src = frame.source.image as unknown as CanvasImageSource & { width: number; height: number };
    const w = frame.cutWidth;
    const h = frame.cutHeight;
    let sheet = (alphaKnown(src) ? sheetAlpha(src) : null) ?? this.ahead?.canvasOf(src);
    if (!sheet || sheet.w !== src.width || sheet.h !== src.height) {
      const normal = this.normalOf(frame);
      sheet = normal && { alpha: normal.alpha, w: normal.aw, h: normal.ah };
    }
    if (sheet && w > 0 && h > 0 && frame.cutX >= 0 && frame.cutY >= 0 && frame.cutX + w <= sheet.w && frame.cutY + h <= sheet.h) {
      const alpha = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) {
        const start = (frame.cutY + y) * sheet.w + frame.cutX;
        alpha.set(sheet.alpha.subarray(start, start + w), y * w);
      }
      got = { alpha, w, h };
    } else if (w > 0 && h > 0 && (src instanceof HTMLImageElement || src instanceof HTMLCanvasElement || (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap))) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(src, frame.cutX, frame.cutY, w, h, 0, 0, w, h);
        try {
          if (this.counts) {
            this.counts.readNow++;
            if (src instanceof HTMLImageElement) this.counts.plainImages++;
          }
          got = { alpha: alphaOfRgba(ctx.getImageData(0, 0, w, h).data, w * h), w, h };
        } catch {
          got = undefined;
        }
      }
    }
    this.seen.set(key, got);
    return got;
  }
}

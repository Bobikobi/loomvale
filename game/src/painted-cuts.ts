/**
 * The painting's own things in place of the kit's (painted-cuts-core.ts, pure and tested), the thin Phaser part: the first time a cut is worn, one texture is made of it from the land's sheet
 * (`cuts.png`) and entered in the bundle under a key of its own (`cut<piece>:<kit ref>`), so whatever reads a piece by its key (its size, its shadow, the hour's light) reads the cut's numbers.
 * Its normal map is cut from the sheet's own (`cuts_n.png`).
 */
import type * as Phaser from 'phaser';
import type { Bundle } from '@game/kernel';
import { ART_PX } from './walking';
import { retex } from './kitart';
import { firstRow } from './map-shift';
import { familyOf } from './nodedrawing';
import { offerMap } from './normal-maps';
import { CUT_DENSITY, CUT_KEY, OAK_CUT, cutAt, cutFrame, cutKindOf, cutPicks, cutSpots, oakCutFoot, oakDrawingAt, oakDrawings, oakFootOf, oakStumpOf, plateSwaps, type CutsData, type PlateBox, type PlateSwap } from './painted-cuts-core';
import { canvasOf } from './painted-woods';
import { LIES_FLAT } from './prop-depth';
import { variantBase } from './cast';

/** world units to a tile */
const T = 16;

export interface CutsLoad {
  data: CutsData;
  sheet: HTMLCanvasElement;
  normal?: HTMLCanvasElement;
}

/** Each piece's unit and its corner on that unit's sheet (scene.json `tiles.pieces`). */
type PlateSlots = readonly (readonly [number, number, number] | null)[];

/** The cuts of a land, or undefined for a land that has none or when the page asks for the kit's own (`nocuts`). A land whose sheet is missing draws the kit's own too. */
export async function readCuts(base: string, off = false): Promise<CutsLoad | undefined> {
  if (off) return undefined;
  try {
    const res = await fetch(`${base}/cuts.json`);
    if (!res.ok) return undefined;
    const picture = async (name: string): Promise<HTMLCanvasElement | undefined> => {
      const png = await fetch(`${base}/${name}`);
      return png.ok ? canvasOf(await png.blob()) : undefined;
    };
    const [data, sheet, normal] = await Promise.all([res.json() as Promise<CutsData>, picture('cuts.png'), picture('cuts_n.png').catch(() => undefined)]);
    if (data.format !== 1 || !sheet) return undefined;
    return { data, sheet, normal: normal && normal.width === sheet.width && normal.height === sheet.height ? normal : undefined };
  } catch {
    return undefined;
  }
}

/** The swaps of the plate's pieces (`plateSwaps`) by the unit whose sheet holds them. `slots`: each piece's unit and its corner on that unit's sheet. */
export function platedUnits(load: CutsLoad, objects: readonly PlateBox[], slots: PlateSlots): Map<number, PlateSwap[]> {
  const out = new Map<number, PlateSwap[]>();
  for (const s of plateSwaps(load.data, objects)) {
    const unit = slots[s.piece]?.[0];
    if (unit !== undefined) out.set(unit, [...(out.get(unit) ?? []), s]);
  }
  return out;
}

/** Whether a piece of a unit wears a cut. */
export function wearsCut(plated: ReadonlyMap<number, readonly PlateSwap[]> | undefined, unit: number, piece: number): boolean {
  return !!plated?.get(unit)?.some((s) => s.piece === piece);
}

/**
 * A unit's sheet of the plate's pieces with the cuts laid over the pieces that wear one. What a piece holds beside its bush (the bank behind it) stays. `relief`: the sheet is the pieces' normal maps
 * and takes the cuts' own, only where the cut has a pixel: that map is solid, its empty px face the viewer. Read back by the CPU, so the canvas is kept off the graphics card.
 */
export function platedSheet(load: CutsLoad, swaps: readonly PlateSwap[], slots: PlateSlots, picture: CanvasImageSource & { width: number; height: number }, relief: boolean): HTMLCanvasElement {
  const context = (w: number, h: number): CanvasRenderingContext2D => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c.getContext('2d', { willReadFrequently: true })!;
  };
  const ctx = context(picture.width, picture.height);
  ctx.drawImage(picture, 0, 0);
  if (relief && !load.normal) return ctx.canvas;
  for (const s of swaps) {
    const [, sx, sy] = slots[s.piece]!;
    const p = load.data.pieces[s.cut]!;
    const { x, y, w, h } = s.from;
    const cut = context(w, h);
    cut.drawImage(load.sheet, p.sx + x, p.sy + y, w, h, 0, 0, w, h);
    if (relief) {
      cut.globalCompositeOperation = 'source-in';
      cut.drawImage(load.normal!, p.sx + x, p.sy + y, w, h, 0, 0, w, h);
    }
    ctx.drawImage(cut.canvas, sx + s.at.x, sy + s.at.y);
  }
  return ctx.canvas;
}

export class PaintedCuts {
  private readonly picks: Map<string, number>;
  private readonly oaks: ReturnType<typeof oakDrawings>;

  constructor(private readonly textures: Phaser.Textures.TextureManager, private readonly bundle: Bundle, private readonly load: CutsLoad, x0: number, y0: number) {
    const spots = cutSpots(bundle, load.data);
    this.oaks = oakDrawings(load.data, spots, x0, y0, ART_PX);
    this.picks = cutPicks(load.data, spots, x0, y0, ART_PX, firstRow(bundle.map), this.oaks);
  }

  private oakAt(x: number, y: number) {
    return oakDrawingAt(this.oaks, Math.floor(x / T), Math.ceil(y / T) - 1);
  }

  /** Move the centered frame's origin to the old drawing's actual trunk. */
  oakCenter(x: number, y: number): number {
    const drawing = this.oakAt(x, y);
    if (!drawing) return x;
    const shift = oakCutFoot(this.load.data, this.load.data.pieces[drawing.cut]!)?.[0] ?? 0;
    return x + (drawing.flip ? -shift : shift) * T / ART_PX;
  }

  private readonly stumpPicks = new Map<string, ReturnType<typeof oakStumpOf>>();

  /** Every stage puts its own cut or stem center at the grown trunk's foot. */
  oakStage(key: string, x: number, y: number, piece?: string) {
    const data = this.load.data;
    const drawing = piece === undefined ? this.oakAt(x, y) : undefined;
    const foot = drawing ? oakCutFoot(data, data.pieces[drawing.cut]!) : oakFootOf(data, piece);
    const family = familyOf(this.bundle, key);
    const kind = cutKindOf(data, family);
    if (!foot || !kind) return undefined;
    const flip = drawing?.flip ?? false;
    if (kind === 'props/oak_stump') {
      const at = `${piece ?? drawing?.cut}:${flip}`;
      if (!this.stumpPicks.has(at)) this.stumpPicks.set(at, oakStumpOf(data, flip ? [-foot[0], foot[2], foot[1]] : foot, flip));
      const fit = this.stumpPicks.get(at);
      const info = fit && this.bundle.sprites[fit.stump.ref];
      if (!fit || !info || !this.textures.exists(fit.stump.ref)) return undefined;
      const { stump } = fit;
      return { ref: stump.ref, flip: fit.flip, x: fit.flip ? 1 - stump.x / info.w : stump.x / info.w, y: stump.y / info.h };
    }
    if (kind !== OAK_CUT && data.kinds[kind]?.stageOf !== OAK_CUT) return undefined;
    const i = drawing
      ? cutAt(data, this.picks, kind, Math.floor(x / T), Math.ceil(y / T) - 1)
      : data.pieces.findIndex((p) => p.kind === kind);
    if (i === undefined || i < 0) return undefined;
    const ref = this.skinCut(family, i);
    return ref === undefined ? undefined : { ref, flip, x: 0.5, y: 1 };
  }

  /** The key a kit piece is drawn from at a place (world units, its foot): the painting's own thing when the land has one, else undefined. */
  skin(key: string, x: number, y: number): string | undefined {
    if (CUT_KEY.test(key)) return key;
    const family = familyOf(this.bundle, key);
    const kind = cutKindOf(this.load.data, family);
    if (kind === undefined) return undefined;
    const i = cutAt(this.load.data, this.picks, kind, Math.floor(x / T), Math.ceil(y / T) - 1);
    if (i === undefined) return undefined;
    return this.skinCut(family, i);
  }

  private skinCut(family: string, i: number): string | undefined {
    const nk = `cut${i}:${family}`;
    return this.textures.exists(nk) || this.make(nk, i) ? nk : undefined;
  }

  /** Oak growth uses the same facing and foot as the standing cut. */
  oakFlip(x: number, y: number): boolean | undefined {
    return this.oakAt(x, y)?.flip;
  }

  /** Whether a texture key is a cut with a crown of leaves of its own (`crown`). */
  crowned(key: string): boolean {
    return CUT_KEY.test(key) && this.load.data.pieces[parseInt(key.slice(3), 10)]?.crown === true;
  }

  /** How a cut's tree sways where its picture does not say (painted-woods-sway.ts), and the pixels of its relief in the cut's own frame; undefined for a key that is no cut and a land without relief. */
  swayAt(key: string): { sway?: 'bush' | number; normal: () => Uint8ClampedArray } | undefined {
    const p = CUT_KEY.test(key) ? this.load.data.pieces[parseInt(key.slice(3), 10)] : undefined;
    const sheet = this.load.normal;
    if (!p || !sheet) return undefined;
    return { sway: p.sway, normal: () => {
      const c = this.framed(p, sheet, true);
      return c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    } };
  }

  /** A placed kit piece takes the painting's drawing; false when the land has none of it. */
  dress(o: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite): boolean {
    const nk = this.skin(o.texture.key, o.x, o.y);
    if (nk === undefined) return false;
    if (nk !== o.texture.key) {
      const { originX, originY } = o;
      retex(o, nk).setOrigin(originX, originY);
    }
    if (nk.endsWith(OAK_CUT)) o.setFlipX(this.oakFlip(o.x, o.y) ?? o.flipX);
    return true;
  }

  /** A cut in its own frame, from the land's sheet or from its relief (`flat`: a map's empty px face the viewer, tools/src/kit/normals.ts). */
  private framed(p: CutsData['pieces'][number], sheet: HTMLCanvasElement, flat: boolean): HTMLCanvasElement {
    const f = this.frameOf(p);
    const c = document.createElement('canvas');
    c.width = f.w;
    c.height = f.h;
    const ctx = c.getContext('2d')!;
    if (flat) {
      ctx.fillStyle = 'rgb(128,128,255)';
      ctx.fillRect(0, 0, f.w, f.h);
    }
    ctx.drawImage(sheet, p.sx, p.sy, p.w, p.h, f.x, 0, p.w, p.h);
    return c;
  }

  private frameOf(p: CutsData['pieces'][number]): ReturnType<typeof cutFrame> {
    return cutFrame(p, this.load.data.kinds[p.kind]!.pad, oakCutFoot(this.load.data, p)?.[0]);
  }

  private make(nk: string, i: number): boolean {
    const p = this.load.data.pieces[i]!;
    const f = this.frameOf(p);
    // filter 1 is Phaser's NEAREST; the class is imported for its types only
    this.textures.addCanvas(nk, this.framed(p, this.load.sheet, false))?.setFilter(1);
    const sprites = this.bundle.sprites as Record<string, Bundle['sprites'][string]>;
    // what lies flat takes the ground's light: with a map of its own the night pool would light it as a standing piece, and a lamp would throw its shadow
    const normal = LIES_FLAT.has(variantBase(p.kind.slice(p.kind.indexOf('/') + 1))) ? undefined : this.load.normal;
    sprites[nk] = { url: '', w: f.w, h: f.h, frames: 1, density: CUT_DENSITY, ...(normal ? { normal: true as const } : {}) };
    if (normal) offerMap(nk, () => this.framed(p, normal, true));
    return this.textures.exists(nk);
  }
}

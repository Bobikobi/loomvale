/**
 * The painting's own things in place of the kit's (painted-cuts-core.ts, pure and tested), the thin Phaser part: the first time a cut is worn, one texture is made of it from the land's sheet
 * (`cuts.png`) and entered in the bundle under a key of its own (`cut<piece>:<kit ref>`), so whatever reads a piece by its key (its size, its shadow, the hour's light) reads the cut's numbers.
 * Its normal map is cut from the sheet's own (`cuts_n.png`).
 */
import type * as Phaser from 'phaser';
import type { Bundle } from '@game/kernel';
import { ART_PX } from './walking';
import { retex } from './kitart';
import { offerMap } from './normal-maps';
import { CUT_DENSITY, CUT_KEY, OAK_CUT, placedCutFrame, placedCuts, plateSwaps, type CutsData, type PlateBox, type PlateSwap } from './painted-cuts-core';
import { unseatedKey } from './painted-seat';
import { canvasOf } from './painted-woods';
import { LIES_FLAT } from './prop-depth';
import { variantBase } from './cast';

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
  private readonly placed: ReturnType<typeof placedCuts>;

  constructor(private readonly textures: Phaser.Textures.TextureManager, private readonly bundle: Bundle, private readonly load: CutsLoad, x0: number, y0: number) {
    this.placed = placedCuts(bundle, load.data, x0, y0, ART_PX);
  }

  /** Move the centered frame's origin to the old drawing's actual trunk. */
  oakCenter(x: number, y: number): number {
    return this.placed.oakCenter(x, y);
  }

  /** Every stage puts its own cut or stem center at the grown trunk's foot. */
  oakStage(key: string, x: number, y: number, piece?: string) {
    const stage = this.placed.oakStage(key, x, y, piece);
    if (!stage) return undefined;
    const { cut, ref } = stage;
    return (cut ? this.skinCut(cut.family, cut.index) : this.textures.exists(ref)) ? stage : undefined;
  }

  /** The key a kit piece is drawn from at a place (world units, its foot): the painting's own thing when the land has one, else undefined. */
  skin(key: string, x: number, y: number): string | undefined {
    if (CUT_KEY.test(key)) return key;
    const cut = this.placed.skin(key, x, y);
    return cut && this.skinCut(cut.family, cut.index);
  }

  private skinCut(family: string, i: number): string | undefined {
    const nk = `cut${i}:${family}`;
    return this.textures.exists(nk) || this.make(nk, i) ? nk : undefined;
  }

  /** Oak growth uses the same facing and foot as the standing cut. */
  oakFlip(x: number, y: number): boolean | undefined {
    return this.placed.oakAt(x, y)?.flip;
  }

  /** Whether a texture key is a cut with a crown of leaves of its own (`crown`), seated or not. */
  crowned(texture: string): boolean {
    const key = unseatedKey(texture);
    return CUT_KEY.test(key) && this.load.data.pieces[parseInt(key.slice(3), 10)]?.crown === true;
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

  private make(nk: string, i: number): boolean {
    const p = this.load.data.pieces[i]!;
    const f = placedCutFrame(this.load.data, i);
    const of = (sheet: HTMLCanvasElement, flat: boolean): HTMLCanvasElement => {
      const c = document.createElement('canvas');
      c.width = f.w;
      c.height = f.h;
      const ctx = c.getContext('2d')!;
      if (flat) {
        // a map's empty px face the viewer (tools/src/kit/normals.ts)
        ctx.fillStyle = 'rgb(128,128,255)';
        ctx.fillRect(0, 0, f.w, f.h);
      }
      ctx.drawImage(sheet, p.sx, p.sy, p.w, p.h, f.x, 0, p.w, p.h);
      return c;
    };
    // filter 1 is Phaser's NEAREST; the class is imported for its types only
    this.textures.addCanvas(nk, of(this.load.sheet, false))?.setFilter(1);
    const sprites = this.bundle.sprites as Record<string, Bundle['sprites'][string]>;
    // what lies flat takes the ground's light: with a map of its own the night pool would light it as a standing piece, and a lamp would throw its shadow
    const normal = LIES_FLAT.has(variantBase(p.kind.slice(p.kind.indexOf('/') + 1))) ? undefined : this.load.normal;
    sprites[nk] = { url: '', w: f.w, h: f.h, frames: 1, density: CUT_DENSITY, ...(normal ? { normal: true as const } : {}) };
    if (normal) offerMap(nk, () => of(normal, true));
    return this.textures.exists(nk);
  }
}

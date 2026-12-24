/**
 * The cast and the kit objects on the painted lands (the owner's pick of 06.12 11:12, hub card camera-scale-0612): every figure, animal, prop and item is drawn from its NATIVE
 * sheet, never reduced. This step only says how large each stands: the painted mount lays a `density` over the sprite's entry (game/src/painted-scale.ts) so the engine shows
 * one sheet pixel at `KIT_ART_PX` (1) of an art pixel, as many device pixels as the painting's own pixel (game/src/view.ts frameRule); a person's body (the human, elf and skeleton sheets) at `BODY_ART_PX` (50/67) of that since 16.12. A clip's own fit comes on top.
 * Until 06.12 this step reduced each sheet by area to the figure's height (50/67 = 0.746) at bundle time, which kept 24-45 % of the library's one-pixel detail (task#005).
 *
 * The hand-cut objects (`CAST_OBJECT_ART_H` in object-sizes.ts) stand at a size of their own, held to the figure's: their factor is the height they are cut to over the tallest drawing of their sheet, read here
 * from the PNG; they are not whole blocks of device pixels (the owner's question of 06.12). Everything a sheet carries in its own pixels (anchors, hand and head points, frame
 * sizes) stays as it is, and the engine reads it through the density; only a stride's or a clip's travel, which the engine reads in art pixels, is carried by the factor.
 *
 * Pure parts are tested alone (tools/test/cast-scale.test.ts); `buildCast` reads the kit files `pnpm bundle` has copied (the hand-cut ones only) and returns the overlay.
 */
import { join } from 'node:path';
import { BODY_ART_PX, GROUND_FIND, KIT_ART_PX, isBodyPath, isCreaturePath } from '../../../game/src/contact';
import { readPng } from '../pngcache';
import { artHeightOf, townPersonFactor } from './object-sizes';

/** the one factor: art pixels per native sheet pixel (contact.ts KIT_ART_PX) */
export const CAST_SCALE = KIT_ART_PX;

/** the factor a sprite follows when it is not hand-cut: the kit's, and a person's body or a creature (contact.ts `isBodyPath`, `isCreaturePath`) times the body's (`BODY_ART_PX`, DECISIONS 2026-12-16) */
export const factorOf = (ref: string): number => {
  const path = ref.slice(ref.indexOf(':') + 1);
  return townPersonFactor(path) ?? (isBodyPath(path) || isCreaturePath(path) ? CAST_SCALE * BODY_ART_PX : CAST_SCALE);
};

/** the density a sheet of the painted density (4 sheet px per world unit, 64 a tile) is shown at so one of its pixels is `factor` art pixels */
export const densityFor = (factor: number): number => 4 / factor;

/** the folders of the kit that are drawn in the world at the density of the painted lands (tiles and the 16 px stand-ins are not) */
export const CAST_GROUPS: readonly string[] = ['chars', 'creatures', 'props', 'items'];

export interface Rgba {
  /** the sheet's width and height in pixels */
  width: number;
  height: number;
  data: Uint8Array | Buffer;
}

/** The tallest opaque drawing of any frame of a sheet, in rows. */
export function opaqueHeight(src: Rgba, cw: number, ch: number, cols: number, frames: number): number {
  let best = 0;
  for (let f = 0; f < frames; f++) {
    const x0 = (f % cols) * cw;
    const y0 = Math.floor(f / cols) * ch;
    let lo = ch;
    let hi = -1;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if ((src.data[((y0 + y) * src.width + x0 + x) * 4 + 3] ?? 0) > 0) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
    best = Math.max(best, hi - lo + 1);
  }
  return best;
}

/** The first and the last opaque row of a sheet's first frame. */
export function standRows(src: Rgba, cw: number, ch: number): [number, number] {
  const drawn = Array.from({ length: ch }, (_, y) => y).filter((y) => Array.from({ length: cw }, (_, x) => src.data[(y * src.width + x) * 4 + 3] ?? 0).some((a) => a > 0));
  if (!drawn.length) throw new Error('cast scale: a standing sheet with an empty first frame');
  return [drawn[0]!, drawn[drawn.length - 1]!];
}

/** The widest opaque drawing of any frame of a sheet, in columns. */
export function opaqueWidth(src: Rgba, cw: number, ch: number, cols: number, frames: number): number {
  let best = 0;
  for (let f = 0; f < frames; f++) {
    const x0 = (f % cols) * cw;
    const y0 = Math.floor(f / cols) * ch;
    let lo = cw;
    let hi = -1;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if ((src.data[((y0 + y) * src.width + x0 + x) * 4 + 3] ?? 0) > 0) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
    best = Math.max(best, hi - lo + 1);
  }
  return best;
}

/** What the bundle's sprite entry holds of a cast sprite (the fields this step reads and the ones it replaces). */
export interface CastSprite {
  url: string;
  w: number;
  h: number;
  frames: number;
  cols?: number;
  density: number;
  stride?: { travel_mpx: number; anchor: [number, number] };
  clip?: { anchor: [number, number]; verb?: string; view?: string; fit_permille?: number; hand?: [number, number][]; travel_mpx?: number };
  creature_clip?: { anchor: [number, number]; fit_permille?: number; head?: [number, number] };
}

/** The entry's replaced fields: what the painted page lays over the bundle's entry of the same ref. The sheet, its frames and its points stay the native ones. */
export interface CastOverlay {
  /** sheet pixels per world unit: 4 / the factor */
  density: number;
  /** a walk sheet's stride: the travel of one cycle carried by the factor, so the feet keep the ground (the engine reads it in art pixels) */
  stride?: NonNullable<CastSprite['stride']>;
  /** a clip's own travel, carried the same way */
  clip?: NonNullable<CastSprite['clip']>;
  /** an item only: the share of its size it is drawn at when it lies on the ground (contact.ts GROUND_FIND); absent where it is 1 */
  ground_permille?: number;
}

/** the kit-relative path of a bundle ref (`core/base-kit:chars/human_down` is `chars/human_down`) */
const pathOf = (ref: string): string => ref.slice(ref.indexOf(':') + 1);

/** Whether a sprite is part of the cast: a world sprite of the painted density, in one of the groups. */
export function inCast(ref: string, s: Pick<CastSprite, 'density'>): boolean {
  return s.density === 4 && CAST_GROUPS.includes(pathOf(ref).split('/')[0] ?? '');
}

/** The height a hand-cut object is cut to (`core/base-kit:props/sign` is looked up as `props/sign`), or undefined for one that follows the kit's factor. */
export const cutHeightOf = (ref: string): number | undefined => artHeightOf(pathOf(ref));

/** The overlay entry of one sprite shown at `factor` art pixels a sheet pixel. */
export function overlayOf(s: CastSprite, factor: number): CastOverlay {
  const out: CastOverlay = { density: densityFor(factor) };
  if (s.stride) out.stride = { ...s.stride, travel_mpx: Math.round(s.stride.travel_mpx * factor) };
  if (s.clip?.travel_mpx !== undefined) out.clip = { ...s.clip, travel_mpx: Math.max(1, Math.round(s.clip.travel_mpx * factor)) };
  return out;
}

export interface CastReport {
  sprites: number;
  /** the hand-cut sprites, with the factor each is shown at */
  cut: Record<string, number>;
}

/**
 * The overlay of every cast sprite of the bundle's table: the kit's factor, or for a hand-cut object the height it is cut to over the tallest drawing of its sheet (read at
 * `publicDir/<url>`). A sheet that is not the size its frames say stops the build. No picture is written. `family` gives the ref whose height a sprite is cut to: a node's
 * further drawing stands as tall as its first (nodedrawing.ts `familyOf`).
 */
export function buildCast(sprites: Record<string, CastSprite>, publicDir: string, family: (ref: string) => string = (ref) => ref): { overlay: Record<string, CastOverlay>; stand: Record<string, [number, number]>; report: CastReport } {
  const overlay: Record<string, CastOverlay> = {};
  // a race's standing sheet from the front only: the first and the last row its first frame draws, so a house and the page's windows know how tall the body is drawn and where its soles are (game/src/body-rows.ts)
  const stand: Record<string, [number, number]> = {};
  const cut: Record<string, number> = {};
  const sheetOf = (s: CastSprite) => ({ png: readPng(join(publicDir, s.url)), cols: s.cols ?? s.frames });
  const widthOf = (s: CastSprite): number => {
    const { png, cols } = sheetOf(s);
    return opaqueWidth(png, s.w, s.h, cols, s.frames);
  };
  const source = Object.entries(sprites).find(([ref, s]) => inCast(ref, s) && pathOf(ref) === GROUND_FIND.source);
  // art px: the source plant's width as it stands, times the share a find may have of it
  let cap: number | undefined;
  if (source) {
    const [ref, s] = source;
    const { png, cols } = sheetOf(s);
    const height = cutHeightOf(ref);
    cap = widthOf(s) * (height === undefined ? CAST_SCALE : height / opaqueHeight(png, s.w, s.h, cols, s.frames)) * GROUND_FIND.ofWidth;
  }
  for (const [ref, s] of Object.entries(sprites).sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (!inCast(ref, s)) continue;
    const height = cutHeightOf(family(ref));
    let factor = factorOf(ref);
    if (height !== undefined) {
      const png = readPng(join(publicDir, s.url));
      const cols = s.cols ?? s.frames;
      const rows = Math.ceil(s.frames / cols);
      if (png.width !== cols * s.w || png.height !== rows * s.h) throw new Error(`cast scale: ${ref} is ${png.width} x ${png.height}, its ${s.frames} frames of ${s.w} x ${s.h} in ${cols} columns need ${cols * s.w} x ${rows * s.h}`);
      factor = height / opaqueHeight(png, s.w, s.h, cols, s.frames);
      cut[ref] = factor;
    }
    overlay[ref] = overlayOf(s, factor);
    if (isBodyPath(pathOf(ref)) && s.clip?.verb === 'idle' && s.clip.view === 'front') stand[ref] = standRows(sheetOf(s).png, s.w, s.h);
    if (cap !== undefined && pathOf(ref).startsWith('items/')) {
      const permille = Math.floor((cap * 1000) / (widthOf(s) * factor));
      if (permille < 1000) overlay[ref]!.ground_permille = permille;
    }
  }
  return { overlay, stand, report: { sprites: Object.keys(overlay).length, cut } };
}

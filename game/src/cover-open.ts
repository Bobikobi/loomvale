/**
 * The see-through opening in a thing drawn before the figure, as the night's light reads it. Without it the light took the thing as whole there: the body's own light was cut out under it and the
 * thing's was laid on the body, so the arch's joints ran across a chest. The opening is the picture the see-through already has (painted.ts seeTexture), laid on the land's art px grid from the same
 * rounding as the body's own place (casterKey), so it moves when the body's key moves and never by itself. Nothing is copied: a cover keeps its own alpha and carries this beside it. Pure, no Phaser.
 */

export interface CoverOpening {
  /** its corner in the world */
  x: number;
  y: number;
  w: number;
  h: number;
  /** the opening's picture, RGBA, its alpha how far the thing is thinned */
  data: ArrayLike<number>;
}

/** The light turns once, where the see-through is half open: nothing here follows its easing. */
export const OPEN_FROM = 0.5;
/** At most this many things before the figure are read with their opening; the ones past it stay whole. */
export const OPEN_MOST = 4;

/** Whether texel (i, j) of the opening's picture is more open than not. */
export function isOpen(o: CoverOpening, i: number, j: number): boolean {
  return i >= 0 && j >= 0 && i < o.w && j < o.h && o.data[(j * o.w + i) * 4 + 3]! >= 128;
}

/** The land's art px (whole) that the opening's corner lies on: the body's own floored place and the opening's fixed offset from it, so a body between two pixels has one answer. */
export function openCell(bodyAt: number, middle: number, origin: number, size: number, art: number): number {
  // the offset is the frame's own; what a float leaves on it is taken off before it is rounded
  const off = Math.round(Math.round((middle - bodyAt) * art * 64) / 64);
  return Math.floor((bodyAt - origin) * art) + off - size / 2;
}

type Keyed = { key: string; open?: CoverOpening };

/** The covers the figure reads with an opening: one record a thing, made again only when the cover, the opening's place or its picture changes. The thing's plain record stays as it is for every other body. */
export class OpenCovers<T extends object, C extends Keyed> {
  /** records made, for a measure and the test: none while the figure stands */
  made = 0;
  private readonly held = new WeakMap<T, { base: C; key: string; cover: C }>();

  of(thing: T, base: C, opening: { key: string; at: () => CoverOpening }): C {
    const h = this.held.get(thing);
    if (h && h.base === base && h.key === opening.key) return h.cover;
    const cover = { ...base, key: `${base.key}|o${opening.key}`, open: opening.at() };
    this.held.set(thing, { base, key: opening.key, cover });
    this.made++;
    return cover;
  }
}

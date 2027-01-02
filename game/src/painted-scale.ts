/**
 * The cast and the kit objects at the painted lands' size, from their NATIVE sheets (the owner's pick of 06.12 11:12, hub card camera-scale-0612; until then reduced at
 * build time, DECISIONS 2026-11-29): `pnpm bundle` writes for every figure, animal, prop and item the density it is shown at (`generated/cast-scale.json`, from
 * tools/src/kit/cast-scale.ts): one sheet pixel at contact.ts `KIT_ART_PX` (1) of an art pixel, or the hand-cut height's own factor. A painted land lays that over its
 * copy of the bundle's sprites; the sheets, their frames and their points stay the kit's own. The pixel ground never reads this file and keeps the bundle as it is.
 */
import type { SpriteInfo } from '@game/kernel';
import { FIGURE_ART_H } from './contact';
import overlay from './generated/cast-scale.json';
import { uiOriginals } from './cast-scale-ui';

type Entry = Record<string, unknown>;

/**
 * The people the kit still draws at 16 px per tile, with the rows their open-eyed drawing covers. The reduction at bundle time takes only the rich sheets, so on a painted
 * land these showed at 1.7 times the figure's height (public #1118's lane, 06.12). Until their redraw each is shown smaller, as tall as the figure: a placeholder. The elder and
 * the trader are redrawn rich (07.12) and left it; the table stays, empty, for the next person drawn at 16 px (a test holds every core person to a row or a rich sheet).
 */
export const SMALL_PEOPLE_ROWS: Readonly<Record<string, number>> = {};

/** The painted lands' art pixels in one pixel of a 16 px sheet. */
const ART_PX_PER_SMALL_PX = 4;

/** The factor (permille, on top of the sheet's density) that shows a 16 px person of `rows` rows as tall as the figure. */
export function smallPersonFit(rows: number): number {
  return Math.round((FIGURE_ART_H * 1000) / (rows * ART_PX_PER_SMALL_PX));
}

/** The art pixels one sheet pixel of a cast sprite stands at on a painted land (its density's share, before a clip's fit), by ref; absent for every other sprite. */
export const castFactor = new Map<string, number>();

/** The share of its size an item is drawn at where it lies on the ground (contact.ts GROUND_FIND), by ref; absent where it is 1. */
const groundShare = new Map<string, number>();

/** The share of its size the sprite is drawn at as a find on the ground; 1 for anything the cast does not cap, and on the pixel ground. */
export function groundFit(ref: string): number {
  return groundShare.get(ref) ?? 1;
}

/** The share of a frame box kept from before 06.12, by ref (see `frameBoxShare`); absent where it is 1. */
const boxShare = new Map<string, number>();

/**
 * The share a cast sprite's frame box (its frame at its density and fit) has of the box it had while the cast was reduced (before 06.12). A figure's, an animal's and an
 * item's frame was kept then and its drawing shrank inside it, at fit 1: the box was the frame at density 4; it is now the factor times the clip's fit of that. A prop's
 * frame shrank with its drawing, so its box is what it was (1). For the few reads that measure from the frame's edge, not the drawing (where the fight words rise, how deep
 * a fall sinks, how large a dropped item is laid), so they keep their distance.
 */
export function frameBoxShare(ref: string): number {
  return boxShare.get(ref) ?? 1;
}

/** The fit a kit frame uses on top of its sheet density. */
export function spriteFit(info: SpriteInfo | undefined): number {
  const fitted = info as (SpriteInfo & { clip?: { fit_permille?: number }; creature_clip?: { fit_permille?: number }; stand_fit_permille?: number }) | undefined;
  return (fitted?.clip?.fit_permille ?? fitted?.creature_clip?.fit_permille ?? fitted?.stand_fit_permille ?? 1000) / 1000;
}

/** `sprites` with the cast's density laid over it (in place); the entries the page's own pictures need as drawn are kept in `uiOriginals`. */
export function castScaled<T extends Record<string, SpriteInfo>>(sprites: T, smallPeople: Readonly<Record<string, number>> = SMALL_PEOPLE_ROWS, remember = true): T {
  for (const [ref, change] of Object.entries(overlay as Record<string, Entry>)) {
    const was = sprites[ref];
    if (!was) continue;
    if (remember) {
      uiOriginals.set(ref, was);
      const factor = 4 / (change.density as number);
      castFactor.set(ref, factor);
      if (change.ground_permille !== undefined) groundShare.set(ref, (change.ground_permille as number) / 1000);
      const info = was as SpriteInfo & { clip?: { fit_permille?: number }; creature_clip?: { fit_permille?: number } };
      if (!/(^|:)props\//.test(ref)) boxShare.set(ref, (factor * (info.clip?.fit_permille ?? info.creature_clip?.fit_permille ?? 1000)) / 1000);
    }
    (sprites as Record<string, SpriteInfo>)[ref] = { ...was, ...change } as SpriteInfo;
  }
  for (const [ref, rows] of Object.entries(smallPeople)) {
    const was = sprites[ref];
    if (was?.density === 1) (sprites as Record<string, SpriteInfo>)[ref] = { ...was, stand_fit_permille: smallPersonFit(rows) } as SpriteInfo;
  }
  return sprites;
}

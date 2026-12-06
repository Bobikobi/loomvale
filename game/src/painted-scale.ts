/**
 * The cast and the kit objects at the painted lands' size (DECISIONS 2026-11-29): `pnpm bundle` reduces every figure, animal, prop and item from its native sheet to the
 * figure's painted height (tools/src/kit/cast-scale.ts, one factor from contact.ts `FIGURE_ART_H`) and writes where each reduced sheet lies and what changes in its entry
 * (`generated/cast-scale.json`). A painted land lays that over its copy of the bundle's sprites, so the world draws the reduced sheets one sheet pixel to one art pixel;
 * the pixel ground never reads this file and keeps the bundle as it is.
 */
import type { SpriteInfo } from '@game/kernel';
import { FIGURE_ART_H } from './contact';
import overlay from './generated/cast-scale.json';
import { uiOriginals } from './cast-scale-ui';

type Entry = Record<string, unknown>;

/**
 * The people the kit still draws at 16 px per tile, with the rows their open-eyed drawing covers. The reduction at bundle time takes only the rich sheets, so on a painted
 * land these showed at 1.7 times the figure's height (public #1118's lane, 06.12). Until their redraw each is shown smaller, as tall as the figure: a placeholder, as blocky
 * as before, and the height of each person is the owner's to set with their new look.
 */
export const SMALL_PEOPLE_ROWS: Readonly<Record<string, number>> = {
  'core/base-kit:chars/elder': 21,
  'core/base-kit:chars/elder_blink': 21,
  'core/base-kit:chars/trader': 23,
  'core/base-kit:chars/trader_blink': 23,
};

/** The painted lands' art pixels in one pixel of a 16 px sheet. */
const ART_PX_PER_SMALL_PX = 4;

/** The factor (permille, on top of the sheet's density) that shows a 16 px person of `rows` rows as tall as the figure. */
export function smallPersonFit(rows: number): number {
  return Math.round((FIGURE_ART_H * 1000) / (rows * ART_PX_PER_SMALL_PX));
}

/** `sprites` with the reduced cast laid over it (in place); the entries the page's own pictures need as drawn are kept in `uiOriginals`. */
export function castScaled<T extends Record<string, SpriteInfo>>(sprites: T): T {
  for (const [ref, change] of Object.entries(overlay as Record<string, Entry>)) {
    const was = sprites[ref];
    if (!was) continue;
    uiOriginals.set(ref, was);
    (sprites as Record<string, SpriteInfo>)[ref] = { ...was, ...change } as SpriteInfo;
  }
  for (const [ref, rows] of Object.entries(SMALL_PEOPLE_ROWS)) {
    const was = sprites[ref];
    if (was?.density === 1) (sprites as Record<string, SpriteInfo>)[ref] = { ...was, stand_fit_permille: smallPersonFit(rows) } as SpriteInfo;
  }
  return sprites;
}

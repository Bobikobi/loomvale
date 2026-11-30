/**
 * The cast and the kit objects at the painted lands' size (DECISIONS 2026-11-29): `pnpm bundle` reduces every figure, animal, prop and item from its native sheet to the
 * figure's painted height (tools/src/kit/cast-scale.ts, one factor from contact.ts `FIGURE_ART_H`) and writes where each reduced sheet lies and what changes in its entry
 * (`generated/cast-scale.json`). A painted land lays that over its copy of the bundle's sprites, so the world draws the reduced sheets one sheet pixel to one art pixel;
 * the pixel ground never reads this file and keeps the bundle as it is.
 */
import type { SpriteInfo } from '@game/kernel';
import overlay from './generated/cast-scale.json';
import { uiOriginals } from './cast-scale-ui';

type Entry = Record<string, unknown>;

/** `sprites` with the reduced cast laid over it (in place); the entries the page's own pictures need as drawn are kept in `uiOriginals`. */
export function castScaled<T extends Record<string, SpriteInfo>>(sprites: T): T {
  for (const [ref, change] of Object.entries(overlay as Record<string, Entry>)) {
    const was = sprites[ref];
    if (!was) continue;
    uiOriginals.set(ref, was);
    (sprites as Record<string, SpriteInfo>)[ref] = { ...was, ...change } as SpriteInfo;
  }
  return sprites;
}

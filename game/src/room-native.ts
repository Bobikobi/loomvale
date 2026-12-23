/**
 * The sheets the shop room is laid out for (DECISIONS 2026-12-06, the room's scale on a painted land). The room puts its pieces on a grid of 16-unit tiles: the counter spans five,
 * the back wall is two runs of three and a half, the figure stands about one tile tall. A painted land shows the cast reduced to 0.75 of that (painted-scale.ts), which left the
 * counter four tiles short of its place, a gap in the wall and the player the smallest thing in the room. So the room reads the native entry of each sheet it draws, which
 * `painted-scale.ts` keeps in `uiOriginals`, and loads that sheet under its own name beside the reduced one.
 */
import type { SpriteInfo } from '@game/kernel';

/** What the native copy of a sheet is called: the ref after this prefix. */
export const NATIVE = 'room:';

/** The furniture of the food room, by name under `props/` (the floor's tiles are 16 px and never reduced). */
export const FOOD_PROPS: readonly string[] = ['room_wall_left', 'room_wall_right', 'runner', 'door_mat', 'hearth', 'shop_window', 'jar_shelf', 'counter', 'scale', 'shop_cat', 'pear_barrel', 'mushroom_crate', 'potted_herb', 'flour_sack', 'counter_stew', 'counter_tea'];

/** The pieces of a character's home, by name under `props/` (the desk and the wall map of the cottage room, DECISIONS 2026-12-21; the shelf and the barrel from the existing kit; the lantern that lights the room at night): loaded only when a character has a home. The cellar's bed and the stairs down to it (DECISIONS 2026-12-22) are drawn in the kit. */
export const HOME_PROPS: readonly string[] = ['maru_desk', 'maru_map', 'shelf', 'pear_barrel', 'maru_bed', 'maru_stairs', 'hanging_lantern'];

/** How tall the player stands in a room, in art pixels: the native walk sheet in its clothes (the head's top to the soles, 140 screen pixels at 1080). */
export const PLAYER_ROOM_ART_H = 70;

/** The rows a keeper's drawing covers in its sheet (both 128 px a side at density 4), by ref. */
export const KEEPER_ROWS: Readonly<Record<string, number>> = {
  'core/base-kit:chars/trader': 96,
  'core/base-kit:chars/trader_blink': 96,
  // Maru at home (home-hours.ts): his standing sheet from the front gives the size of all his sheets, which are cut in one frame
  'core/base-kit:chars/maru_idle_front': 65,
  'core/base-kit:chars/elder': 88,
};

/**
 * World units a sheet pixel of the keeper stands at in a room: as tall as the player, as they are in the valley, on every ground (a painted land's own size for the town left a doll
 * behind the counter). A keeper whose rows are not written here (a creator's own) stands at the size their sheet is drawn for.
 */
export function keeperScale(ref: string, density: number): number {
  const rows = KEEPER_ROWS[ref];
  return rows === undefined ? 1 / density : PLAYER_ROOM_ART_H / rows / 4;
}

/** The native entry of each ref a painted land reduced, under its room name; a ref nothing reduced (the pixel ground, a 16 px sheet) has none. */
export function nativeEntries(refs: Iterable<string>, originals: ReadonlyMap<string, SpriteInfo>): Map<string, SpriteInfo> {
  const out = new Map<string, SpriteInfo>();
  for (const ref of refs) {
    const info = originals.get(ref);
    if (info) out.set(NATIVE + ref, info);
  }
  return out;
}

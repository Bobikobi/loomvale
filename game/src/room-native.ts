/**
 * The sheets the shop room is laid out for (DECISIONS 2026-12-06, the room's scale on a painted land). The room puts its pieces on a grid of 16-unit tiles: the counter spans five,
 * the back wall is two runs of three and a half, the figure stands about one tile tall. A painted land shows the cast reduced to 0.75 of that (painted-scale.ts), which left the
 * counter four tiles short of its place, a gap in the wall and the player the smallest thing in the room. So the room reads the native entry of each sheet it draws, which
 * `painted-scale.ts` keeps in `uiOriginals`, and loads that sheet under its own name beside the reduced one.
 */
import type { SpriteInfo } from '@game/kernel';
import { type ClipSprites, clipFor } from './clips';
import type { Dir } from './input';

/** What the native copy of a sheet is called: the ref after this prefix. */
export const NATIVE = 'room:';

/** The furniture of the food room, by name under `props/` (the floor's tiles are 16 px and never reduced). */
export const FOOD_PROPS: readonly string[] = ['room_wall_left', 'room_wall_right', 'runner', 'door_mat', 'hearth', 'shop_window', 'jar_shelf', 'counter', 'scale', 'shop_cat', 'pear_barrel', 'mushroom_crate', 'potted_herb', 'flour_sack', 'counter_stew', 'counter_tea'];

/** The pieces of a character's home, by name under `props/` (the desk and the wall map of the cottage room, DECISIONS 2026-12-21; the shelf and the barrel from the existing kit; the lantern that lights the room at night): loaded only when a character has a home. The cellar's bed and the stairs down to it (DECISIONS 2026-12-22) are drawn in the kit. */
export const HOME_PROPS: readonly string[] = ['maru_desk', 'maru_map', 'shelf', 'pear_barrel', 'maru_bed', 'maru_stairs', 'hanging_lantern'];

/** How tall the player stands in a room, in art pixels: the native walk sheet in its clothes (the head's top to the soles, 140 screen pixels at 1080). */
export const PLAYER_ROOM_ART_H = 70;

/** The row the soles stand on in every clip sheet of a body (128 px a side, the body 96 rows tall). */
const CLIP_SOLE = 118;

/** How far over a room's ground point the soles stand, world units: where the walk sheets, which have room below them, put them. */
const SOLE_UP = 6.75;

/** The origin (share of the frame's height) that stands a clip sheet's soles where the walk sheet's stood, at `scale` world units a sheet pixel. */
export function clipSole(h: number, scale: number): number {
  return (CLIP_SOLE + SOLE_UP / scale) / h;
}

/** The row under the soles in a clip sheet drawn 96 art px tall (128 px a side), a share of its height. */
const SOLE = 118 / 128;

/**
 * How a clip sheet is laid in a room: its scale (world units a sheet pixel) and its origin. A painted house draws its people whole (room-house.ts BODY), every race, the soles on the ground
 * point; any other room at the size the valley gives the race (`fit_permille`), the soles where the walk sheet's stood.
 */
export function clipLay(info: { h: number; density: number; clip?: { fit_permille?: number } }, house: boolean): { scale: number; origin: number } {
  if (house) return { scale: 1 / info.density, origin: SOLE };
  const scale = (info.clip?.fit_permille ?? 1000) / 1000 / info.density;
  return { scale, origin: clipSole(info.h, scale) };
}

/**
 * What a distance walked in a room counts for on the walk sheet's reduced entry, so a pose covers the ground it covers as drawn: the reduced step over the native one, 1 where nothing was
 * reduced. In a painted house (`house`) the sheet is drawn whole, so its step is longer by what its fit takes off elsewhere.
 */
export function nativeStep(sprites: Readonly<Record<string, SpriteInfo>>, originals: ReadonlyMap<string, SpriteInfo>, race: string, dir: Dir, house = false): number {
  const key = clipFor(sprites as ClipSprites, 'jog', race, dir)?.key;
  if (key === undefined) return 1;
  const clip = (info: SpriteInfo | undefined) => (info as ClipSprites[string] | undefined)?.clip;
  const now = clip(sprites[key])?.travel_mpx;
  const native = clip(originals.get(key));
  const step = now && native?.travel_mpx ? now / native.travel_mpx : 1;
  return house ? (step * ((native ?? clip(sprites[key]))?.fit_permille ?? 1000)) / 1000 : step;
}

/** The rows a keeper's drawing covers in its sheet (both 128 px a side at density 4), by ref. */
export const KEEPER_ROWS: Readonly<Record<string, number>> = { 'core/base-kit:chars/trader': 96, 'core/base-kit:chars/trader_blink': 96 };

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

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

/** The rows of a body drawn as tall as a painted house's people (room-house.ts BODY_ART). */
const TALL_ROWS = 96;

/**
 * How a race's body lies in its clip sheets: how many rows tall it stands, and the row under its soles. Read from the race's own standing sheet from the front, whose rows the bundle
 * measures (`stand_rows`, tools/src/kit/cast-scale.ts), so a sheet drawn at another size needs no number here. Undefined for a race with no such sheet.
 */
export function standOf(sprites: Readonly<Record<string, SpriteInfo>>, race: string): { rows: number; sole: number } | undefined {
  const key = clipFor(sprites as ClipSprites, 'idle', race, 'down')?.key;
  const rows = key === undefined ? undefined : (sprites[key] as SpriteInfo & { stand_rows?: readonly [number, number] }).stand_rows;
  return rows && { rows: rows[1] - rows[0] + 1, sole: rows[1] + 1 };
}

/** How far over a room's ground point the soles stand, world units: where the walk sheets, which have room below them, put them. */
const SOLE_UP = 6.75;

/** The origin (share of the frame's height) that stands a clip sheet's soles where the walk sheet's stood, at `scale` world units a sheet pixel. */
export function clipSole(h: number, scale: number, sole: number): number {
  return (sole + SOLE_UP / scale) / h;
}

/** How tall a race stands in the valley, as a share of a body drawn 96 rows tall and shown as drawn: the rows its standing sheet from the front draws, at that sheet's fit. */
function standFit(sprites: Readonly<Record<string, SpriteInfo>>, originals: ReadonlyMap<string, SpriteInfo>, race: string): number {
  const key = clipFor(sprites as ClipSprites, 'idle', race, 'down')?.key;
  const info = key === undefined ? undefined : ((originals.get(key) ?? sprites[key]) as ClipSprites[string] | undefined);
  return ((standOf(sprites, race)?.rows ?? TALL_ROWS) / TALL_ROWS) * ((info?.clip?.fit_permille ?? 1000) / 1000);
}

/**
 * How much larger than the valley's own size a painted house draws its people: the human stands a body tall (room-house.ts BODY), and every other race keeps its height against the human's
 * (the owner, DECISIONS 2026-12-14: the elf taller, the skeleton shorter).
 */
export function houseZoom(sprites: Readonly<Record<string, SpriteInfo>>, originals: ReadonlyMap<string, SpriteInfo>): number {
  return 1 / standFit(sprites, originals, 'core/human');
}

/** A race's height against the human's, for a body in a painted house that has only its walk sheet to stand on. */
export function raceTall(sprites: Readonly<Record<string, SpriteInfo>>, originals: ReadonlyMap<string, SpriteInfo>, race: string): number {
  return standFit(sprites, originals, race) * houseZoom(sprites, originals);
}

/**
 * How a clip sheet is laid in a room: its scale (world units a sheet pixel) and its origin. At the size the valley gives the race (`fit_permille`), the soles where the walk sheet's stood;
 * in a painted house `zoom` times that (`houseZoom`), the soles on the ground point. `sole` is the row under the race's soles (`standOf`); a race with no standing sheet stands on the frame's edge.
 */
export function clipLay(info: { h: number; density: number; clip?: { fit_permille?: number } }, sole = info.h, zoom?: number): { scale: number; origin: number } {
  const scale = (info.clip?.fit_permille ?? 1000) / 1000 / info.density;
  return zoom === undefined ? { scale, origin: clipSole(info.h, scale, sole) } : { scale: scale * zoom, origin: sole / info.h };
}

/**
 * What a distance walked in a room counts for on the walk sheet's reduced entry, so a pose covers the ground it covers as drawn: the reduced step over the native one, 1 where nothing was
 * reduced. In a painted house the figure is `zoom` times as large, and so is its step.
 */
export function nativeStep(sprites: Readonly<Record<string, SpriteInfo>>, originals: ReadonlyMap<string, SpriteInfo>, race: string, dir: Dir, zoom = 1): number {
  const key = clipFor(sprites as ClipSprites, 'jog', race, dir)?.key;
  const travel = (info: SpriteInfo | undefined): number | undefined => (info as ClipSprites[string] | undefined)?.clip?.travel_mpx;
  const now = key === undefined ? undefined : travel(sprites[key]);
  const drawn = key === undefined ? undefined : travel(originals.get(key));
  return (now && drawn ? now / drawn : 1) / zoom;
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

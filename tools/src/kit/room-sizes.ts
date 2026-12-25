/**
 * How large the things of a painted room are drawn beside a person in it (game/painted/rooms/<sheet>.json; the look: docs/design/places/valley-room.md). A person in a room is `BODY_ART` art px
 * (room-house.ts), 1.75 m. A thing over 0.5 m is drawn at most `ROOM_MAX` times life; at 0.5 m and under at most `SMALL_MAX`, as in the valley (object-sizes.ts), so that a mug still reads.
 * Every piece a room draws apart (`stand`) has a row here, so a new one is measured before it lands; what is painted into the room's wall may have one. The shop drawn on 22.12 fails it (tools/test/room-sizes.test.ts).
 */
import { BODY_ART } from '../../../game/src/room-house';
import { FIGURE_M, SMALL_M, SMALL_MAX } from './object-sizes';

export const ROOM_MAX = 1.3;

/** The thing's real size in metres along the side it is measured by: `w` across the picture, `h` up it. */
export type RoomSize = { w: number } | { h: number };

export const ROOM_SIZES: Readonly<Record<string, Readonly<Record<string, RoomSize>>>> = {
  'maru-house': {
    stool: { h: 0.5 }, water_bucket: { h: 0.45 }, stair_rail: { w: 2.2 }, low_wall_side: { h: 2.2 }, low_wall_front: { w: 2.6 }, egg_basket: { w: 0.4 }, stone_hearth: { h: 1.1 }, split_logs: { w: 0.6 }, broom: { h: 1.4 },
    house_window: { w: 1 }, house_bed: { h: 2 }, maru_desk: { w: 1.3 }, kitchen_table: { w: 1.2 }, washroom_door: { h: 1.9 }, grain_sack: { h: 0.5 },
  },
  'pell-shop': {
    runner: { w: 0.9 }, counter: { w: 2.8 }, staffs: { h: 1.5 }, front_baskets: { w: 0.8 }, trowel_bucket: { h: 0.65 }, potted_herb: { h: 0.5 }, grain_sack: { h: 0.6 }, sleeping_cat: { w: 0.45 }, counter_basket: { w: 0.4 }, scales: { w: 0.4 }, counter_lantern: { h: 0.3 },
    shop_window: { w: 1 }, chimney: { w: 2 }, iron_stove: { h: 0.75 }, stew_pot: { w: 0.35 }, goods_shelf: { w: 1 }, red_jar: { h: 0.25 }, clay_mug: { h: 0.12 },
  },
};

/** How many times life `art` px are for a thing of `metres`, beside a person of `body` art px. */
export const timesLife = (art: number, metres: number, body: number = BODY_ART): number => (art / body) * (FIGURE_M / metres);

/** Why a thing is too large beside the person, or undefined. */
export function roomSizeProblem(size: RoomSize, w: number, h: number, body: number = BODY_ART): string | undefined {
  const [art, metres, side] = 'w' in size ? [w, size.w, 'wide'] : [h, size.h, 'high'];
  const most = metres <= SMALL_M ? SMALL_MAX : ROOM_MAX;
  const times = timesLife(art, metres, body);
  if (times <= most) return undefined;
  return `is drawn ${art} art px ${side}, ${times.toFixed(2)} times life beside a person of ${body}; ${metres} m may be ${Math.floor((most * metres * body) / FIGURE_M)} at most (${most} times)`;
}

export interface RoomPieces {
  id: string;
  stand: readonly { id: string }[];
  objects: readonly { id: string; frame: readonly number[] }[];
}

/** Everything wrong with the sizes of one painted room, a line each. */
export function roomSizeProblems(d: RoomPieces, table: Readonly<Record<string, RoomSize>> = ROOM_SIZES[d.id] ?? {}): string[] {
  const rows = new Map(d.objects.map((o) => [o.id, o.frame]));
  const out = d.stand.filter((s) => !table[s.id]).map((s) => `${s.id} has no row in ROOM_SIZES (tools/src/kit/room-sizes.ts): give it its real size in metres`);
  for (const [id, size] of Object.entries(table)) {
    const frame = rows.get(id);
    const message = frame ? roomSizeProblem(size, frame[2]!, frame[3]!) : 'has a size in ROOM_SIZES and is not in the room';
    if (message) out.push(`${id} ${message}`);
  }
  return out;
}

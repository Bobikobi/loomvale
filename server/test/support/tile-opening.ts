/**
 * An opening that uses every kind of tile a step can name, for the tests of a map that moved inside a larger one (`map.moved`): a walk, a gather,
 * a fire of one's own (`kindle`), a snare set and looked at, and looked at again with its catch, a stone lifted from its spot, stones thrown at small
 * game and at open ground, and a bag arranged. The script reads
 * its places off the world it is played in, so it plays on any map with a bush, a meadow and small game in reach of the wake.
 */
import { makeWalkable, snarePrey, step, widenSeed, type Action, type Bundle, type Seed, type Tile } from '@game/kernel';

import { seedFor } from '../../../tools/test/helpers/world.js';
import { LocalPhone } from './phone.js';

const STONE = 'core/stone';
const SIDES: readonly Tile[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** The world given, with what the script uses in the human's first outfit (an opening may hold only what its own steps gave it), the stones cut small so the bag takes them all. */
export function outfitted(world: Bundle): Bundle {
  const races = structuredClone(world.races);
  races['core/human']!.outfit = [...world.camps['core/campfire']!.inputs, { item: STONE, qty: 4 }, { item: 'core/snare', qty: 1 }, { item: 'core/basket', qty: 1 }];
  const items = { ...world.items, [STONE]: { ...world.items[STONE]!, size: [1, 1] as [number, number] } };
  return { ...world, races, items, tag: `${world.tag}+outfitted` };
}

/** A key that wakes on the west bank, where the script's places are. */
export function westBankKey(world: Bundle): { number: number; seed: Seed } {
  const number = seedFor(world, 'core/west-bank');
  return { number, seed: widenSeed(number) };
}

/** The last answer of `tried`, for the message of a script that finds no place. */
let refused = '';

/** Whether the phone's own kernel would take this step from `at`, now, and what it would tell. */
function tried(phone: LocalPhone, at: Tile, action: Action) {
  const state = structuredClone(phone.state);
  state.player.at = [at[0], at[1]];
  const result = step(phone.bundle, state, action, Math.max(state.tick, state.player.busyUntil));
  if (!result.ok) refused = result.error;
  return result.ok ? result.events : undefined;
}

/** Walk to the nearest tile from which one of the steps `make` names for it plays (and `wanted` likes what it tells), and make it. */
async function actFrom(phone: LocalPhone, make: (at: Tile) => Action[], wanted: (events: { e: string }[]) => boolean = () => true): Promise<Action> {
  const { map } = phone.bundle;
  const walkable = makeWalkable(phone.bundle);
  const [px, py] = phone.state.player.at;
  const tiles: Tile[] = [];
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (walkable(x, y, phone.state.player) && Math.abs(x - px) + Math.abs(y - py) <= 12) tiles.push([x, y]);
  // nearest first, ties by row and column counted from the player, so a map that moved whole gives the same tile
  tiles.sort((a, b) => Math.abs(a[0] - px) + Math.abs(a[1] - py) - Math.abs(b[0] - px) - Math.abs(b[1] - py) || a[1] - b[1] || a[0] - b[0]);
  for (const at of tiles) {
    for (const action of make(at)) {
      const events = tried(phone, at, action);
      if (!events || !wanted(events)) continue;
      try {
        await phone.walkNear({ x: at[0] + 1, y: at[1] + 1, w: -1, h: -1 });
      } catch {
        continue;
      }
      await phone.act(action);
      return action;
    }
  }
  throw new Error(`No tile near ${px},${py} for ${JSON.stringify(make([px, py])[0])}: ${refused}`);
}

/** Take small game with a thrown stone: the first spot in reach of any tile near by. */
async function takeGame(phone: LocalPhone): Promise<void> {
  const spots = phone.bundle.map.creatures?.spots ?? [];
  await actFrom(
    phone,
    (at) => spots.flatMap((spot, prey) => (spot.kind === 'core/hare' && Math.abs(spot.x - at[0]) + Math.abs(spot.y - at[1]) <= 8 ? [{ t: 'throw' as const, at, aim: [spot.x, spot.y] as Tile, kind: STONE, power: 1000, prey }] : [])),
    (events) => events.some((event) => event.e === 'take_prey'),
  );
}

/** Play the whole script from the start. Three hares are taken: each comes back at a seat a keyed draw picks. */
export async function playTiles(phone: LocalPhone): Promise<void> {
  await phone.act({ t: 'start', race: 'core/human', name: 'Tess', look: 0 }, 0);
  await actFrom(phone, (at) => SIDES.map(([dx, dy]) => ({ t: 'kindle' as const, fire: [at[0] + dx, at[1] + dy] as Tile, at })));
  const snared = await actFrom(phone, (at) => SIDES.map(([dx, dy]) => ({ t: 'set_snare' as const, tile: [at[0] + dx, at[1] + dy] as Tile, at })).filter(({ tile }) => snarePrey(phone.bundle, tile) !== undefined));
  if (snared.t !== 'set_snare') throw new Error('No snare was set.');
  await phone.act({ ...snared, t: 'check_snare' });
  for (let i = 0; i < 3; i++) await takeGame(phone);
  // a stone at open ground, no animal named: it lies where it rests until it goes home
  await actFrom(phone, (at) => SIDES.map(([dx, dy]) => ({ t: 'throw' as const, at, aim: [at[0] + 3 * dx, at[1] + 3 * dy] as Tile, kind: STONE, power: 500 })), (events) => events.some((event) => event.e === 'stone_thrown' && 'at' in event && event.at !== null));
  const herbs = Object.keys(phone.bundle.instances).find((id) => id.startsWith('core/bank-herbs#'))!;
  await phone.gather(herbs);
  const lying = phone.bundle.map.stones?.spots ?? [];
  await actFrom(phone, (at) => lying.filter((spot) => spot.kind === STONE && spot.x === at[0] && spot.y === at[1]).map((spot) => ({ t: 'lift' as const, kind: spot.kind, at })));
  await arrangeOnce(phone);
  // the next day the snare holds what the animals near its tile are
  await phone.walkNear({ x: snared.tile[0], y: snared.tile[1], w: 1, h: 1 });
  const caught = await phone.act({ t: 'check_snare', tile: snared.tile, at: phone.state.player.at }, phone.state.tick + phone.bundle.params.day_length_ms);
  if (!caught.some((event) => event.e === 'take_prey')) throw new Error('The snare caught nothing.');
}

/** Move the bag's first thing to the first cell that takes it. */
async function arrangeOnce(phone: LocalPhone): Promise<void> {
  const from = phone.state.player.layout![0]!.at as Tile;
  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 12; x++) {
      const action: Action = { t: 'arrange', from, to: [x, y] };
      if ((x === from[0] && y === from[1]) || !tried(phone, phone.state.player.at, action)) continue;
      await phone.act(action);
      return;
    }
  }
  throw new Error('The bag takes no other arrangement.');
}

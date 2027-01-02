/**
 * The characters a map moved (map.moved_people): a logged step beside a tile they stood on then plays again, a live one is refused, and the rows change no state.
 * Most rows are made here, eight tiles off; the last test reads the shipped row of Maru, who came inside the town wall (DECISIONS 2027-01-02).
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { hashOf, makeWalkable, near, newState, npcTile, step, widenSeed, type Action, type Bundle, type State } from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';

const SEED = widenSeed(77);
const FAR = { ok: false, error: 'That is too far away.' };
type Tile = [number, number];

/** the same map without the rows, and with them: each person's old tile and Maru's old door, eight tiles off today's */
let bare: Bundle;
let rows: Bundle;
let started: State;
const off = ([x, y]: readonly [number, number]): Tile => [x, y + 8];

beforeAll(() => {
  bare = structuredClone(loadBundle());
  delete bare.map.moved_people;
  rows = structuredClone(bare);
  const was = (npc: string) => { const [x, y] = off(npcTile(bare, npc)!); return { npc, x, y, last_content: '0.0.1' }; };
  rows.map.moved_people = [was('core/trader'), { ...was('core/elder'), door: off(bare.npcs['core/elder']!.home!.door) }];
  const r = step(bare, newState(bare, SEED), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!r.ok) throw new Error(r.error);
  started = r.state;
});

/** The step made by a player who stands at `at` with coins, the key of Maru's house, and the errand done that Maru's first task waits for. */
function from(b: Bundle, at: Tile, action: (at: Tile) => Action, replay: boolean) {
  const s = structuredClone(started);
  s.player.at = at;
  s.player.gold = 100_000;
  s.player.bag = { ...s.player.bag, 'core/maru-house-key': 1 };
  s.player.quests = { ...s.player.quests, 'core/into-town': 'done' };
  return step(b, s, action(at), 1000, { replay });
}

const STEPS: [string, () => Tile, (at: Tile) => Action][] = [
  ['a trade with Pell', () => npcTile(bare, 'core/trader')! as Tile, (at) => ({ t: 'buy', npc: 'core/trader', item: 'core/berry', qty: 1, at })],
  ["a task of Maru's", () => npcTile(bare, 'core/elder')! as Tile, (at) => ({ t: 'accept', quest: 'core/three-fruits', at })],
  ["a search at the door of Maru's house", () => bare.npcs['core/elder']!.home!.door as Tile, (at) => ({ t: 'search', spot: 'core/maru-desk', at })],
];

describe('a step beside a character where they stood before a map moved them', () => {
  test.each(STEPS)('%s: only a replay reads the rows', (_name, today, action) => {
    const old = off(today());
    expect(near(old, { x: today()[0], y: today()[1], w: 1, h: 1 })).toBe(false);
    expect(from(rows, old, action, true).ok).toBe(true);
    expect(from(rows, old, action, false)).toEqual(FAR);
    expect(from(bare, old, action, true)).toEqual(FAR);
  });

  test.each(STEPS)('%s beside today’s tile leaves the same state hash with the rows and without them, live and replayed', (_name, today, action) => {
    const [x, y] = today();
    // below them, or above where that is shut: Maru is spoken to from his doorstep
    const stand = makeWalkable(bare, true);
    const at = ([[x, y + 1], [x, y - 1]] as Tile[]).find(([tx, ty]) => stand(tx, ty, started.player))!;
    const hashes = [bare, rows].flatMap((b) => [false, true].map((replay) => {
      const r = from(b, at, action, replay);
      if (!r.ok) throw new Error(r.error);
      return hashOf(r.state);
    }));
    expect(new Set(hashes).size).toBe(1);
  });

  test('a new state holds nothing of the rows', () => {
    expect(hashOf(newState(rows, SEED))).toBe(hashOf(newState(bare, SEED)));
  });

  test('the shipped map: a task taken from Maru where he stood outside the wall plays again, and is refused live', () => {
    const map = loadBundle();
    expect(map.map.moved_people).toEqual([{ npc: 'core/elder', x: 12, y: 7, last_content: '0.1.23' }]);
    expect(npcTile(map, 'core/elder')).toEqual([13, 8]);
    const take = (at: Tile): Action => ({ t: 'accept', quest: 'core/three-fruits', at });
    for (const at of [[11, 7], [11, 8], [12, 6]] as Tile[]) {
      expect(from(map, at, take, true).ok, `${at} replayed`).toBe(true);
      expect(from(map, at, take, false), `${at} live`).toEqual(FAR);
    }
    // his door's step was beside him and still is: an old log and a new one read the same there
    for (const replay of [true, false]) expect(from(map, [13, 7], take, replay).ok).toBe(true);
    for (const at of [[14, 7], [14, 8]] as Tile[]) expect(from(map, at, take, false).ok, `${at} live`).toBe(true);
  });
});

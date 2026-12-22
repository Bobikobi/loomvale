/**
 * A prop to search and a loose stone the map moved. A log that searched the one or lifted the other on its old tile plays again as it
 * did, through `map.moved_props` and `map.moved_stones`; a live action from there finds nothing. A save keeps what was done to each.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { adaptState, near, newState, serialize, step, walkableFor, widenSeed, type Action, type Bundle, type State } from '@game/kernel';

import { takeOpening } from '../src';
import { loadBundle } from '../../tools/test/helpers/world.js';
import { LocalPhone, STARTS } from './support/phone.js';

const LOG = 'core/hollow-log';
const STONE = 'core/large-stone';
const SEED = widenSeed(77);

let now: Bundle;
/** The world before the moves: the log and the stone on their old tiles, under another tag. */
let old: Bundle;
let logWas: { x: number; y: number };
let stoneWas: { spot: number; x: number; y: number };

beforeAll(() => {
  now = loadBundle();
  logWas = now.map.moved_props!.find((m) => m.id === LOG)!;
  stoneWas = now.map.moved_stones!.find((m) => now.map.stones!.spots[m.spot]!.kind === STONE)!;
  old = structuredClone(now);
  Object.assign(old.map.props.find((p) => p.id === LOG)!, { x: logWas.x, y: logWas.y });
  Object.assign(old.map.stones!.spots[stoneWas.spot]!, { x: stoneWas.x, y: stoneWas.y });
  delete old.map.moved_props;
  delete old.map.moved_stones;
});

function started(world: Bundle, at: readonly [number, number]): State {
  const s = step(world, newState(world, SEED), { t: 'start', race: 'core/human', name: 'Tess', look: 0 }, 0);
  if (!s.ok) throw new Error(s.error);
  return { ...s.state, player: { ...s.state.player, at: [at[0], at[1]] } };
}

test('every row names a thing that is there and a tile it has left', () => {
  for (const m of now.map.moved_props!) {
    const prop = now.map.props.find((p) => p.id === m.id);
    expect(prop, m.id).toBeDefined();
    expect([prop!.x, prop!.y], m.id).not.toEqual([m.x, m.y]);
  }
  for (const m of now.map.moved_stones!) {
    const spot = now.map.stones!.spots[m.spot];
    expect(spot, String(m.spot)).toBeDefined();
    expect([spot!.x, spot!.y], String(m.spot)).not.toEqual([m.x, m.y]);
  }
});

describe('the hollow log', () => {
  test('is searched again in a replay from every tile it could be searched from before, and a live search from out of its reach is refused', () => {
    const is = now.map.props.find((p) => p.id === LOG)!;
    let outOfReach = 0;
    for (let y = logWas.y - 1; y <= logWas.y + 1; y++) {
      for (let x = logWas.x - 1; x <= logWas.x + 1; x++) {
        const state = started(old, [x, y]);
        if (!walkableFor(old, true)(x, y, state.player)) continue;
        // the tile the log lies on now
        if (!walkableFor(now, true)(x, y, state.player)) continue;
        const search: Action = { t: 'search', spot: LOG, at: [x, y] };
        const then = step(old, state, search, 1000);
        if (!then.ok) throw new Error(`${x},${y}: ${then.error}`);
        const again = step(now, state, search, 1000, { replay: true });
        expect(again.ok, `${x},${y}${again.ok ? '' : `: ${again.error}`}`).toBe(true);
        if (again.ok) expect(serialize(again.state)).toBe(serialize(then.state));
        if (!near([x, y], is)) {
          outOfReach++;
          expect(step(now, state, search, 1000)).toEqual({ ok: false, error: 'That is too far away.' });
        }
      }
    }
    expect(outOfReach).toBeGreaterThan(0);
  });

  test('a guest\'s opening that searched it where it lay is kept, and its save still holds the search', async () => {
    const before = { ...old, tag: `${now.tag}+old` };
    const phone = new LocalPhone(before, SEED);
    await phone.act({ t: 'start', starter: STARTS[0].starter, name: 'Tess' }, 0);
    await phone.walkNear({ x: logWas.x, y: logWas.y, w: 1, h: 1 });
    await phone.act({ t: 'search', spot: LOG, at: phone.state.player.at });
    const carried = adaptState(now, phone.state)!;
    expect(phone.state.searched?.[LOG]).toBeDefined();
    expect(carried.searched?.[LOG]).toEqual(phone.state.searched![LOG]);
    const taken = takeOpening(now, { ...phone.upload(), state: serialize(carried) }, SEED, 0);
    expect(taken.kept, taken.kept ? '' : taken.problem).toBe(true);
  });
});

describe('the loose stone', () => {
  const liftAt = ({ x, y }: { x: number; y: number }): Action => ({ t: 'lift', kind: STONE, at: [x, y] });

  test('is lifted again in a replay on its old tile, a live lift there finds nothing, and it is lifted where it lies now', () => {
    const state = started(old, [stoneWas.x, stoneWas.y]);
    const then = step(old, state, liftAt(stoneWas), 1000);
    if (!then.ok) throw new Error(then.error);
    const again = step(now, state, liftAt(stoneWas), 1000, { replay: true });
    expect(again.ok, again.ok ? '' : again.error).toBe(true);
    if (again.ok) {
      expect(serialize(again.state)).toBe(serialize(then.state));
      // lifted once: a second lift on the same tile finds nothing in a replay either
      const free = structuredClone(again.state);
      delete free.player.stones!.carry;
      expect(step(now, free, liftAt(stoneWas), 60_000, { replay: true }).ok).toBe(false);
    }
    expect(step(now, state, liftAt(stoneWas), 1000).ok).toBe(false);
    const is = now.map.stones!.spots[stoneWas.spot]!;
    expect(step(now, started(now, [is.x, is.y]), liftAt(is), 1000).ok).toBe(true);
  });

  test('a save that lifted it keeps it lifted', () => {
    const then = step(old, started(old, [stoneWas.x, stoneWas.y]), liftAt(stoneWas), 1000);
    if (!then.ok) throw new Error(then.error);
    const carried = adaptState({ ...now, tag: `${now.tag}+new` }, then.state)!;
    expect(carried.player.stones?.taken).toEqual({ [String(stoneWas.spot)]: true });
    expect(carried.player.stones?.carry).toBe(STONE);
  });
});

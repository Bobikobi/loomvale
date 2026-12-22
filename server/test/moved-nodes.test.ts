/**
 * A node or a dig spot the map moved (DECISIONS.md, 2026-12-22: nodes under the crowns). A log that worked it on its old tile plays
 * again as it did, through `map.moved_nodes`; a live action from there is refused, and so is a logged one from a tile it never stood by.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { adaptState, newState, near, placedAt, serialize, step, widenSeed, type Bundle, type State } from '@game/kernel';

import { takeOpening } from '../src';
import { loadBundle } from '../../tools/test/helpers/world.js';
import { LocalPhone, STARTS } from './support/phone.js';

const BUSH = 'core/berry-bushes#0';
const SEED = widenSeed(77);

let now: Bundle;
let old: Bundle;

beforeAll(() => {
  now = loadBundle();
  // the world before the move: the bush on its old tile, under another tag
  old = structuredClone(now);
  const was = now.map.moved_nodes!.find((m) => m.id === BUSH)!;
  old.instances[BUSH] = { ...old.instances[BUSH]!, x: was.x, y: was.y };
  delete old.map.moved_nodes;
  old.tag = `${now.tag}+old`;
});

async function pickedTheOldBush(): Promise<LocalPhone> {
  const phone = new LocalPhone(old, SEED);
  await phone.act({ t: 'start', starter: STARTS[0].starter, name: 'Tess' }, 0);
  await phone.gather(BUSH);
  return phone;
}

describe('the list of moved nodes', () => {
  test('names nodes that stand in the world, each on a tile it has left', () => {
    expect(now.map.moved_nodes!.length).toBeGreaterThan(0);
    for (const m of now.map.moved_nodes!) {
      const at = placedAt(now, m.id);
      expect(at, m.id).toBeDefined();
      expect([at!.x, at!.y], m.id).not.toEqual([m.x, m.y]);
    }
  });
});

describe('a gather on the old tile', () => {
  test('a guest\'s opening that picked the bush where it stood is kept', async () => {
    const phone = await pickedTheOldBush();
    // the phone reloaded after the release: it keeps its log and carries its state over to the new world
    const upload = { ...phone.upload(), state: serialize(adaptState(now, phone.state)!) };
    const taken = takeOpening(now, upload, SEED, 0);
    expect(taken.kept, taken.kept ? '' : taken.problem).toBe(true);
    expect(taken.record.state.player.bag).toEqual(phone.state.player.bag);
    // and without the list it is not
    const bare = structuredClone(now);
    delete bare.map.moved_nodes;
    expect(takeOpening(bare, upload, SEED, 0).kept).toBe(false);
  });

  test('is refused live, and replayed only beside a tile the bush stood on', () => {
    const started = step(now, newState(now, SEED), { t: 'start', starter: STARTS[0].starter, name: 'Tess' }, 0);
    if (!started.ok) throw new Error(started.error);
    const was = now.map.moved_nodes!.find((m) => m.id === BUSH)!;
    const is = placedAt(now, BUSH)!;
    const gatherAt = (at: [number, number], replay: boolean) => step(now, started.state as State, { t: 'gather', node: BUSH, at }, 1000, { replay });
    const beside = ([[1, 0], [0, 1], [1, 1], [1, -1]] as const)
      .map(([dx, dy]): [number, number] => [was.x + dx, was.y + dy])
      .find((at) => !near(at, { x: is.x, y: is.y, w: 1, h: 1 }) && gatherAt(at, true).ok)!;
    expect(beside, 'a tile to stand on beside the old place, out of reach of the new one').toBeDefined();
    expect(gatherAt(beside, false)).toEqual({ ok: false, error: 'That is too far away.' });
    expect(gatherAt([now.map.spawn.x, now.map.spawn.y], true)).toEqual({ ok: false, error: 'That is too far away.' });
  });
});

describe('a dig on the old tile', () => {
  const SPOT = 'core/ruins-gate#2';

  test('is refused live, and replayed only beside a tile the spot lay on', () => {
    const started = step(now, newState(now, SEED), { t: 'start', starter: STARTS[0].starter, name: 'Tess' }, 0);
    if (!started.ok) throw new Error(started.error);
    const was = now.map.moved_nodes!.find((m) => m.id === SPOT)!;
    const digAt = (at: [number, number], replay: boolean, b = now) => {
      const s = structuredClone(started.state) as State;
      s.player.at = at;
      s.player.bag = { ...s.player.bag, 'core/trowel': 1 };
      return step(b, s, { t: 'dig', spot: SPOT, at }, 1000, { replay });
    };
    const beside = ([[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]] as const)
      .map(([dx, dy]): [number, number] => [was.x + dx, was.y + dy])
      .find((at) => !near(at, { x: placedAt(now, SPOT)!.x, y: placedAt(now, SPOT)!.y, w: 1, h: 1 }) && digAt(at, true).ok)!;
    expect(beside, 'a tile to stand on beside the old place, out of reach of the new one').toBeDefined();
    expect(digAt(beside, false)).toEqual({ ok: false, error: 'That is too far away.' });
    expect(digAt([now.map.spawn.x, now.map.spawn.y], true)).toEqual({ ok: false, error: 'That is too far away.' });
    // and without the list the logged dig is lost too
    const bare = structuredClone(now);
    delete bare.map.moved_nodes;
    expect(digAt(beside, true, bare)).toEqual({ ok: false, error: 'That is too far away.' });
  });
});

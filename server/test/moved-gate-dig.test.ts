/**
 * The dig spot the map moved from behind the arch's east bowl (map.moved_nodes): a log that dug it on its old tile plays again as it did;
 * a live dig from there is refused, and so is a logged one from a tile it never lay by. The nodes to gather are in moved-nodes.test.ts.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { near, newState, placedAt, step, widenSeed, type Bundle, type State } from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';
import { STARTS } from './support/phone.js';

const SEED = widenSeed(77);

let now: Bundle;

beforeAll(() => {
  now = loadBundle();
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

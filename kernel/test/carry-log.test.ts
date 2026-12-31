/** The log of played steps on a map that moved (`carryLog`), and the draws and grids that count tiles from the ground, not from the map's corner (`gridOrigin`). */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Action, type Bundle, adaptState, anchorsOf, areaKey, carryLog, drawSeat, gridOrigin, hourOf, layoutInstances, looseInArea, newState, publicState, reactionHolds, seatOf, widenSeed, whyNoRoom } from '../src';
import { paintedBundle } from './helpers/painted-frame';
import { shiftedMap } from './helpers/shifted-map';

type Log = { a: Action; tick: number }[];
const log = (...actions: Action[]): Log => actions.map((a, i) => ({ a, tick: i * 1000 }));

let two: Bundle;
let three: Bundle;
let four: Bundle;
beforeAll(() => {
  two = paintedBundle();
  three = shiftedMap(two, { dx: 0, dy: 5 });
  four = shiftedMap(three, { dx: 2, dy: 1 });
});

describe('a log carried over a map that moved', () => {
  test('every tile of a step moves, and what is no tile stays', () => {
    const was = log(
      { t: 'start', race: 'core/human', name: 'Tess', look: 0 },
      { t: 'move', at: [6, 7], gait: 'run' },
      { t: 'gather', node: 'core/berry-bushes#0', at: [7, 7] },
      { t: 'kindle', fire: [8, 7], at: [7, 7] },
      { t: 'lay', item: 'core/log', tile: [8, 7], at: [7, 7] },
      { t: 'light', at: [7, 7] },
      { t: 'feed', fire: 'own#0', item: 'core/log', at: [7, 7] },
      { t: 'set_snare', tile: [6, 8], at: [6, 7] },
      { t: 'check_snare', tile: [6, 8], at: [6, 7] },
      { t: 'push', kind: 'core/boulder', at: [6, 7], target: [5, 7] },
      { t: 'throw', at: [6, 7], aim: [9, 7], kind: 'core/stone', power: 500, prey: 13, stands: [9, 8] },
      { t: 'arrange', from: [0, 1], to: [2, 3] },
      { t: 'sort' },
    );
    const before = structuredClone(was);
    expect(carryLog(three, 2, was)).toEqual(log(
      { t: 'start', race: 'core/human', name: 'Tess', look: 0 },
      { t: 'move', at: [6, 12], gait: 'run' },
      { t: 'gather', node: 'core/berry-bushes#0', at: [7, 12] },
      { t: 'kindle', fire: [8, 12], at: [7, 12] },
      { t: 'lay', item: 'core/log', tile: [8, 12], at: [7, 12] },
      { t: 'light', at: [7, 12] },
      { t: 'feed', fire: 'own#0', item: 'core/log', at: [7, 12] },
      { t: 'set_snare', tile: [6, 13], at: [6, 12] },
      { t: 'check_snare', tile: [6, 13], at: [6, 12] },
      { t: 'push', kind: 'core/boulder', at: [6, 12], target: [5, 12] },
      { t: 'throw', at: [6, 12], aim: [9, 12], kind: 'core/stone', power: 500, prey: 13, stands: [9, 13] },
      { t: 'arrange', from: [0, 1], to: [2, 3] },
      { t: 'sort' },
    ));
    expect(was, 'the log given is not written to').toEqual(before);
  });

  test('two shifts add up, and a log of today is the log itself', () => {
    const was = log({ t: 'move', at: [6, 7] });
    expect(carryLog(four, 2, was)).toEqual(log({ t: 'move', at: [8, 13] }));
    expect(carryLog(four, 2, was)).toEqual(carryLog(four, 3, carryLog(three, 2, was)!));
    expect(carryLog(four, 4, was)).toBe(was);
    expect(carryLog(two, 2, was)).toBe(was);
  });

  test('a redrawn map between: no log', () => {
    const was = log({ t: 'move', at: [6, 7] });
    expect(carryLog(two, undefined, was)).toBeUndefined();
    expect(carryLog(three, undefined, was)).toBeUndefined();
    expect(carryLog(four, 1, was)).toBeUndefined();
  });

  test('a tile the edge would hold back: no log; a throw aimed past it still reads', () => {
    const slid = { ...two, map: { ...two.map, frame: 3, remap: undefined, moved: { dx: 0, dy: -3 }, earlier: three.map.earlier } } as Bundle;
    expect(carryLog(slid, 2, log({ t: 'move', at: [6, 3] }))).toEqual(log({ t: 'move', at: [6, 0] }));
    expect(carryLog(slid, 2, log({ t: 'move', at: [6, 3] }, { t: 'move', at: [6, 2] }))).toBeUndefined();
    expect(carryLog(slid, 2, log({ t: 'throw', at: [6, 4], aim: [6, 1] }))).toEqual(log({ t: 'throw', at: [6, 1], aim: [6, -2] }));
  });

  test('a step that does not read: no log, and no throw', () => {
    for (const broken of [null, 7, {}, { a: null }, { a: { t: 'fly', at: [1, 1] } }, { a: { t: 'toString' } }, { a: { t: 'move', at: 'here' } }, { a: { t: 'move', at: [1, null] } }]) {
      expect(carryLog(three, 2, [broken] as unknown as Log), JSON.stringify(broken)).toBeUndefined();
    }
  });

  test('a save that names a frame that never was is read at once: the steps are looked up, not counted to', () => {
    const was = log({ t: 'move', at: [6, 7] });
    const saved = newState(three, widenSeed(5));
    const started = performance.now();
    expect(carryLog(three, -1e9, was)).toBeUndefined();
    expect(adaptState(three, { ...saved, frame: -1e9 })).toEqual(adaptState(three, { ...saved, frame: 1 }));
    expect(performance.now() - started).toBeLessThan(2000);
    expect(carryLog(three, 1e9, was)).toBe(was);
  }, 180_000);
});

describe('what counts from the ground', () => {
  test('the ground began where the shifts since the last redrawn map put it', () => {
    expect(gridOrigin(two.map)).toEqual([0, 0]);
    expect(gridOrigin(three.map)).toEqual([0, 5]);
    expect(gridOrigin(four.map)).toEqual([2, 6]);
    expect(gridOrigin({ remap: two.map.remap, earlier: [{ frame: 2, width: 9, height: 9, moved: { dx: 3, dy: 3 } }] })).toEqual([0, 0]);
  });

  test('every node and dig spot lies on the ground it lay on, by an odd step too', () => {
    for (const [map, dx, dy] of [[three.map, 0, 5], [four.map, 2, 6]] as const) {
      const was = layoutInstances(two.map, two.resources, two.treasures);
      expect(Object.keys(was).length).toBeGreaterThan(20);
      for (const at of Object.values(was)) {
        at.x += dx;
        at.y += dy;
      }
      expect(layoutInstances(map, two.resources, two.treasures)).toEqual(was);
    }
  });

  test('a map that never moved is laid out as before there were frames', () => {
    const { frame: _frame, remap: _remap, ...plain } = two.map;
    expect(JSON.stringify(layoutInstances(two.map, two.resources, two.treasures))).toBe(JSON.stringify(layoutInstances(plain, two.resources, two.treasures)));
    expect(JSON.stringify(layoutInstances(two.map, two.resources, two.treasures))).toBe(JSON.stringify(two.instances));
  });

  test('a stone set down in the new rows counts in a square of its own', () => {
    const { area_cap } = three.params.stones;
    const old = areaKey(three, 0, 5);
    expect(areaKey(three, 0, 4)).not.toBe(old);
    expect(areaKey(three, 0, 0)).toBe(areaKey(three, 0, 4));
    const state = publicState(newState(three, widenSeed(5)));
    // the first old square is full: a stone more is refused in it, and none of its stones counts in the rows above
    state.player.ground = { '0,5': { 'core/stone': area_cap } };
    expect(whyNoRoom(three, state, [1, 6])).toBeDefined();
    expect(whyNoRoom(three, state, [1, 4])).toBeUndefined();
    state.player.ground = { '0,4': { 'core/stone': 1 } };
    expect(looseInArea(three, state, areaKey(three, 0, 4))).toBe(1);
  });

  test('stones that shared a square of the cap share it after the shift', () => {
    for (let y = 0; y < two.map.height; y++) for (let x = 0; x < two.map.width; x++) {
      expect(areaKey(three, x, y + 5)).toBe(areaKey(two, x, y));
      expect(areaKey(four, x + 2, y + 6)).toBe(areaKey(two, x, y));
    }
  });

  test('an animal taken comes back at the same spot as on the map of before', () => {
    const spots = two.map.creatures!.spots;
    for (let salt = 0; salt < 8; salt++) {
      for (const [i] of spots.entries()) {
        const a = publicState(newState(two, widenSeed(5)));
        const b = publicState(newState(three, widenSeed(5)));
        expect(drawSeat(three, b, widenSeed(9), i, salt)).toBe(drawSeat(two, a, widenSeed(9), i, salt));
        expect(seatOf(three, b, i)!.y).toBe(seatOf(two, a, i)!.y + 5);
      }
    }
  });

  test('a sign on the water shows on the same water on the same day', () => {
    const fish = two.reactions['core/fish-at-dusk']!;
    const was = anchorsOf(two, fish);
    const now = new Map(anchorsOf(three, fish).map((a) => [`${a.x},${a.y}`, a]));
    const [a, b] = [newState(two, widenSeed(5)), newState(three, widenSeed(5))];
    const day = two.params.day_length_ms;
    const dusk = Array.from({ length: 24 }, (_, h) => (h * day) / 24).find((tick) => hourOf(two, tick) === 19)!;
    let shown = 0;
    for (const old of was) {
      const moved = now.get(`${old.x},${old.y + 5}`)!;
      for (let d = 0; d < 4; d++) {
        const holds = reactionHolds(two, a, fish, old, dusk + d * day, [old.x, old.y]);
        if (holds) shown++;
        expect(reactionHolds(three, b, fish, moved, dusk + d * day, [moved.x, moved.y]), `${old.id} on day ${d}`).toBe(holds);
      }
    }
    expect(shown).toBeGreaterThan(0);
  });

  test('the made map moves a predator\'s round with its den', () => {
    const rounds = (b: Bundle) => b.map.props.flatMap((p) => p.hazard?.round ?? []);
    expect(rounds(two).length).toBeGreaterThan(0);
    expect(rounds(three)).toEqual(rounds(two).map(([x, y]) => [x, y! + 5]));
  });
});

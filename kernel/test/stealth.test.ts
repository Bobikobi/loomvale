/** Stealth over hazards (NEXT.md 12a): a deterministic night round, readable eyes, and the ordinary chase on failure. */
import { beforeAll, describe, expect, test } from 'vitest';

import {
  type Action,
  type Bundle,
  type GameEvent,
  type State,
  type Tile,
  hazardsOf,
  lastDusk,
  newState,
  predatorAt,
  replay,
  hpCap,
  sees,
  serialize,
  step,
} from '@game/kernel';
import { loadPixelBundle } from '../../tools/test/helpers/world.js';

type Prop = Bundle['map']['props'][number];

const DUSK = 400_000;
const NOON = 100_000;
const ROUND: Tile[] = [
  [8, 22],
  [9, 22],
  [9, 23],
  [8, 23],
];

let base: Bundle;

beforeAll(() => {
  base = loadPixelBundle();
});

function wolf(round = true): Prop {
  return {
    id: 'test/wolf',
    sprite: 'core/base-kit:props/standing_stone',
    x: 8,
    y: 22,
    w: 1,
    h: 1,
    solid: false,
    hazard: {
      kind: 'predator',
      window: ['night'],
      reach: 3,
      ...(round ? { round: ROUND, pace_ms: 600, eyes: 5 } : {}),
    },
  };
}

function cover(x: number, y: number): Prop {
  return { sprite: 'core/base-kit:props/standing_stone', x, y, w: 1, h: 1, solid: false, cover: true };
}

function world(props: Prop[]): Bundle {
  const b = structuredClone(base);
  b.map.props = [...b.map.props.filter((p) => !p.hazard && p.cover !== true), ...props];
  return b;
}

function begin(b: Bundle): State {
  const r = step(b, newState(b, 7), { t: 'start', starter: 'core/forager', name: 'Tester' }, 0);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

function place(s: State, at: Tile, tick: number): State {
  const out = structuredClone(s);
  out.player.at = [...at];
  out.player.movedAt = tick;
  out.player.busyUntil = Math.min(out.player.busyUntil, tick);
  out.tick = tick;
  return out;
}

function move(b: Bundle, s: State, at: Tile, tick: number): { state: State; events: GameEvent[] } {
  const r = step(b, s, { t: 'move', at }, tick);
  if (!r.ok) throw new Error(r.error);
  return r;
}

describe('a predator round', () => {
  test('stays on its den by day, walks one tile each pace after dusk, and replays to the same tile', () => {
    const b = world([wolf()]);
    const hazard = hazardsOf(b)[0]!;
    expect(lastDusk(b, DUSK)).toBe(DUSK);
    expect(lastDusk(b, NOON)).toBe(DUSK - b.params.day_length_ms);
    expect(predatorAt(b, hazard, NOON)).toEqual([8, 22]);
    const wide = world([{ ...wolf(), x: 7, w: 2, hazard: { ...wolf().hazard!, round: [[8, 22], [9, 22], [9, 23], [8, 23]] } }]);
    expect(predatorAt(wide, hazardsOf(wide)[0]!, NOON)).toEqual([8, 22]);
    expect(predatorAt(b, hazard, DUSK)).toEqual(ROUND[0]);
    expect(predatorAt(b, hazard, DUSK + 599)).toEqual(ROUND[0]);
    expect(predatorAt(b, hazard, DUSK + 600)).toEqual(ROUND[1]);
    expect(predatorAt(b, hazard, DUSK + 1200)).toEqual(ROUND[2]);

    const log: readonly { a: Action; tick: number }[] = [
      { a: { t: 'start', starter: 'core/forager', name: 'Tester' }, tick: 0 },
      { a: { t: 'move', at: [12, 22] }, tick: DUSK + 1200 },
    ];
    const one = replay(b, newState(b, 7), log);
    const two = replay(b, newState(b, 7), log);
    expect(one.error).toBeUndefined();
    expect(serialize(one.state)).toBe(serialize(two.state));
    expect(predatorAt(b, hazard, one.state.tick)).toEqual(predatorAt(b, hazard, two.state.tick));
  });

  test('sees inside its cone, cover hides farther away, and adjacency is seen even on cover', () => {
    const open = world([wolf()]);
    expect(sees(open, hazardsOf(open)[0]!, DUSK, [11, 22])).toBe(true);

    const hidden = world([wolf(), cover(11, 22), cover(9, 22)]);
    const hazard = hazardsOf(hidden)[0]!;
    expect(sees(hidden, hazard, DUSK, [11, 22])).toBe(false);
    expect(sees(hidden, hazard, DUSK, [9, 22])).toBe(true);
  });

  test('the wolf hears the gait at 8, 5, 4 or 3 tiles in the same cone', () => {
    const b = world([wolf()]);
    const hazard = hazardsOf(b)[0]!;
    // at DUSK the wolf stands on [8, 22] and looks east
    expect(sees(b, hazard, DUSK, [16, 22], 'run')).toBe(true);
    expect(sees(b, hazard, DUSK, [17, 22], 'run')).toBe(false);
    expect(sees(b, hazard, DUSK, [16, 22], 'walk')).toBe(false);
    expect(sees(b, hazard, DUSK, [13, 22])).toBe(true);
    expect(sees(b, hazard, DUSK, [14, 22])).toBe(false);
    expect(sees(b, hazard, DUSK, [13, 22], 'slow_walk')).toBe(false);
    expect(sees(b, hazard, DUSK, [12, 22], 'slow_walk')).toBe(true);
    expect(sees(b, hazard, DUSK, [12, 22], 'sneak')).toBe(false);
    expect(sees(b, hazard, DUSK, [11, 22], 'sneak')).toBe(true);
    expect(sees(b, hazard, DUSK, [13, 24], 'run')).toBe(true);
  });

  test('a jump that keeps her run is heard as a run where it lands, a hop of one tile as a walk', () => {
    const b = world([wolf()]);
    // open ground along the wolf's row, over the stream there
    b.map.ground[22] = b.map.ground[22]!.slice(0, 6) + '.'.repeat(13) + b.map.ground[22]!.slice(19);
    const lands = (from: Tile) => {
      const r = step(b, place(begin(b), from, DUSK), { t: 'jump', at: [14, 22] }, DUSK);
      if (!r.ok) throw new Error(r.error);
      return r.events.some((e) => e.e === 'seen');
    };
    expect(lands([16, 22])).toBe(true);
    expect(lands([15, 22])).toBe(false);
  });

  test('a sneaking step 4 tiles off is not seen, the same step walked is', () => {
    const b = world([wolf()]);
    const at = place(begin(b), [12, 22], DUSK);
    const step4 = (gait: 'walk' | 'sneak') => {
      const r = step(b, at, { t: 'move', at: [12, 23], gait }, DUSK);
      if (!r.ok) throw new Error(r.error);
      return r.events.some((e) => e.e === 'seen');
    };
    expect(step4('walk')).toBe(true);
    expect(step4('sneak')).toBe(false);
  });

  test('being seen starts the ordinary chase with its ordinary bites', () => {
    const b = world([wolf()]);
    const start = move(b, place(begin(b), [11, 22], DUSK), [11, 22], DUSK);
    expect(start.state.player.chase).toEqual({ hazard: 'test/wolf', since: DUSK, bites: 0 });
    // a round predator's eyes tell the hunt begun like any other
    expect(start.events).toContainEqual({ e: 'seen', id: 'test/wolf' });
    const bitten = move(b, start.state, [11, 22], DUSK + b.params.hazard.predator.catch_ms);
    expect(bitten.state.player.chase).toEqual({ hazard: 'test/wolf', since: DUSK, bites: 1 });
    const cap = hpCap(b, start.state);
    expect(bitten.events).toEqual([{ e: 'hurt', by: 'predator', id: 'test/wolf', hp: cap - (cap * b.params.hazard.predator.bite_pct) / 100 }]);
  });

  test('a predator without a round still notices by reach', () => {
    const b = world([wolf(false)]);
    const inside = move(b, place(begin(b), [5, 22], DUSK), [5, 22], DUSK).state;
    expect(inside.player.chase).toEqual({ hazard: 'test/wolf', since: DUSK, bites: 0 });
    const outside = move(b, place(begin(b), [4, 22], DUSK), [4, 22], DUSK).state;
    expect(outside.player.chase).toBeNull();
  });
});

import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';

import valley from '../../content/core/map.json';
import * as wild from '../src/wild/valley';
import { type Bundle, type Creature, type WildSense, THINK_MS, newState, wildHeadDown, wildShown } from '../src';

// Look up the new entry point at run time so the tests also load on the tests-only commit.
const thunder = (world: wild.WildWorld, near: boolean): void => {
  const hear = Reflect.get(wild, 'wildThunder') as ((w: wild.WildWorld, n: boolean, now: number) => void) | undefined;
  expect(hear, 'wildThunder').toBeTypeOf('function');
  hear?.(world, near, world.pulse * 100);
};

const kinds = valley.map.creatures.kinds;
const still: WildSense = { face: [0, 1], gait: 'still', asleep: true };
const night = 500_000;

function setup(ids: (keyof typeof kinds)[], start = THINK_MS, sense = still) {
  const spots = ids.map((kind, i) => ({ kind, x: 12 + i * 4, y: kind === 'core/trout' ? 25 : 15 }));
  const bundle = {
    tag: 'thunder-field',
    map: {
      width: 52, height: 38, spawn: { x: 26, y: 20 }, slots: [], props: [],
      ground: Array.from({ length: 38 }, (_, y) => (y === 25 ? '~' : '.').repeat(52)),
      legend: { '.': { tag: 'meadow', solid: false }, '~': { tag: 'water', solid: true } },
      creatures: { kinds, spots },
    },
    params: {
      day_length_ms: 1_200_000, walk_step_ms: 406,
      gait: { noise_still: 2, run_div: 2, sneak_mul: 2 },
      wild: { tick_ms: 100, think_ms: THINK_MS, wake_tiles: 40, awake_max: 44, catchup_max_steps: 64 },
    },
    restores: {}, instances: {}, npcs: {},
  } as unknown as Bundle;
  const state = newState(bundle, 916);
  const world = wild.wildWorld(bundle);
  const step = (ms: number, senses = sense) => wild.wildStep(bundle, world, state, senses, start + ms);
  step(0);
  return { world, animals: world.animals, state, step };
}

function put(c: Creature, over: Partial<Creature> = {}): void {
  Object.assign(c, { state: 'IDLE', face: [1, 0], count: 0, left: 50, ...over });
}

test.each(Object.keys(kinds) as (keyof typeof kinds)[])('a far roll lifts the head of %s and leaves its meal and tile', (kind) => {
  const { world, animals: [animal], step } = setup([kind], kind === 'core/wolf' ? night : THINK_MS);
  const c = animal!.c;
  put(c, { state: 'GRAZE', up: 0, beats: 2 });
  const at = c.at;
  expect(wildHeadDown(c)).toBe(true);
  thunder(world, false);
  expect(step(THINK_MS)).toEqual([{ e: 'alert', id: c.id }]);
  expect(c).toMatchObject({ at, state: 'GRAZE', up: 0, beats: 2, left: 50, count: 0 });
  expect(c.src).toBeUndefined();
  expect(world.noises).toEqual([]);
  expect(wildHeadDown(c)).toBe(false);
  for (let i = 2; i <= 6; i++) expect(step(i * THINK_MS)).toEqual([]);
  expect(c).toMatchObject({ at, state: 'GRAZE', beats: 2 });
  expect(wildHeadDown(c)).toBe(true);
});

test('one nearest strike reaches every stagger and uses each kind’s existing flight', () => {
  const { world, animals, step } = setup(['core/sparrow', 'core/crow', 'core/hare', 'core/roe', 'core/trout']);
  for (const { c } of animals) put(c);
  const origins = animals.map(({ c }) => c.at);
  thunder(world, true);
  expect(step(THINK_MS)).toEqual(animals.map(({ c }) => ({ e: 'flee', id: c.id })));
  for (const [i, animal] of animals.entries()) {
    expect(animal.c.state).toBe('FLEE');
    expect(animal.c.at).not.toEqual(origins[i]);
    expect(animal.path.length).toBeGreaterThan(0);
  }
});

test.each([false, true])('a deer beyond the wake radius hears the roll without being shown (nearest %s)', (near) => {
  const { world, animals: [deer], step, state } = setup(['core/roe']);
  state.player.at = [51, 37];
  step(THINK_MS);
  put(deer!.c, { at: [12, 15], state: 'GRAZE', up: 0 });
  const restingAt = deer!.c.at;
  expect(deer!.stepped).toBe(false);
  thunder(world, near);
  expect(step(2 * THINK_MS)).toEqual([]);
  expect(wildShown(deer!)).toBe(false);
  if (near) {
    expect(deer!.c).toMatchObject({ state: 'FLEE', at: [12, 12], src: [11, 15], credit: 191 });
  } else {
    expect(wildHeadDown(deer!.c)).toBe(false);
    expect(deer!.c).toMatchObject({ state: 'GRAZE', at: restingAt });
  }
});

test.each([false, true])('a wolf listens at rest or walking and keeps any player it has noticed (nearest %s)', (near) => {
  const { world, animals, step, state } = setup(['core/wolf', 'core/wolf', 'core/wolf', 'core/wolf', 'core/wolf'], night);
  const [rest, walk, alert, stalk, chase] = animals.map(a => a.c) as [Creature, Creature, Creature, Creature, Creature];
  state.player.at = [26, 15];
  for (const c of [rest, walk, alert, stalk, chase]) put(c);
  put(walk, { state: 'WANDER', target: [20, 15] });
  put(alert, { state: 'ALERT', src: [26, 15], count: 2 });
  put(stalk, { state: 'STALK', src: [26, 15] });
  put(chase, { state: 'CHASE', src: [26, 15] });
  const chaseAt = chase.at;
  thunder(world, near);
  const senses: WildSense = { ...still, asleep: false };
  const at = [rest.at, walk.at];
  expect(step(THINK_MS, senses)).toEqual([{ e: 'alert', id: rest.id }, { e: 'alert', id: walk.id }]);
  expect(rest).toMatchObject({ state: 'IDLE', at: at[0] });
  expect(walk).toMatchObject({ state: 'WANDER', at: at[1], target: [20, 15] });
  expect(alert).toMatchObject({ state: 'ALERT', src: state.player.at, count: 3 });
  expect(stalk.state).toBe('CHASE');
  expect(chase).toMatchObject({ state: 'CHASE', src: state.player.at });
  expect(chase.at).not.toEqual(chaseAt);
});

test('the nearest strike leaves a deer under cover and a crow in its rain roost', () => {
  const { world, animals: [deer, crow], step } = setup(['core/roe', 'core/crow'], THINK_MS, { ...still, rain: 900 });
  put(deer!.c, { state: 'GRAZE', cover: deer!.c.at, up: 0 });
  put(crow!.c, { state: 'ROOST', cover: crow!.c.at, under: true });
  const [cover, crown] = [deer!.c.at, crow!.c.at];
  thunder(world, true);
  expect(step(THINK_MS)).toEqual([{ e: 'alert', id: deer!.c.id }, { e: 'alert', id: crow!.c.id }]);
  expect(deer!.c).toMatchObject({ state: 'GRAZE', at: cover, cover });
  expect(crow!.c).toMatchObject({ state: 'ROOST', at: crown, cover: crown, under: true });
});

test('two strikes 20 seconds apart make two deterministic flights and the flock settles after each', () => {
  function run() {
    const { world, animals, step } = setup(['core/sparrow', 'core/sparrow', 'core/sparrow', 'core/roe']);
    for (const a of animals) put(a.c);
    const states: string[] = [];
    const flights: number[] = [];
    for (let ms = 0; ms < 40_000; ms += THINK_MS) {
      if (ms === 0 || ms === 20_000) thunder(world, true);
      flights.push(step(ms + THINK_MS).filter(e => e.e === 'flee').length);
      states.push(JSON.stringify(world));
    }
    return { states, flights };
  }
  const first = run();
  expect(run()).toEqual(first);
  expect(first.flights.map((n, i) => n ? i : -1).filter(i => i >= 0)).toEqual([0, 25]);
  expect(first.flights[0]).toBeGreaterThan(0);
  expect(first.flights[25]).toBeGreaterThan(0);
});

test('2,000 think rounds without a strike match every pre-thunder world state and event', () => {
  const { world, step } = setup(['core/sparrow', 'core/crow', 'core/hare', 'core/roe', 'core/trout', 'core/wolf'], 0);
  const trace = createHash('sha256');
  for (let i = 1; i <= 2_000; i++) trace.update(JSON.stringify([step(i * THINK_MS), world]));
  expect(trace.digest('hex')).toBe('8244c81c4da7ad7c3a7981e9995a2ccf94ea196f7774f43c21098bebaeec7de7');
});

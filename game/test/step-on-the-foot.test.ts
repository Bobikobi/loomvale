/** A footstep is heard when the drawn walk sets a foot down: twice in one round of the sheet on screen, in every race, gait and view (WorldScene `walkFrame`, `hearSteps`). */
import { afterEach, describe, expect, test, vi } from 'vitest';

import type { Gait } from '@game/kernel';

import { sound } from '../src/audio';
import { footfallsBetween } from '../src/audio/steps';
import type { Dir } from '../src/input';
import { WorldScene } from '../src/scenes/world';
import { ART_PX } from '../src/walking';
import { loadBundle } from '../../tools/test/helpers/world';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, { get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub, apply: () => stub });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, { get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub), has: () => true });
});
vi.mock('../src/painted-scale', () => ({ groundFit: () => 1, castFactor: new Map() }));

const b = loadBundle();
const RACES = Object.keys(b.races);
const GAITS = ['walk', 'slow_walk', 'run', 'sneak'] as const satisfies readonly Gait[];
afterEach(() => { vi.restoreAllMocks(); });

interface Stepping {
  gaitNow: string;
  poseShift: number;
  walkFrame(): void;
  hearSteps(s: unknown, from: { x: number; y: number; walked: number }, before: unknown, running: boolean, gait: Gait): void;
  strideNow?: { cycle: number; ahead: number };
}

/** She walks `rounds` rounds of the sheet she is drawn by, an art pixel a frame: the frame shown at every step heard, and how often the sheet came round. */
function walk(race: string, gait: Gait, facing: Dir, rounds = 6) {
  const steps = vi.spyOn(sound, 'footsteps').mockImplementation(() => undefined);
  const body = { x: 0, y: 0, walked: 0, moving: true };
  let shown = { key: '', frame: 0 };
  const world = Object.assign(Object.create(WorldScene.prototype) as Stepping, {
    b, session: { facing, state: { player: { race, restored: [], look: 0, worn: {} } } }, body, look: facing, gaitNow: gait, poseShift: 0, stopV0: 0, time: { now: 0 }, paceMs: 364,
    textures: { exists: () => true }, carryFigure: () => false, walkOld: () => false, figureIsClipFigure: () => true, playerFrame: () => ({ key: `core/base-kit:chars/${race.slice(5)}_walk_side`, flip: false }),
    showPlayer: (key: string, frame: number) => { shown = { key, frame }; },
  });
  world.walkFrame();
  const { cycle } = world.strideNow!;
  const heard: number[] = [];
  let ground = 0;
  let round = 0;
  while (body.walked < rounds * cycle - 1) {
    const from = { ...body };
    const was = { ...shown };
    const before = world.strideNow;
    body.x = body.walked += 1;
    (world as unknown as { time: { now: number } }).time.now += 50;
    world.walkFrame();
    world.hearSteps((world as unknown as { session: unknown }).session, from, before, false, gait);
    const [, , a, z, tile, , , laid] = steps.mock.lastCall!;
    if (shown.key === was.key && shown.frame < was.frame) round += 1;
    heard.push(...footfallsBetween(a.walked, z.walked, laid!).map(() => shown.frame));
    ground += footfallsBetween(a.walked, z.walked, tile).length;
  }
  return { heard, ground, round, frames: b.sprites[shown.key]!.frames, cycle };
}

describe.each(RACES)('%s', (race) => {
  test.each(GAITS.flatMap((gait) => (['left', 'right', 'up', 'down'] as const).map((dir) => [gait, dir] as const)))('%s %s: two steps a round, on the poses that set a foot down', (gait, dir) => {
    const { heard, round, frames } = walk(race, gait, dir);
    expect(round).toBe(5);
    expect(heard).toHaveLength(11);
    // the sheets begin with a foot coming down, and the other comes down halfway
    expect(heard).toEqual(heard.map((_, i) => (i % 2 === 0 ? Math.floor(frames / 2) : 0)));
  });
});

test('by the ground alone, a step every half tile, what is heard and what is drawn part', () => {
  const { heard, ground } = walk('core/human', 'walk', 'left');
  expect(ground).toBeGreaterThan(heard.length);
});

test('a stop that runs the pose ahead is heard once where it lands, and a turn to another sheet is no step of its own', () => {
  const steps = vi.spyOn(sound, 'footsteps').mockImplementation(() => undefined);
  const at = (walked: number) => ({ x: 0, y: 0, walked });
  const world = Object.assign(Object.create(WorldScene.prototype) as Stepping, { b, body: at(41) });
  const s = { state: { player: { race: 'core/human', restored: [] } } };
  const heard = (now: Stepping['strideNow'], before: Stepping['strideNow']) => {
    world.strideNow = now;
    world.hearSteps(s, at(40), before, false, 'walk');
    const [, , a, z, tile, , , laid] = steps.mock.lastCall!;
    expect(tile).toBe(ART_PX);
    return footfallsBetween(a.walked, z.walked, laid!).length;
  };
  expect(heard({ cycle: 100, ahead: 0 }, { cycle: 100, ahead: 0 })).toBe(0);
  expect(heard({ cycle: 100, ahead: 10 }, { cycle: 100, ahead: 0 })).toBe(1);
  expect(heard({ cycle: 100, ahead: 10 }, { cycle: 100, ahead: 10 })).toBe(0);
  expect(heard({ cycle: 70, ahead: 0 }, { cycle: 100, ahead: 10 })).toBe(0);
  // an older sheet moves a leg a tile
  expect(heard(undefined, undefined)).toBe(0);
  expect(steps.mock.lastCall![7]).toBe(2 * ART_PX);
});

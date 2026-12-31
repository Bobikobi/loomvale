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
  walkFrame(): void;
  hearSteps(s: unknown, x: number, y: number, walked: number, running: boolean, gait: Gait): void;
  strideCycle: number;
  strideAhead: number;
  time: { now: number };
  body: { x: number; y: number; walked: number };
}

function scene(race: string, own: object): { world: Stepping; session: unknown; heard: () => { feet: number; ground: number; cycle: number } } {
  const steps = vi.spyOn(sound, 'footsteps').mockImplementation(() => undefined);
  const session = { facing: 'left', state: { player: { race, restored: [], look: 0, worn: {} } } };
  const world = Object.assign(Object.create(WorldScene.prototype) as Stepping, {
    b, session, poseShift: 0, stopV0: 0, time: { now: 0 }, paceMs: 364, textures: { exists: () => true }, strideCycle: 2 * ART_PX, strideAhead: 0,
    carryFigure: () => false, walkOld: () => false, figureIsClipFigure: () => true, playerFrame: () => ({ key: 'none', flip: false }),
  }, own);
  return { world, session, heard: () => {
    const [, , a, z, tile, , , cycle] = steps.mock.lastCall!;
    return { feet: footfallsBetween(a.walked, z.walked, cycle!).length, ground: footfallsBetween(a.walked, z.walked, tile).length, cycle: cycle! };
  } };
}

/** She walks six rounds of the sheet she is drawn by, an art pixel a frame: the frame shown at every step heard, and how often the sheet came round. */
function walk(race: string, gait: Gait, facing: Dir, own: object = {}) {
  let shown = { key: '', frame: 0 };
  const { world, session, heard: last } = scene(race, { body: { x: 0, y: 0, walked: 0 }, look: facing, gaitNow: gait, showPlayer: (key: string, frame: number) => { shown = { key, frame }; }, ...own });
  (session as { facing: Dir }).facing = facing;
  world.walkFrame();
  const cycle = world.strideCycle;
  const heard: number[] = [];
  let ground = 0;
  let round = 0;
  const { body } = world;
  while (body.walked < 6 * cycle - 1) {
    const { x, y, walked } = body;
    const was = shown;
    const ahead = world.strideAhead;
    body.x = body.walked += 1;
    world.time.now += 50;
    world.walkFrame();
    world.hearSteps(session, x, y, walked + ahead, false, gait);
    if (shown.key === was.key && shown.frame < was.frame) round += 1;
    const now = last();
    for (let i = 0; i < now.feet; i += 1) heard.push(shown.frame);
    ground += now.ground;
  }
  return { heard, ground, round, frames: b.sprites[shown.key]!.frames };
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

// a full set of clothes, a second look and a large stone overhead are drawn by sheets that show the pose nearest to the distance, the standing one last
const SHEETS = Object.entries(b.sprites).filter(([, info]) => info.stride).map(([key]) => key);
const DIRS = ['left', 'up', 'down'] as const;
const onTheFoot = (own: object, race: string, dir: Dir) => {
  const { heard, frames } = walk(race, 'walk', dir, own);
  expect(heard.length).toBeGreaterThan(10);
  expect(heard).toEqual(heard.map((_, i) => (i % 2 === 0 ? Math.floor((frames - 1) / 2) : 0)));
};
test.each(SHEETS)('%s: the step is heard as the pose with the foot down comes on', (key) => {
  onTheFoot({ figureIsClipFigure: () => false, playerFrame: () => ({ key, flip: false }) }, 'core/human', 'left');
});
test.each(RACES.flatMap((race) => DIRS.map((dir) => [race, dir] as const)))('%s %s with a large stone overhead: the same', (race, dir) => {
  const key = SHEETS.find((k) => k.endsWith(`chars/${race.split('/')[1]}_${dir}`))!;
  const { carryFigure } = WorldScene.prototype as unknown as { carryFigure: unknown };
  onTheFoot({ carryFigure, holdsLarge: () => true, playerFrame: () => ({ key, flip: false }), lookOf: () => dir }, race, dir);
});

test('by the ground alone, a step every half tile, what is heard and what is drawn part', () => {
  const { heard, ground } = walk('core/human', 'walk', 'left');
  expect(ground).toBeGreaterThan(heard.length);
});

test('a turn to another sheet is no step of its own, and a stop that runs the pose ahead is heard once, where the foot comes down', () => {
  const sheet = { cycle: 100, ahead: 0 };
  const { world, session, heard } = scene('core/human', { body: { x: 41, y: 0, walked: 41 } });
  // as the walk does: the poses stood at `from` before this frame
  const step = (from: number, now: typeof sheet) => {
    Object.assign(world, { strideCycle: now.cycle, strideAhead: now.ahead });
    world.hearSteps(session, 40, 0, from, false, 'walk');
    return heard().feet;
  };
  expect(step(40, sheet)).toBe(0);
  expect(step(40, { cycle: 100, ahead: 10 })).toBe(1);
  expect(step(50, { cycle: 100, ahead: 10 })).toBe(0);
  expect(step(40, { cycle: 70, ahead: 0 })).toBe(0);
});

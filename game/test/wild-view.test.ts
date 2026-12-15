import { describe, expect, test } from 'vitest';
import { THINK_MS, type Creature } from '@game/kernel';
import { creatureFrame, type CreatureSprites } from '../src/clips';
import { wildDrawnAt, wildFlightAt, wildFlightLift, wildFlightPlacement, wildIdleElapsed, wildIdleTime, wildPose, wildRuns, wildSheet, wildVerb } from '../src/wild-view';
import { footRows } from '../src/cast';
import params from '../../content/core/params.json';

type Sample = Parameters<typeof wildDrawnAt>[0];
function animal({ c, ...over }: Partial<Omit<Sample, 'c'>> & { c?: Partial<Creature> } = {}): Sample & { kind: string } {
  return {
    from: [5, 5], path: [], last: 1000, kind: 'core/roe', ...over,
    c: { id: 16, anchor: 'core/roe@5,5', at: [5, 5], face: [0, 1], state: 'IDLE', since: 1000, count: 0, left: 4, credit: 0, grade: 1, draws: 0, ...c },
  };
}

describe('the drawn place of a stepped animal', () => {
  test('stands on its tile facing its way when it did not move', () => {
    expect(wildDrawnAt(animal({}), 1400)).toEqual({ at: [5, 5], heading: [0, 1], tiles: 0 });
  });

  test('walks the tiles it entered, in order, over one think step, and never off them', () => {
    // an L round a corner: east two, then north one; a straight line from 5,5 to 7,4 would cut the corner
    const a = animal({ path: [[6, 5], [7, 5], [7, 4]], c: { at: [7, 4], face: [0, -1] } });
    expect(wildDrawnAt(a, 1000).at).toEqual([5, 5]);
    const third = wildDrawnAt(a, 1000 + THINK_MS / 3);
    expect(third.at[0]).toBeCloseTo(6);
    expect(third.at[1]).toBeCloseTo(5);
    expect(wildDrawnAt(a, 1000 + (THINK_MS * 5) / 6)).toMatchObject({ heading: [0, -1] });
    expect(wildDrawnAt(a, 1000 + (THINK_MS * 5) / 6).at[0]).toBeCloseTo(7);
    expect(wildDrawnAt(a, 1000 + THINK_MS * 2)).toEqual({ at: [7, 4], heading: [0, -1], tiles: 3 });
    for (let ms = 1000; ms <= 1000 + THINK_MS; ms += 20) {
      const { at } = wildDrawnAt(a, ms);
      // on a segment: one coordinate is whole
      expect(Math.abs(at[0] - Math.round(at[0])) < 1e-9 || Math.abs(at[1] - Math.round(at[1])) < 1e-9).toBe(true);
    }
  });

  test('two roe have different idle phases and rates on the same loop', () => {
    const a = animal();
    const b = animal({ c: { id: 17 } });
    expect(a.kind).toBe(b.kind);
    const loop = 1_000;
    const time = (sample: Sample, ms: number) => wildIdleTime(sample.c.id, ms, loop);
    expect(time(a, 0)).not.toBe(time(b, 0));
    const advanced = (sample: Sample) => (time(sample, 100) - time(sample, 0) + loop) % loop;
    expect(advanced(a)).not.toBeCloseTo(advanced(b));
    expect(time(a, 100)).toBe(time(animal(), 100));
  });

  test('an idle turn holds and shuffles the sprite within its tile without changing the animal', () => {
    const a = animal();
    const before = structuredClone(a);
    Object.freeze(a.c.at);
    Object.freeze(a.c.face);
    Object.freeze(a.c);
    const at = (tick: number) => wildPose(a, wildDrawnAt(a, tick), tick);
    const poses = Array.from({ length: 300 }, (_, i) => at(1_000 + 10 * i));
    const turn = poses.findIndex((p) => p.heading[0] !== 0);
    const shuffle = poses.findIndex((p) => p.pose === 'walk');
    expect(turn).toBeGreaterThan(0);
    expect(shuffle).toBeGreaterThan(turn);
    const drawn = poses[shuffle]!;
    expect(drawn.at).not.toEqual([5, 5]);
    expect(drawn.at.map(Math.round)).toEqual([5, 5]);
    expect(poses.at(-1)?.at).toEqual([5, 5]);
    expect(wildDrawnAt(a, 1_000 + 10 * shuffle).at).toEqual([5, 5]);
    expect(a).toEqual(before);
  });

  test('ALERT holds the kernel facing and the drinking pose waits for the walk to finish', () => {
    const alert = animal({ c: { state: 'ALERT', face: [-1, 0], src: [4, 5] } });
    expect(wildPose(alert, wildDrawnAt(alert, 3_000), 3_000)).toMatchObject({ at: [5, 5], heading: [-1, 0], pose: 'alert' });
    const drink = animal({ path: [[6, 5]], c: { state: 'DRINK', at: [6, 5], face: [0, -1], drink: { path: [], water: [6, 4] } } });
    const arrival = drink.last + THINK_MS;
    expect(wildPose(drink, wildDrawnAt(drink, arrival - 1), arrival - 1).pose).toBe('walk');
    expect(wildPose(drink, wildDrawnAt(drink, arrival), arrival)).toMatchObject({ at: [6, 5], heading: [0, -1], pose: 'lowered' });
    const graze = animal({ c: { state: 'GRAZE', up: 2 } });
    expect(wildPose(graze, wildDrawnAt(graze, arrival), arrival).pose).toBe('idle');
  });
});

/** A kit of one animal: every sheet of `verbs` in every view. */
function sheets(...verbs: string[]): CreatureSprites {
  const out: Record<string, unknown> = {};
  for (const verb of verbs) {
    for (const view of ['left', 'front', 'back']) out[`${verb}_${view}`] = { url: '', w: 128, h: 128, frames: 8, density: 4, creature_clip: { creature: 'core/roe', view, verb, frame_ms: 150, anchor: [64, 104] } };
  }
  return out as unknown as CreatureSprites;
}

describe('the sheet a posed animal shows', () => {
  const all = sheets('walk', 'idle', 'graze', 'drink', 'alert', 'run');
  const cases = [
    { pose: 'walk', state: 'GRAZE', verb: 'walk' },
    { pose: 'idle', state: 'IDLE', verb: 'idle' },
    { pose: 'alert', state: 'ALERT', verb: 'alert' },
    { pose: 'lowered', state: 'GRAZE', verb: 'graze' },
    { pose: 'lowered', state: 'DRINK', verb: 'drink' },
    { pose: 'walk', state: 'FLEE', verb: 'run' },
  ] as const;

  test.each(cases)('$pose in $state plays $verb, with no code dip', ({ pose, state, verb }) => {
    expect(wildVerb(pose, state)).toBe(verb);
    expect(wildSheet(all, 'core/roe', pose, state, 'left')).toMatchObject({ verb, dip: false, found: { key: `${verb}_left` } });
  });

  test('a head that should be down with no sheet for it shows the idle sheet and keeps the code dip', () => {
    const noDrinkBack = { ...all };
    delete (noDrinkBack as Record<string, unknown>).drink_back;
    expect(wildSheet(noDrinkBack, 'core/roe', 'lowered', 'DRINK', 'up')).toMatchObject({ verb: 'idle', dip: true, found: { key: 'idle_back' } });
    expect(wildSheet(noDrinkBack, 'core/roe', 'lowered', 'DRINK', 'down')).toMatchObject({ verb: 'drink', dip: false });
    expect(wildSheet(sheets('walk', 'idle'), 'core/hare', 'lowered', 'GRAZE', 'left')).toMatchObject({ verb: 'idle', dip: true, found: undefined });
    expect(wildSheet(sheets('walk', 'idle'), 'core/roe', 'lowered', 'GRAZE', 'left')).toMatchObject({ verb: 'idle', dip: true });
  });

  test('an animal that covers more tiles in a think than a walk does runs, whatever its state has become', () => {
    expect(wildVerb('walk', 'ALERT', true)).toBe('run');
    expect(wildVerb('walk', 'RETURN', false)).toBe('walk');
    expect(wildSheet(all, 'core/roe', 'walk', 'ALERT', 'left', true)).toMatchObject({ verb: 'run', found: { key: 'run_left' } });
    // speed alone makes nothing but a moving pose run
    expect(wildVerb('idle', 'FLEE', true)).toBe('idle');
  });

  test('at the shipped paces a walking think never counts as a run, and a running think always does', () => {
    const walk = params.params.walk_step_ms.value;
    const run = Math.floor(walk / params.params.gait.run_div.value);
    // the kernel carries what a think did not spend, always less than one step of the pace
    const tiles = (pace: number) => Array.from({ length: pace }, (_, credit) => Math.floor((credit + THINK_MS) / pace));
    expect(tiles(walk).filter((n) => wildRuns(n, walk))).toEqual([]);
    expect(tiles(run).filter((n) => !wildRuns(n, walk))).toEqual([]);
  });

  test('a running animal with no run sheet keeps its walk sheet, with no dip', () => {
    expect(wildSheet(sheets('walk', 'idle'), 'core/roe', 'walk', 'FLEE', 'left', true)).toMatchObject({ verb: 'walk', dip: false, found: { key: 'walk_left' } });
  });

  test('an alert animal with no alert sheet shows its idle sheet, with no dip', () => {
    expect(wildSheet(sheets('walk', 'idle'), 'core/roe', 'alert', 'ALERT', 'left')).toMatchObject({ verb: 'idle', dip: false, found: { key: 'idle_left' } });
  });
});

describe('the frame of a sheet with a lead', () => {
  const at = (ms: number, lead: number, frames = 10) => creatureFrame(ms, { frames, frame_ms: 100, lead });

  test('starts at the first frame, plays the lead once and loops the frames after it', () => {
    expect(Array.from({ length: 19 }, (_, i) => at(100 * i, 3))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 3, 4, 5, 6, 7, 8, 9, 3, 4]);
    expect(at(99, 3)).toBe(0);
  });

  test('a standing animal with a lead on its idle sheet never shows the lead again', () => {
    const c = { frames: 8, frame_ms: 150, lead: 3 };
    const shown = new Set(Array.from({ length: 200 }, (_, i) => creatureFrame(wildIdleElapsed(7, 50 * i, c), c)));
    expect([...shown].sort()).toEqual([3, 4, 5, 6, 7]);
    expect(wildIdleElapsed(7, 1000, { ...c, lead: 0 })).toBe(wildIdleTime(7, 1000, 8 * 150));
  });

  test('with no lead the whole sheet loops', () => {
    expect([at(0, 0, 8), at(799, 0, 8), at(800, 0, 8), at(1750, 0, 8)]).toEqual([0, 7, 0, 1]);
  });
});

describe('drawn bird flight', () => {
  const fleeing = animal({ path: [[6, 5], [7, 5], [8, 5]], c: { at: [8, 5], state: 'FLEE' } });
  const last = fleeing.last;
  const path = wildDrawnAt(fleeing, last);
  const lead = 150;
  const standingHeight = () => 2.5;

  test('the first frame braces, the push rises to one standing height, and the loop holds it across turns', () => {
    const start = wildFlightAt(undefined, 'FLEE', last, path, last, 0, lead, standingHeight)!;
    const lift = (now: number) => wildFlightLift(start, last + now, now, lead, 75);
    expect([lift(0), lift(75), lift(112.5), lift(150), lift(400)]).toEqual([0, 0, 1.25, 2.5, 2.5]);
    const turn = wildFlightAt(start, 'FLEE', last, { ...path, heading: [0, -1] }, last + 300, 300, lead, () => 7);
    expect(turn).toMatchObject({ start: 0, heading: [0, -1], height: 2.5 });
  });

  test('a one-tile final path holds flight up to its last lead-length, then eases down', () => {
    const start = wildFlightAt(undefined, 'FLEE', last, path, last, 0, lead, standingHeight)!;
    const stop = last + THINK_MS;
    const end = stop + THINK_MS;
    const terminal: typeof path = { ...path, heading: [0, -1], tiles: 1 };
    const at = (tick: number) => wildFlightAt(start, 'ALERT', stop, terminal, tick, tick - last, lead, standingHeight);
    expect(at(stop)).toMatchObject({ end, heading: [0, -1] });
    const lift = (tick: number) => wildFlightLift(at(tick), tick, tick - last, lead, 75);
    expect([lift(end - lead), lift(end - 75), lift(end)]).toEqual([2.5, 1.25, 0]);
    expect(lift(end - 1)).toBeLessThan(0.001);
    expect(at(end)).toBeUndefined();
  });

  test('a zero-tile stop eases at its last heading, and hidden or reset state loses its lift', () => {
    const start = wildFlightAt(undefined, 'FLEE', last, path, last, 0, lead, standingHeight)!;
    const stop = last + THINK_MS;
    const standing = { ...path, tiles: 0 };
    const settle = wildFlightAt(start, 'WANDER', stop, standing, stop, THINK_MS, lead, standingHeight);
    expect(settle).toMatchObject({ end: stop + lead, heading: path.heading });
    expect(wildFlightLift(settle, stop + lead, THINK_MS + lead, lead, 75)).toBe(0);
    const reset = wildFlightAt(start, 'FLEE', -1, path, stop, THINK_MS, lead, standingHeight);
    expect(reset).toBeUndefined();
    expect(wildFlightLift(reset, stop, THINK_MS, lead, 75)).toBe(0);
    expect(wildFlightAt(undefined, 'WANDER', stop, standing, stop, THINK_MS, lead, standingHeight)).toBeUndefined();
    expect(wildFlightAt(start, 'FLEE', last, path, last, THINK_MS, 0, standingHeight)).toBeUndefined();
  });

  test('display lift leaves the target path, depth and cast baseline on the ground', () => {
    const at = wildDrawnAt(fleeing, last + THINK_MS / 4).at;
    const x = (at[0] + 0.5) * 16;
    const y = (at[1] + 1) * 16;
    const ground = wildFlightPlacement(x, y, 0);
    const air = wildFlightPlacement(x, y, 2.5);
    expect(air).toEqual({ ...ground, y: ground.y - 2.5, lift: 2.5 });
    expect(wildDrawnAt(fleeing, last + THINK_MS / 4).at).toEqual(at);
    const row = air.ground[1] * 4;
    expect(footRows(row, { base: -12 }, row)).toEqual(footRows(row, { base: -20 }, row));
    expect(footRows(row, { base: -12 }, row).shadow).toBe(row);
    expect(footRows(row, { base: -12 }).shadow).toBe(row - 12);
  });
});

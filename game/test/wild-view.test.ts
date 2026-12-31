import { describe, expect, test } from 'vitest';
import { THINK_MS, type Creature } from '@game/kernel';
import { creatureFrame, type CreatureSprites } from '../src/clips';
import { roofCrowCrouch, roeLastDrop, CROWN_REACH, crownOver, wildCrownPlacement, wildDrawnAt, wildFlightAt, wildFlightEase, wildFlightLift, wildFlightPlacement, wildFlightSettle, wildGridPx, wildSplitSheets, wildIdleElapsed, wildIdleTime, wildPose, wildRuns, wildSheet, wildTurnDir, wildVerb, FLIGHT_EASE_MS, TURN_STEP_MS, type WildEased } from '../src/wild-view';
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

  test('a flying bird is placed at its drawn point, not on the art grid: a point between two art pixels stays between them', () => {
    const place = wildFlightPlacement(100.13, 200.37, 2.4);
    expect(place.ground).toEqual([100.13, 200.37]);
    expect(place.lift).toBe(2.4);
    expect(place.y).toBeCloseTo(197.97, 9);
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

describe('a bird goes up into a crown in the rain and comes out of it', () => {
  const T = 16;
  const lead = 150;
  const last = 1000;
  const path = wildDrawnAt(animal({ path: [[6, 5], [7, 5], [8, 5]], c: { at: [8, 5], state: 'ROOST' } }), last);
  const tile = [8, 5] as const;
  /** a crown a third of a tile beside its tile's middle, a tile and a half up */
  const crown = { x: 8.8, y: 4.5, foot: 6.2 };
  const HEIGHT = 5;
  const feet = (tx: number, ty: number) => [(tx + 0.5) * T, (ty + 1) * T] as const;
  const drawn = (tx: number, ty: number, up: number) => {
    const [x, y] = feet(tx, ty);
    return wildCrownPlacement(x, wildFlightPlacement(x, y, HEIGHT * up), crown, tile, up, T);
  };

  test('it is a flight as an escape is, in the kernel and in the sheet it asks for', () => {
    const start = wildFlightAt(undefined, 'ROOST', last, path, last, 0, lead, () => HEIGHT)!;
    expect(start).toMatchObject({ start: 0, height: HEIGHT });
    expect(wildFlightLift(start, last, 0, lead, 75)).toBe(0);
    expect(wildVerb('walk', 'ROOST')).toBe('run');
  });

  test('one that comes out is on the wing from its first frame', () => {
    const out = wildFlightAt(undefined, 'ROOST', last, path, last, 5_000, lead, () => HEIGHT, true)!;
    expect(wildFlightLift(out, last, 5_000, lead, 75)).toBe(HEIGHT);
  });

  test('one that is down within the think it came out in is seen to fly down all the same', () => {
    const out = wildFlightAt(undefined, 'IDLE', last, path, last, 5_000, lead, () => HEIGHT, true)!;
    expect(out.end).toBe(last + THINK_MS);
    expect(wildFlightLift(out, last, 5_000, lead, 75)).toBe(HEIGHT);
    expect(wildFlightLift(out, last + THINK_MS - 1, 5_000 + THINK_MS - 1, lead, 75)).toBeLessThan(1);
    expect(wildFlightAt(out, 'IDLE', last, path, last + THINK_MS, 5_000 + THINK_MS, lead, () => HEIGHT)).toBeUndefined();
  });

  test('over its tile its middle is at the middle of the crown and behind its leaves; out of reach nothing is changed', () => {
    const there = drawn(8, 5, 1);
    expect(there.near).toBe(1);
    expect(there.x).toBeCloseTo(crown.x * T);
    expect(there.y - HEIGHT / 2).toBeCloseTo(crown.y * T);
    expect(there.depth).toBeLessThan(crown.foot * T);
    expect(there.depth).toBeGreaterThan(crown.foot * T - 1);
    expect(there.ground[1]).toBe(6 * T);
    const [x, y] = feet(8 - CROWN_REACH, 5);
    const place = wildFlightPlacement(x, y, HEIGHT);
    expect(wildCrownPlacement(x, place, crown, tile, 1, T)).toEqual({ x, near: 0, ...place });
  });

  test('it rises there without a jump, and is on the ground beside the tree when it takes off or lands', () => {
    let was = drawn(4, 5, 1);
    for (let tx = 4; tx <= 8; tx += 0.02) {
      const at = drawn(tx, 5, 1);
      expect(Math.hypot(at.x - was.x, at.y - was.y)).toBeLessThan(0.02 * T * 1.9);
      expect(at.y).toBeLessThanOrEqual(was.y + 1e-9);
      was = at;
    }
    const down = drawn(7, 5, 1e-9);
    expect(down.y).toBeCloseTo(6 * T, 5);
    expect(down.x).toBeCloseTo(7.5 * T, 5);
  });

  test('a land that names no crown has one over every tile', () => {
    expect(crownOver([3, 4])).toEqual({ x: 3.5, y: 3.75, foot: 5 });
  });
});

describe('a bird turns and flies a curve', () => {
  test('a half turn shows the side view between the back and the front, and between left and right, never one flip', () => {
    expect(wildTurnDir({ from: 'up', to: 'down', start: 100 }, 100)).toBe('left');
    expect(wildTurnDir({ from: 'up', to: 'down', start: 100 }, 100 + TURN_STEP_MS - 1)).toBe('left');
    expect(wildTurnDir({ from: 'up', to: 'down', start: 100 }, 100 + TURN_STEP_MS)).toBe('down');
    expect(wildTurnDir({ from: 'down', to: 'up', start: 0 }, 0)).toBe('left');
    expect(wildTurnDir({ from: 'left', to: 'right', start: 0 }, 10)).toBe('down');
    expect(wildTurnDir({ from: 'right', to: 'left', start: 0 }, TURN_STEP_MS)).toBe('left');
  });

  test('a quarter turn, or none, shows its end at once', () => {
    expect(wildTurnDir({ from: 'up', to: 'left', start: 0 }, 0)).toBe('left');
    expect(wildTurnDir({ from: 'down', to: 'right', start: 0 }, 0)).toBe('right');
    expect(wildTurnDir({ from: 'down', to: 'down', start: 0 }, 0)).toBe('down');
  });

  // the kernel's path: south two tiles, then east four, a square corner at (17, 9); a tile every 200 ms
  const raw = (ms: number): { at: [number, number]; heading: [number, number] } => {
    const t = ms / 200;
    return t <= 2 ? { at: [17, 7 + t], heading: [0, 1] } : { at: [17 + (t - 2), 9], heading: [1, 0] };
  };
  const fly = (stepMs: number): WildEased[] => {
    const out: WildEased[] = [];
    let e: WildEased | undefined;
    for (let i = 0; i * stepMs <= 1800 + 1e-6; i++) {
      const r = raw(i * stepMs);
      e = wildFlightEase(e, r.at, r.heading, stepMs);
      out.push(e);
    }
    return out;
  };

  test('the drawn point rounds the corner: the picture turns once, where the point crosses 45 degrees, and never jumps', () => {
    const path = fly(1000 / 30);
    const turns = path.filter((e, i) => i > 0 && (e.heading[0] !== path[i - 1]!.heading[0] || e.heading[1] !== path[i - 1]!.heading[1]));
    expect(turns).toHaveLength(1);
    const i = path.indexOf(turns[0]!);
    // the point has moved off the corner by then: it is neither on the old leg nor the new one
    expect(path[i]!.at[0]).toBeGreaterThan(17);
    expect(path[i]!.at[1]).toBeLessThan(9);
    // the step across the turn is no bigger than a step on a straight leg (a tile in 200 ms)
    const step = (j: number) => Math.hypot(path[j]!.at[0] - path[j - 1]!.at[0], path[j]!.at[1] - path[j - 1]!.at[1]);
    expect(step(i)).toBeLessThanOrEqual(step(i - 3) + 1e-9);
  });

  test('the turn takes at least 150 ms from a tenth of the way round to nine tenths', () => {
    const ms = 1000 / 240;
    const path = fly(ms);
    const share = path.map((e, i) => {
      const p = path[i - 1] ?? e;
      const vx = Math.abs(e.at[0] - p.at[0]), vy = Math.abs(e.at[1] - p.at[1]);
      return vx + vy === 0 ? 0 : vx / (vx + vy);
    });
    const from = share.findIndex((v) => v > 0.1);
    const to = share.findIndex((v) => v > 0.9);
    expect((to - from) * ms).toBeGreaterThanOrEqual(150);
  });

  test('the lag is small: the point is never more than a half tile from the tile legs, and settles on the end of a path', () => {
    for (const e of fly(1000 / 30)) expect(Math.min(Math.abs(e.at[0] - 17), Math.abs(e.at[1] - 9))).toBeLessThan(0.5);
    const end = wildFlightEase({ at: [20, 9], heading: [1, 0], raw: [21, 9] }, [21, 9], [1, 0], 10 * FLIGHT_EASE_MS);
    expect(end.at[0]).toBeCloseTo(21, 2);
  });

  test('the same path eased at 30 and at 60 steps a second is the same curve to a fiftieth of a tile', () => {
    const a = fly(1000 / 30), b = fly(1000 / 60);
    for (let i = 0; i < a.length; i++) expect(Math.hypot(a[i]!.at[0] - b[i * 2]!.at[0], a[i]!.at[1] - b[i * 2]!.at[1])).toBeLessThan(0.02);
  });

  test('the first step takes the path as it is', () => {
    expect(wildFlightEase(undefined, [3, 4], [0, 1], 33)).toEqual({ at: [3, 4], heading: [0, 1], raw: [3, 4] });
  });
});

describe('the end of a flight, the grid and the sheets of a look', () => {
  test('a creature is placed on the art grid unless it is in flight or settling', () => {
    expect(wildGridPx(10.13, false)).toBe(10.25);
    expect(wildGridPx(10.13, true)).toBe(10.13);
  });

  test('the landing goes on to the path end in steps and does not jump to it', () => {
    const end: [number, number] = [5, 3];
    // a flight along x ended at `end` with the drawn point one lag behind
    let state: WildEased | undefined = { at: [end[0] - 0.0875, end[1]], heading: [1, 0], raw: end };
    const gaps: number[] = [];
    let last = state.at[0];
    for (let i = 0; i < 60 && state; i++) {
      state = wildFlightSettle(state, end, 1000 / 30);
      if (!state) break;
      expect(state.at[0] - last).toBeLessThan(0.0875 * 0.5);
      expect(state.at[0]).toBeGreaterThanOrEqual(last);
      last = state.at[0];
      gaps.push(end[0] - state.at[0]);
    }
    expect(gaps.length).toBeGreaterThan(3);
    expect(gaps[0]!).toBeLessThan(0.0875);
    expect(gaps.every((g, i) => i === 0 || g < gaps[i - 1]!)).toBe(true);
    expect(state).toBeUndefined();
  });

  test('a bird tells its flight sheets from the sheets it stands in, whatever the order', () => {
    const keys = ['c/sparrow_run_front', 'c/sparrow_idle_front', 'c/sparrow_run_left', 'c/sparrow_idle_left'];
    const { runs, base } = wildSplitSheets(keys, (k) => k.includes('_run_'));
    expect(base[0]).toBe('c/sparrow_idle_front');
    expect(runs).toEqual(['c/sparrow_run_front', 'c/sparrow_run_left']);
  });
});

test('a roe leaves a drop only after a quiet side drink at the water', () => {
  const point = { x: 10, y: 12, toward: 1 };
  expect(roeLastDrop(point, 'walk', true, true)).toBe(point);
  expect(roeLastDrop(point, 'drink', true, true)).toBeUndefined();
  expect(roeLastDrop(point, 'idle', false, true)).toBeUndefined();
  expect(roeLastDrop(point, 'alert', false, true)).toBeUndefined();
  expect(roeLastDrop(point, 'idle', true, false)).toBeUndefined();
  expect(roeLastDrop(undefined, 'idle', true, true)).toBeUndefined();
});

test('a roof crow tucks into the headwind and eases back as it falls', () => {
  expect(roofCrowCrouch(0, -1, 1.6, 0)).toBe(0);
  const rising = roofCrowCrouch(0, -1, 1.6, 90);
  expect(rising).toBeGreaterThan(0);
  expect(rising).toBeLessThan(1);
  expect(roofCrowCrouch(rising, -1, 1.6, 90)).toBeGreaterThan(rising);
  expect(roofCrowCrouch(rising, -1, 0, 90)).toBeLessThan(rising);
  expect(roofCrowCrouch(0, 1, 1.6, 90)).toBe(0);
});

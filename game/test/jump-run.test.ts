/**
 * A jump keeps her run (JUMP_FALL section 1): the scene's own `jump`, `hopFrame` and `walk`, played frame by frame at 60 a second on a small map. From a walk or a
 * run she leaves from where her body is, never goes under 90 % of her speed in the air nor over one frame's step, lands where the arc ends and walks on without a stop.
 */
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

import { type Action, type Bundle, type State, flightRule, gaitStepMs, isGap, makeWalkable, newState, step } from '@game/kernel';

import { app } from '../src/app';
import { ClipPlayer } from '../src/clips';
import { planFlight } from '../src/flight';
import { KeptPress } from '../src/kept-press';
import { WorldScene } from '../src/scenes/world';
import type { UI } from '../src/ui/ui';
import { SpeedRamp } from '../src/walkfeel';
import { ART_PX, FOOT_RADIUS, TurnPace, Walker } from '../src/walking';
import { loadBundle } from '../../tools/test/helpers/world';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, {
    get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub,
    apply: () => stub,
  });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, {
    get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub),
    has: () => true,
  });
});
vi.mock('../src/painted-scale', () => ({ groundFit: () => 1, castFactor: new Map() }));
vi.mock('../src/sound', async (original) => ({ ...await original<object>(), sound: new Proxy({}, { get: () => () => undefined }) }));

const FRAME = 1000 / 60;
let base: Bundle;
beforeAll(() => { base = loadBundle(); });

const toast = vi.fn();
beforeEach(() => {
  toast.mockClear();
  app.ui = { toast, blocking: false } as unknown as UI;
  app.painted = undefined as unknown as typeof app.painted;
});

function land(ground: string[], levels?: string[]): Bundle {
  const map = { ...base.map, width: ground[0]!.length, height: ground.length, ground, props: [], slots: [], spawn: { x: 0, y: 0 }, ...(levels ? { levels } : {}) };
  if (!levels) delete (map as { levels?: unknown }).levels;
  return { ...base, map, instances: {}, npcs: {}, restores: {}, pockets: {} } as Bundle;
}

interface Rig {
  body: Walker;
  hop: unknown;
  session: { pos: [number, number]; tick: number; state: State };
  jump(): void;
  keepPress(button: 'jump'): boolean;
  frame(): void;
}

/** The scene with her walk and her jump and nothing drawn, on `ground`, her body at `at` (art px). */
function rig(b: Bundle, at: readonly [number, number], facing: 'up' | 'down' | 'left' | 'right'): Rig {
  const started = step(base, newState(base, 7), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!started.ok) throw new Error(started.error);
  const tile: [number, number] = [Math.floor(at[0] / ART_PX), Math.floor(at[1] / ART_PX)];
  const session = {
    bundle: b, pos: tile, facing, tick: 0, paused: false, waiting: false,
    state: { ...started.state, player: { ...started.state.player, at: [...tile] as [number, number] } },
    get busy() { return this.tick < this.state.player.busyUntil; },
    act(action: Action) {
      const r = step(b, this.state, action, this.tick);
      if (r.ok) this.state = r.state;
      return r;
    },
    report(to: readonly [number, number], _again?: boolean, gait?: 'walk' | 'run') {
      const r = step(b, this.state, { t: 'move', at: [to[0], to[1]], ...(gait === 'run' ? { gait } : {}) }, this.tick);
      if (r.ok) this.state = r.state;
    },
  };
  const body = new Walker();
  body.place(tile);
  [body.x, body.y] = at;
  const walkable = makeWalkable(b);
  const nothing = () => undefined;
  const world = Object.assign(Object.create(WorldScene.prototype) as object, {
    b, session, body, walkable, walkGround: walkable, nodeAt: new Map(), doors: new Map(), ramp: new SpeedRamp(), turnPace: new TurnPace(), time: { now: 0 },
    room: undefined, wakeHeld: undefined, entering: false, peek: { active: false }, falling: false, hop: null, hopAsked: false, auto: null, kept: new KeptPress(), fellAfterHop: null, lift: 0, lockedTold: '', look: facing,
    puffAt: nothing, dustAt: nothing, playMoment: nothing, arrive: nothing, drawBody: nothing, faceFrame: nothing, walkFrame: nothing, playClip: () => false, fallDown: nothing, figureIsClipFigure: () => true, figure: new ClipPlayer(),
  }) as unknown as Rig & { time: { now: number }; hopFrame(s: unknown, ms: number): number | undefined; walk(s: unknown, ms: number): void; kept: KeptPress; playKept(s: unknown, ms: number): void };
  world.frame = () => {
    world.time.now += FRAME;
    session.tick = Math.round(world.time.now);
    const left = world.hopFrame(session, FRAME);
    world.walk(session, left ?? FRAME);
    if (world.kept.waits) world.playKept(session, FRAME);
  };
  return world;
}

const WAYS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const;
/** The keys held: a way and its gait, or none. */
function hold(way: readonly [number, number], gait: 'run' | 'walk' | 'slow_walk'): void {
  const length = Math.hypot(way[0], way[1]) || 1;
  const dir: [number, number] = [way[0] / length, way[1] / length];
  app.controls = { mode: 'standard', vector: () => dir, ask: () => ({ dir, share: way[0] || way[1] ? 1 : 0, gait }) } as unknown as typeof app.controls;
}

/** Walks until the pace is full, jumps, and walks on: her step in each frame as a share of the frame's step at her pace. */
async function through(world: Rig, pace: number): Promise<{ shares: number[]; airborne: number; off: number }> {
  for (let i = 0; i < 30; i++) world.frame();
  const from = [world.body.x, world.body.y];
  world.jump();
  await Promise.resolve();
  await Promise.resolve();
  const shares: number[] = [];
  let airborne = 0;
  let last = [world.body.x, world.body.y];
  const off = Math.hypot(last[0]! - from[0]!, last[1]! - from[1]!);
  for (let i = 0; i < 40; i++) {
    world.frame();
    if (world.hop) airborne++;
    shares.push(Math.hypot(world.body.x - last[0]!, world.body.y - last[1]!) / (pace * FRAME));
    last = [world.body.x, world.body.y];
  }
  return { shares, airborne, off };
}

const OPEN = Array.from({ length: 24 }, () => '.'.repeat(24));

describe('a jump on the move', () => {
  test.each(['run', 'walk'] as const)('from a %s, eight ways and from anywhere on a tile: 90 percent of her speed or more in every frame, never over a frame\'s step', async (gait) => {
    const b = land(OPEN);
    let least = Infinity;
    let most = 0;
    for (const way of WAYS) {
      for (const [ox, oy] of [[32, 32], [3, 50], [60, 9]] as const) {
        const world = rig(b, [12 * ART_PX + ox, 12 * ART_PX + oy], 'right');
        hold(way, gait);
        const pace = ART_PX / gaitStepMs(b, world.session.state, gait);
        const { shares, airborne } = await through(world, pace);
        expect(airborne, `${way}: she was in the air`).toBeGreaterThan(20);
        least = Math.min(least, ...shares);
        most = Math.max(most, ...shares);
        // the kernel, the session and the body agree on her tile once she is down
        expect(world.session.pos).toEqual(world.body.tile());
        expect(world.session.state.player.at).toEqual(world.body.tile());
      }
    }
    expect({ least: least >= 0.9, most: most <= 1.02 }, `least ${least.toFixed(2)}, most ${most.toFixed(2)}`).toEqual({ least: true, most: true });
  });

  test('the key let go in the air: she stands where the arc ends, and the landing clip plays', async () => {
    for (const gait of ['run', 'walk'] as const) {
      const world = rig(land(OPEN), [8 * ART_PX + 32, 12 * ART_PX + 32], 'right');
      const clips: string[] = [];
      (world as unknown as { playClip(verb: string): boolean }).playClip = (verb) => { clips.push(verb); return true; };
      hold([1, 0], gait);
      for (let i = 0; i < 30; i++) world.frame();
      world.jump();
      await Promise.resolve();
      await Promise.resolve();
      const end = (world.hop as { to: [number, number] }).to[0];
      hold([0, 0], gait);
      for (let i = 0; i < 60; i++) world.frame();
      expect(world.body.x, gait).toBeCloseTo(end, 6);
      expect(clips, gait).toEqual(['jump', 'land']);
    }
  });

  test.each([['run', 'right'], ['walk', 'right'], ['run', 'down'], ['walk', 'down'], ['run', 'up'], ['walk', 'up'], ['stand', 'right']] as const)('from a %s facing %s the jump\'s own clip is drawn in every frame she is in the air', async (gait, facing) => {
    const world = rig(land(OPEN), [12 * ART_PX + 32, 12 * ART_PX + 32], facing);
    const drawn: string[] = [];
    const figure = new ClipPlayer();
    const scene = Object.assign(world as unknown as object, {
      figure, textures: { exists: () => true }, showPlayer: (key: string) => { drawn.push(key); }, faceFrame: () => { drawn.push('standing'); }, walkFrame: () => { drawn.push('walking'); },
      playClip: (WorldScene.prototype as unknown as { playClip: unknown }).playClip,
    }) as unknown as { drawClip(now: number): void; time: { now: number } };
    const frame = (): string | undefined => {
      drawn.length = 0;
      world.frame();
      scene.drawClip(scene.time.now);
      return drawn.at(-1);
    };
    const way = { right: [1, 0], down: [0, 1], up: [0, -1] } as const;
    hold(gait === 'stand' ? [0, 0] : way[facing], gait === 'run' ? 'run' : 'walk');
    for (let i = 0; i < 30; i++) frame();
    expect(world.body.moving, 'on the move before it').toBe(gait !== 'stand');
    drawn.length = 0;
    world.jump();
    await Promise.resolve();
    await Promise.resolve();
    expect(drawn.at(-1), 'the frame she leaves the ground').toMatch(/_jump_/);
    let airborne = 0;
    for (let i = 0; i < 40; i++) {
      const last = frame();
      if (!world.hop) break;
      airborne++;
      expect(figure.active, `frame ${i + 1} in the air`).toBe(true);
      expect(last, `frame ${i + 1} in the air`).toMatch(/_jump_/);
    }
    expect(airborne).toBeGreaterThan(15);
    // down again with the way still held, the walk draws her at once
    if (gait !== 'stand') expect(frame()).toBe('walking');
  });

  test.each([['a large stone over her head', true, true], ['another look or a whole set of clothes', false, false]] as const)('with %s she keeps her own frame in the air, from a run and from standing', async (_what, stone, own) => {
    for (const way of [[1, 0], [0, 0]] as const) {
      const world = rig(land(OPEN), [12 * ART_PX + 32, 12 * ART_PX + 32], 'right');
      const clips: string[] = [];
      let stands = 0;
      Object.assign(world, { holdsLarge: () => stone, figureIsClipFigure: () => own, playClip: (verb: string) => { clips.push(verb); return true; }, faceFrame: () => { stands++; } });
      hold(way, 'run');
      for (let i = 0; i < 30; i++) world.frame();
      stands = 0;
      world.jump();
      await Promise.resolve();
      await Promise.resolve();
      expect(world.hop, 'she is in the air').toBeTruthy();
      expect({ clips, stands }).toEqual({ clips: [], stands: 1 });
    }
  });

  test('on a walk a line of drawn feet is flown over within a hop only, never with the water behind it', () => {
    const b = land(OPEN.map((r) => `${r.slice(0, 12)}~${r.slice(13)}`));
    const feet = makeWalkable(b, true);
    const view = { restored: [] as string[], camp: [] as string[] };
    const under = (x: number, y: number) => feet(x, y, view);
    const ground = { rule: flightRule(b, under), air: (x: number, y: number) => under(x, y) || isGap(b, x, y), walk: under, land: under, shut: () => false };
    const from = [12 * ART_PX - 20, 8 * ART_PX + 32] as const;
    const walk = ART_PX / 364;
    expect(planFlight({ ...ground, discs: [] }, from, [1, 0], walk, 400)?.tile, 'the stream alone').toEqual([13, 8]);
    const trunk = [{ x: 12 * ART_PX + 40, y: 8 * ART_PX + 32, r: 10 }];
    const over = planFlight({ ...ground, discs: trunk }, from, [1, 0], walk, 400);
    expect(over === undefined || over.to[0] - from[0] <= ART_PX + 2 * FOOT_RADIUS + 1e-6).toBe(true);
  });

  test('a stream one tile wide is crossed on the run, straight and on the slant, and two tiles of water are not', async () => {
    const stream = land(OPEN.map((r) => `${r.slice(0, 12)}~${r.slice(13)}`));
    for (const way of [[1, 0], [1, 1]] as const) {
      const world = rig(stream, [11 * ART_PX + 20, 8 * ART_PX + 32], 'right');
      hold(way, 'run');
      world.frame();
      (world as unknown as { paceX: number; paceY: number }).paceX = 0.31 / Math.hypot(...way);
      (world as unknown as { paceX: number; paceY: number }).paceY = way[1] * 0.31 / Math.hypot(...way);
      world.body.moving = true;
      world.jump();
      await Promise.resolve();
      await Promise.resolve();
      for (let i = 0; i < 30 && world.hop; i++) world.frame();
      expect(world.body.tile()[0], `${way}`).toBeGreaterThanOrEqual(13);
      expect(world.session.state.player.at).toEqual(world.session.pos);
    }
    const river = land(OPEN.map((r) => `${r.slice(0, 12)}~~${r.slice(14)}`));
    const world = rig(river, [11 * ART_PX + 20, 8 * ART_PX + 32], 'right');
    hold([1, 0], 'run');
    for (let i = 0; i < 60; i++) world.frame();
    world.jump();
    await Promise.resolve();
    for (let i = 0; i < 40; i++) world.frame();
    expect(world.body.tile()[0]).toBe(11);
  });

  test('a wall ahead shortens the flight and not the speed: she lands on open ground before it', async () => {
    const b = land(OPEN.map((r) => `${r.slice(0, 16)}TT${r.slice(18)}`));
    let landed = 0;
    for (let back = 0; back < 128; back += 8) {
      const world = rig(b, [10 * ART_PX + back, 8 * ART_PX + 32], 'right');
      hold([1, 0], 'run');
      const pace = ART_PX / gaitStepMs(b, world.session.state, 'run');
      for (let i = 0; i < 40; i++) world.frame();
      world.jump();
      await Promise.resolve();
      await Promise.resolve();
      let x = world.body.x;
      while (world.hop) {
        world.frame();
        if (!world.hop) break;
        expect((world.body.x - x) / (pace * FRAME)).toBeCloseTo(1, 1);
        x = world.body.x;
        landed++;
      }
      for (let i = 0; i < 40; i++) world.frame();
      expect(world.body.tile()[0]).toBeLessThan(16);
      expect(world.session.state.player.at).toEqual(world.body.tile());
    }
    expect(landed).toBeGreaterThan(20);
  });

  test('from standing it is the hop of before: one tile, middle to middle, in the whole air time', async () => {
    const b = land(OPEN);
    const world = rig(b, [12 * ART_PX + 32, 12 * ART_PX + 32], 'right');
    hold([0, 0], 'walk');
    world.frame();
    world.jump();
    await Promise.resolve();
    await Promise.resolve();
    let frames = 0;
    for (; world.hop && frames < 60; frames++) world.frame();
    expect(frames).toBe(Math.ceil(b.params.jump.air_ms / FRAME));
    expect([world.body.x, world.body.y]).toEqual([13 * ART_PX + 32, 12 * ART_PX + 32]);
  });

  test('pressed in the first frame of a step, too slow to fly, she still climbs the ledge ahead, from where her body is', async () => {
    const b = land(OPEN, OPEN.map((r) => `${'0'.repeat(12)}${'1'.repeat(r.length - 12)}`));
    const world = rig(b, [11 * ART_PX + 20, 8 * ART_PX + 40], 'right');
    hold([1, 0], 'walk');
    world.frame();
    const slow = world as unknown as { paceX: number; paceY: number };
    slow.paceX = 0.01;
    slow.paceY = 0;
    world.body.moving = true;
    const from = world.body.x;
    world.jump();
    await Promise.resolve();
    await Promise.resolve();
    world.frame();
    expect(world.hop).toBeTruthy();
    expect(Math.abs(world.body.x - from)).toBeLessThan(6);
    for (let i = 0; i < 40 && world.hop; i++) world.frame();
    expect(world.session.state.player.at).toEqual([12, 8]);
    expect(toast).not.toHaveBeenCalled();
  });
});

describe('a jump out of the calm walk', () => {
  /** Her tile once down, from a jump `into` art px into tile 11 at the full pace of a gait, on `b`. */
  async function lands(b: Bundle, into: number, gait: 'walk' | 'slow_walk'): Promise<{ tile: readonly number[]; x: number }> {
    const world = rig(b, [11 * ART_PX + into, 8 * ART_PX + 32], 'right');
    hold([1, 0], gait);
    Object.assign(world, { paceX: ART_PX / gaitStepMs(b, world.session.state, gait), paceY: 0, paceSlow: gait === 'slow_walk' });
    world.body.moving = true;
    world.jump();
    await Promise.resolve();
    await Promise.resolve();
    hold([0, 0], gait);
    for (let i = 0; i < 60; i++) world.frame();
    expect(world.session.state.player.at).toEqual(world.body.tile());
    return { tile: world.body.tile(), x: world.body.x };
  }

  const LEDGE = (): Bundle => land(OPEN, OPEN.map((r) => `${'0'.repeat(12)}${'1'.repeat(r.length - 12)}`));
  const GAP = (): Bundle => land(OPEN.map((r) => `${r.slice(0, 12)}~${r.slice(13)}`));
  test.each([['open ground', () => land(OPEN)], ['a ledge of one level ahead', LEDGE], ['a gap one tile wide ahead', GAP]] as const)('%s: from anywhere on the tile she lands where the normal pace lands her', async (_what, make) => {
    const b = make();
    for (const into of [0, 4, 8, 15, 20, 32, 40, 48, 56, 63]) expect(await lands(b, into, 'slow_walk'), `${into} px into the tile`).toEqual(await lands(b, into, 'walk'));
  });

  test('pressed 0, 15 and 48 px into the tile she is up the ledge and over the gap wherever the normal pace is', async () => {
    const [ledge, gap] = [LEDGE(), GAP()];
    for (const into of [0, 15, 48]) {
      // at the tile's very edge the arc ends six px past the ledge's face, where her feet have no room: neither pace climbs there
      expect((await lands(ledge, into, 'slow_walk')).tile, `the ledge, ${into} px in`).toEqual(into === 0 ? (await lands(ledge, into, 'walk')).tile : [12, 8]);
      if ((await lands(gap, into, 'walk')).tile[0] === 13) expect((await lands(gap, into, 'slow_walk')).tile, `the gap, ${into} px in`).toEqual([13, 8]);
    }
    expect((await lands(gap, 48, 'slow_walk')).tile).toEqual([13, 8]);
  });

  test.each([['over open ground', () => land(OPEN), 0.35], ['over water', GAP, 1.5]] as const)('%s her speed has no step in it, from ten pictures before the jump to ten after', async (_what, make, most) => {
    const b = make();
    const world = rig(b, [9 * ART_PX + 40, 8 * ART_PX + 32], 'right');
    hold([1, 0], 'slow_walk');
    const steps: number[] = [];
    const frame = (): void => {
      const x = world.body.x;
      world.frame();
      steps.push(world.body.x - x);
    };
    while (world.body.x < 11 * ART_PX + 40) frame();
    const before = steps.length;
    world.jump();
    await Promise.resolve();
    await Promise.resolve();
    expect(world.hop).toBeTruthy();
    while (world.hop) frame();
    const after = steps.length;
    for (let i = 0; i < 10; i++) frame();
    const seen = steps.slice(before - 10, after + 10);
    console.log(_what, 'px a picture:', seen.slice(0, 10).map((v) => v.toFixed(2)).join(' '), '|', seen.slice(10, -10).map((v) => v.toFixed(2)).join(' '), '|', seen.slice(-10).map((v) => v.toFixed(2)).join(' '));
    const own = (ART_PX / gaitStepMs(b, world.session.state, 'slow_walk')) * FRAME;
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(own * 0.98);
    expect(Math.max(...seen.slice(1).map((v, i) => Math.abs(v - seen[i]!)))).toBeLessThanOrEqual(most);
  });
});

describe('a jump pressed again in the air, 100 ms before the landing', () => {
  /** Runs one way, jumps, pushes `next` in the air, presses jump 100 ms early: each frame's step of the second jump as a share of the run's, and its way. */
  async function again(first: readonly [number, number], next: readonly [number, number]): Promise<{ shares: number[]; way: [number, number]; landing: number }> {
    const b = land(OPEN);
    const world = rig(b, [12.3 * ART_PX, 12.4 * ART_PX], 'right');
    hold(first, 'run');
    const pace = ART_PX / gaitStepMs(b, world.session.state, 'run');
    for (let i = 0; i < 30; i++) world.frame();
    world.jump();
    await Promise.resolve();
    await Promise.resolve();
    const one = world.hop;
    const air = b.params.jump.air_ms;
    const shares: number[] = [];
    let landing = 0;
    let from: [number, number] | undefined;
    for (let f = 1; f < 80; f++) {
      if (f * FRAME >= air - 200) hold(next, 'run');
      if (Math.abs(f * FRAME - (air - 100)) < FRAME / 2) expect(world.keepPress('jump')).toBe(true);
      const last = [world.body.x, world.body.y] as const;
      world.frame();
      await Promise.resolve();
      await Promise.resolve();
      const step = Math.hypot(world.body.x - last[0], world.body.y - last[1]) / (pace * FRAME);
      if (world.hop && world.hop !== one) {
        if (from) shares.push(step);
        else {
          from = [world.body.x, world.body.y];
          landing = step;
        }
      } else if (from) return { shares, landing, way: [Math.sign(Math.round(world.body.x - from[0])), Math.sign(Math.round(world.body.y - from[1]))] };
    }
    return { shares, landing, way: [0, 0] };
  }

  test.each(WAYS)('with the same keys held (%i, %i) it goes on at 90 percent of the run or more in every frame', async (x, y) => {
    const { shares, landing, way } = await again([x, y], [x, y]);
    expect(shares.length).toBeGreaterThan(20);
    expect(Math.min(landing, ...shares)).toBeGreaterThanOrEqual(0.9);
    expect(Math.max(landing, ...shares)).toBeLessThanOrEqual(1.01);
    expect(way).toEqual([x, y]);
  });

  test.each(WAYS)('with a new way (%i, %i) pushed in the air it goes the new way, as fast', async (x, y) => {
    const { shares, way } = await again([1, 0], [x, y]);
    expect(way).toEqual([x, y]);
    expect(Math.min(...shares)).toBeGreaterThanOrEqual(0.9);
  });

  test('with the keys let go it is the jump of one who stands', async () => {
    const { way, shares } = await again([1, 0], [0, 0]);
    // one tile ahead in the whole time in the air
    expect(way[0]).toBe(1);
    expect(shares.at(-1)).toBeLessThan(0.8);
  });
});

test('the ground answers a landing under her soles, off the tile\'s middle too, and from standing a tile straight ahead', async () => {
  const b = land(OPEN);
  const T = ART_PX;
  for (const runs of [true, false]) {
    const world = rig(b, [4.3 * ART_PX, 12.3 * ART_PX], 'right');
    const dust: (readonly number[])[] = [];
    const moments: { id: string; tile: readonly number[]; off: readonly number[] }[] = [];
    delete (world as unknown as { dustAt?: unknown }).dustAt;
    Object.assign(world, {
      b: { ...b, map: { ...b.map, legend: { ...b.map.legend, '.': { ...b.map.legend['.'], tag: 'path' } } } },
      effects: { has: () => true, playSpawn: (m: { tile: readonly number[] }) => { dust.push(m.tile); } },
      playMoment: (m: { id: string; at: { tile: readonly number[]; off?: readonly number[] } }) => { moments.push({ id: m.id, tile: m.at.tile, off: m.at.off ?? [0, 0] }); },
    });
    hold(runs ? [1, 0] : [0, 0], 'run');
    for (let i = 0; i < 30; i++) world.frame();
    const leaves = [world.body.x, world.body.y];
    world.jump();
    await Promise.resolve();
    await Promise.resolve();
    const hop = world.hop as { to: [number, number]; harm: number };
    // as a fall of two levels has it
    hop.harm = 1;
    while (world.hop) world.frame();
    const px = (t: readonly number[], off: readonly number[] = [0, 0]) => [(t[0]! + off[0]! + 0.5) * T, (t[1]! + off[1]! + 0.5) * T];
    const hard = moments.find((m) => m.id === 'hard-landing')!;
    const off = moments.find((m) => m.id === 'jump-off')!;
    for (const at of [px(dust[0]!), px(hard.tile, hard.off)]) {
      expect(Math.abs(at[0]! - hop.to[0])).toBeLessThanOrEqual(1);
      expect(Math.abs(at[1]! - hop.to[1])).toBeLessThanOrEqual(1);
    }
    if (runs) {
      expect(Math.abs((hop.to[1] / ART_PX) % 1 - 0.5)).toBeGreaterThan(0.1);
      expect(px(off.tile, off.off).map(Math.round)).toEqual(leaves.map(Math.round));
    } else expect([hop.to[0] - leaves[0]!, hop.to[1] - leaves[1]!].map(Math.abs).sort((a, b) => a - b)).toEqual([0, ART_PX]);
  }
});

describe('a jump from standing off the tile\'s middle', () => {
  const edge = ART_PX / 2 - 1;
  const spots: [string, readonly [number, number]][] = [['the middle', [0, 0]], ['the right edge', [edge, 0]], ['the left edge', [-edge, 0]], ['the lower edge', [0, edge]], ['the upper edge', [0, -edge]]];
  test.each(spots)('from %s, four ways: she lands a tile straight ahead of her body, and no frame moves her more than the jump\'s own even step', async (_, [dx, dy]) => {
    const middle = 12.5 * ART_PX;
    for (const [facing, x, y] of [['right', 1, 0], ['left', -1, 0], ['down', 0, 1], ['up', 0, -1]] as const) {
      hold([0, 0], 'walk');
      const world = rig(land(OPEN), [middle + dx, middle + dy], facing);
      world.frame();
      const from = [world.body.x, world.body.y] as const;
      const even = (ART_PX / base.params.jump.air_ms) * FRAME;
      let last: readonly [number, number] = from;
      world.jump();
      await Promise.resolve();
      await Promise.resolve();
      let most = 0;
      for (let i = 0; i < 40; i++) {
        world.frame();
        most = Math.max(most, Math.hypot(world.body.x - last[0], world.body.y - last[1]));
        last = [world.body.x, world.body.y];
      }
      expect(most).toBeLessThanOrEqual(even * 1.001);
      expect(last[0]).toBeCloseTo(from[0] + x * ART_PX, 6);
      expect(last[1]).toBeCloseTo(from[1] + y * ART_PX, 6);
    }
  });
});

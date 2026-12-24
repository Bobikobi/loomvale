/**
 * A step ends any work (public GAPS row 4): a direction pressed half way through a craft, a build, a fire's laying, a mend or a dressing moves her within 100 ms and
 * everything put in comes back; a unit already finished stays; and nothing is won by starting and stopping. The scene's own methods on the real session, 60 frames a second.
 */
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

import { type Action, type Bundle, type State, makeWalkable, CAMP_SPOTS, placeCarcass, serialize } from '@game/kernel';

import { app } from '../src/app';
import { WorldScene } from '../src/scenes/world';
import { KeptPress } from '../src/kept-press';
import { Session } from '../src/session';
import type { UI } from '../src/ui/ui';
import { TurnPace, Walker } from '../src/walking';
import { SpeedRamp } from '../src/walkfeel';
import * as work from '../src/work';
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
const HER: [number, number] = [12, 12];
let base: Bundle;
let b: Bundle;
let way: [number, number];
let blocking: boolean;

beforeAll(() => {
  base = loadBundle();
  const slot = (id: string, kind: string, x: number, y: number) => ({ id, kind, x, y, w: 1, h: 1 });
  // the workshop's spot is over her and the fire's under her
  const [fx, fy] = CAMP_SPOTS.fire;
  const map = { ...base.map, width: 24, height: 24, ground: Array.from({ length: 24 }, () => '.'.repeat(24)), props: [], slots: [slot('camp', 'camp', 12 - fx, 13 - fy), slot('gap', 'restore', 11, 12)], spawn: { x: 12, y: 12 } };
  delete (map as { levels?: unknown }).levels;
  const mend = { ...Object.values(base.restores)[0]!, id: 'test/mend', place: { slot: 'gap' }, inputs: [{ item: 'core/log', qty: 2 }], active_ms: 4000 };
  b = { ...base, map, instances: {}, npcs: {}, pockets: {}, restores: { 'test/mend': mend } } as unknown as Bundle;
});
beforeEach(() => {
  way = [0, 0];
  blocking = false;
  app.ui = { toast: vi.fn(), get blocking() { return blocking; } } as unknown as UI;
  app.painted = undefined as unknown as typeof app.painted;
  app.controls = {
    mode: 'standard', vector: () => way, gait: () => 'walk', direction: () => (way[0] > 0 ? 'right' : way[0] < 0 ? 'left' : way[1] > 0 ? 'down' : way[1] < 0 ? 'up' : null),
    ask: () => ({ dir: way, share: way[0] || way[1] ? 1 : 0, gait: 'walk' }),
  } as unknown as typeof app.controls;
});

type Works = 'craft' | 'build' | 'kindle' | 'restore' | 'dress';
const WORKS: Record<Works, (s: Session) => Action> = {
  craft: (s) => ({ t: 'craft', recipe: 'core/woven-mat', at: [s.pos[0], s.pos[1]] }),
  build: () => ({ t: 'build', camp: 'core/campfire', at: [...HER] }),
  kindle: () => ({ t: 'kindle', fire: [13, 12], at: [...HER] }),
  restore: () => ({ t: 'restore', restore: 'test/mend', at: [...HER] }),
  dress: (s) => ({ t: 'dress', carcass: s.state.player.carcasses![0]!.id, at: [...HER] }),
};

function rig() {
  const session = Session.fresh(base, 7);
  const start = session.act({ t: 'start', starter: 'core/forager', name: 'Tess' });
  if (!start.ok) throw new Error(start.error);
  Object.assign(session, { bundle: b });
  const player = session.state.player;
  const recipe = b.recipes['core/woven-mat']!;
  const bag: Record<string, number> = { 'core/log': 4 };
  for (const i of recipe.inputs) bag[i.item] = i.qty;
  session.state = { ...session.state, player: { ...player, at: [...HER], bag, camp: ['core/workbench'], recipes: [...player.recipes, 'core/woven-mat'] } } as State;
  const animal = Object.entries(b.map.creatures!.kinds).find(([, k]) => k.hunt && !k.protected)![0];
  placeCarcass(b, session.state, animal, HER, 1, session.tick);
  session.pos = [...HER];
  const body = new Walker();
  body.place(HER);
  const walkable = makeWalkable(b);
  const nothing = () => undefined;
  const world = Object.assign(Object.create(WorldScene.prototype) as object, {
    b, session, body, walkable, walkGround: walkable, nodeAt: new Map(), doors: new Map(), ramp: new SpeedRamp(), turnPace: new TurnPace(), time: { now: 0 },
    room: undefined, wakeHeld: undefined, entering: false, peek: { active: false }, falling: false, hop: null, hopAsked: false, fellAfterHop: null, lift: 0, lockedTold: '', look: 'down', auto: null, busyMs: 0,
    stepAway: (work as { StepAway?: new () => unknown }).StepAway && new work.StepAway(),
    arrive: nothing, drawBody: nothing, faceFrame: nothing, walkFrame: nothing, fallDown: nothing, burst: nothing, puffAt: nothing, dustAt: nothing, playMoment: nothing, effects: { burst: nothing },
  }) as unknown as { busyMs: number; startBusy(verb: string, ms: number, tick: number): void; dropWork(): void; stepEndsWork?(s: Session): void; walk(s: Session, ms: number): void };
  session.on('busy', ({ verb, ms }) => world.startBusy(verb, ms, session.tick));
  const heard: string[] = [];
  session.on('events', (events) => heard.push(...events.map((e) => e.e)));
  return {
    world, session, body, heard,
    frame() {
      session.advance(17);
      world.stepEndsWork?.(session);
      world.walk(session, FRAME);
    },
    until(ms: number) { for (const end = session.tick + ms; session.tick < end;) this.frame(); },
  };
}

/** Frames from now until her body has moved. */
function framesToMove(r: ReturnType<typeof rig>): number {
  const from = [r.body.x, r.body.y];
  for (let n = 1; n < 1000; n++) {
    r.frame();
    if (r.body.x !== from[0] || r.body.y !== from[1]) return n;
  }
  return Infinity;
}

/** The state without its clocks, which go on. */
const whole = (s: State) => serialize({ ...s, tick: 0 } as State);
const begin = (r: ReturnType<typeof rig>, verb: Works): number => {
  const did = r.session.act(WORKS[verb](r.session));
  if (!did.ok) throw new Error(`${verb}: ${did.error}`);
  const busy = did.events.find((e) => e.e === 'busy');
  if (busy?.e !== 'busy') throw new Error(`${verb} is no work`);
  return busy.ms;
};

describe('a direction pressed half way', () => {
  test.each(Object.keys(WORKS) as Works[])('ends a %s: she moves within 100 ms and all that was put in is back', (verb) => {
    const r = rig();
    const before = whole(r.session.state);
    const ms = begin(r, verb);
    expect(whole(r.session.state)).not.toBe(before);
    r.until(ms / 2);
    expect(r.session.busy).toBe(true);
    // a quarter turn from the way she faces
    way = [-1, 0];
    const waited = framesToMove(r);
    expect(waited * FRAME).toBeLessThanOrEqual(100);
    // she is as quick off as from standing with nothing in her hands
    const idle = rig();
    way = [0, 0];
    idle.until(ms / 2);
    way = [-1, 0];
    expect(waited).toBe(framesToMove(idle));
    expect(whole(r.session.state)).toBe(before);
    expect(r.world.busyMs).toBe(0);
    r.until(ms);
    expect(r.heard.filter((e) => ['craft', 'item', 'miss', 'build', 'fire', 'restore', 'dress', 'xp'].includes(e))).toEqual([]);
  });

  test.each(Object.keys(WORKS) as Works[])('after a %s is done takes nothing back', (verb) => {
    const r = rig();
    const ms = begin(r, verb);
    const done = whole(r.session.state);
    r.until(ms + 20);
    way = [0, -1];
    r.frame();
    expect(whole(r.session.state)).toBe(done);
  });

  test('held since before the work, or pressed behind a window, does not end it; let go and pressed again it does', () => {
    const r = rig();
    way = [1, 0];
    begin(r, 'craft');
    r.until(300);
    blocking = true;
    way = [0, -1];
    r.until(100);
    blocking = false;
    r.until(100);
    expect(r.session.busy).toBe(true);
    way = [0, 0];
    r.frame();
    way = [0, -1];
    r.frame();
    expect(r.session.busy).toBe(false);
  });

  test('a half turn is as quick off as from standing', () => {
    const r = rig();
    begin(r, 'craft');
    r.until(300);
    const idle = rig();
    way = [0, -1];
    expect(framesToMove(r)).toBe(framesToMove(idle));
  });

  test('a wobble of a thumb already pushed is no press', () => {
    const r = rig();
    way = [0.9, 0.1];
    begin(r, 'craft');
    for (let i = 0; i < 20; i++) {
      way = [0.9, i % 2 ? 0.3 : -0.3];
      r.frame();
    }
    expect(r.session.busy).toBe(true);
  });
});

test('starting and stopping a craft wins nothing: the luck is the same each time, and is not shown before the work lands', () => {
  const once = rig();
  begin(once, 'craft');
  const got = ({ session: { state: { player: p } } }: ReturnType<typeof rig>) => ({ bag: p.bag, xp: p.xp, made: p.made, tries: p.tries, wear: p.wear, gold: p.gold });
  const fair = structuredClone(got(once));
  const r = rig();
  for (let i = 0; i < 20; i++) {
    const bag = { ...r.session.state.player.bag };
    begin(r, 'craft');
    expect(r.session.shown.player.bag).toEqual(bag);
    way = [0, 0];
    r.frame();
    way = [0, i % 2 ? 1 : -1];
    r.frame();
    expect(r.session.busy).toBe(false);
    r.session.pos = [...HER];
    r.session.state = { ...r.session.state, player: { ...r.session.state.player, at: [...HER] } };
    way = [0, 0];
    r.frame();
  }
  begin(r, 'craft');
  expect(got(r)).toEqual(fair);
});

test('a window that reads her state takes the work back first, so it never shows the luck of a craft she can still leave', () => {
  const r = rig();
  const before = whole(r.session.state);
  begin(r, 'craft');
  r.until(300);
  r.world.dropWork();
  expect(whole(r.session.state)).toBe(before);
  expect(r.session.busy).toBe(false);
  // a throw is no work: a window leaves it as it is
  r.session.state.player.bag['core/stone'] = 1;
  expect(r.session.act({ t: 'throw', at: [...HER], aim: [12, 9], kind: 'core/stone' } as Action).ok).toBe(true);
  r.world.dropWork();
  expect(r.session.busy).toBe(true);
});

test('a report of where she stands goes on under the work: a step still ends it, and what the world did to her stays', () => {
  const r = rig();
  const { log } = (r.session as unknown as { opening: { log: { a: Action }[] } }).opening;
  begin(r, 'craft');
  r.until(300);
  const bag = { ...r.session.state.player.bag };
  r.session.report(r.session.pos, true);
  const reported = r.session.tick;
  r.until(100);
  way = [-1, 0];
  r.frame();
  expect(r.session.busy).toBe(false);
  expect(r.session.state.player.bag).not.toEqual(bag);
  expect(r.session.state.tick).toBe(reported);
  // the log a sign-up replays holds the report and not the craft
  expect(log.map((e) => e.a.t)).toEqual(['start', 'move']);
});

test('a jump pressed during a craft and a direction 100 ms later: she is free, the work comes back, and the jump is played once, that way', async () => {
  const r = rig();
  const before = whole(r.session.state);
  begin(r, 'craft');
  r.until(700);
  const jumps: Action[] = [];
  const act = r.session.act.bind(r.session);
  r.session.act = (action: Action) => {
    if (action.t === 'jump') jumps.push(action);
    return act(action);
  };
  const world = Object.assign(r.world, { kept: new KeptPress(), playClip: () => false }) as unknown as {
    hop: unknown; keepPress(x: 'jump'): boolean; jump(): void; stepEndsWork(s: Session): void; hopFrame(s: Session, ms: number): number; walk(s: Session, ms: number): void; playKept(s: Session, ms: number): void; time: { now: number };
  };
  // the update's own order
  const frame = async () => {
    r.session.advance(17);
    world.time.now += FRAME;
    world.stepEndsWork(r.session);
    world.walk(r.session, world.hopFrame(r.session, FRAME));
    world.playKept(r.session, FRAME);
    await Promise.resolve();
    await Promise.resolve();
  };
  expect(world.keepPress('jump')).toBe(true);
  for (let i = 0; i < 6; i++) await frame();
  expect(jumps).toEqual([]);
  expect(r.session.busy).toBe(true);
  way = [-1, 0];
  await frame();
  expect(jumps).toEqual([{ t: 'jump', at: [HER[0] - 1, HER[1]] }]);
  expect(world.hop).not.toBeNull();
  expect(r.session.state.player.bag).toEqual((JSON.parse(before) as State).player.bag);
  for (let i = 0; i < 90; i++) await frame();
  expect(jumps).toHaveLength(1);
  expect(r.body.x).toBeLessThan((HER[0] - 1) * 64);
  expect(r.heard.filter((e) => ['craft', 'item', 'miss', 'xp'].includes(e))).toEqual([]);
});

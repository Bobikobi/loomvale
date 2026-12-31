/** Food on the fire (#2009, item 14): which try is food, how it ends, and what the camp's fire, its plume and the one hiss do meanwhile. */
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { type Bundle, type GameEvent, OWN_FIRE, campTile, craftChanceBp, drawBasisPoints } from '@game/kernel';
import { campAir } from '../src/air-core';
import { ambientOf } from '../src/ambient';
import { app } from '../src/app';
import { sound } from '../src/audio';
import { RICH } from '../src/config';
import { type Cook, cookEnd, cookOn, cookTold } from '../src/cooking';
import { FIRE_ANSWER_LOOK, cookingHiss, fireAnswer, newFireAnswer } from '../src/fire-answer';
import { newFireSmoke, stepFireSmoke } from '../src/fire-smoke';
import { finishSmokePuff } from '../src/painted-air';
import { Session } from '../src/session';
import { WorldScene } from '../src/scenes/world';
import { loadBundle } from '../../tools/test/helpers/world';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, { get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub, apply: () => stub });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, { get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub), has: () => true });
});
vi.mock('../src/painted-scale', () => ({ groundFit: () => 1, castFactor: new Map() }));

const CAMP = 'core/campfire';
const MASH = 'core/berry-mash';
/** a recipe over a new cook's level: the rules can lose it */
const STEW = 'core/herb-stew';
const LOOK = FIRE_ANSWER_LOOK;
const motion = RICH.motion;

let b: Bundle;
beforeAll(() => {
  b = loadBundle();
  app.bundle = b;
});
beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  RICH.motion = true;
  app.ui = { blocking: false } as typeof app.ui;
});
afterEach(() => {
  RICH.motion = motion;
  delete (app as Partial<typeof app>).ui;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('food on a fire', () => {
  test('is a recipe of the fire that gives food, on a camp fire that stands', () => {
    expect(cookOn(b, [CAMP], MASH, 10, 4010)).toEqual({ camp: CAMP, recipe: MASH, food: MASH, from: 10, until: 4010 });
    // a log split at the fire is no food, a blade is the workshop's, and with no fire there is nowhere to cook
    expect(b.recipes['core/split-log']!.station).toBe('fire');
    expect(cookOn(b, [CAMP], 'core/split-log', 0, 1000)).toBeUndefined();
    expect(cookOn(b, [CAMP, 'core/workbench'], 'core/stone-blade', 0, 1000)).toBeUndefined();
    expect(cookOn(b, ['core/workbench'], MASH, 0, 1000)).toBeUndefined();
    expect(cookOn(b, [CAMP], 'core/nothing', 0, 1000)).toBeUndefined();
  });

  test('is ready or lost once its time is up, as the rules told it, and broken off when the work ends before it', () => {
    const cook = (): Cook => ({ camp: CAMP, recipe: STEW, food: STEW, from: 0, until: 4000 });
    const told = (...events: GameEvent[]): Cook => {
      const c = cook();
      cookTold(c, events);
      return c;
    };
    expect(cookEnd(cook(), 0, true)).toBeUndefined();
    expect(cookEnd(cook(), 3999, true)).toBeUndefined();
    expect(cookEnd(told({ e: 'gain', item: STEW, qty: 1 }), 4000, false)).toBe('ready');
    expect(cookEnd(told({ e: 'miss', recipe: STEW }), 4000, false)).toBe('lost');
    // a fall in the middle ends the work at once
    expect(cookEnd(cook(), 1200, false)).toBe('off');
    // an online game that read its state again lost the news of it: no puff may say it went well
    expect(cookEnd(cook(), 4000, false)).toBe('off');
    expect(told({ e: 'gain', item: MASH, qty: 1 }, { e: 'miss', recipe: MASH }).told).toBeUndefined();
  });
});

describe('the fire’s answer to food', () => {
  const at = (rain: number, sinceCook: number, cooking = true) => {
    const a = newFireAnswer();
    fireAnswer(a, 1, 0, rain, Infinity, Infinity, Infinity, cooking ? sinceCook : undefined);
    return a;
  };

  test('jumps once, as a fed log does, and settles while the steam goes on', () => {
    const rest = at(0, Infinity, false);
    expect(at(0, 0).flare).toBe(0);
    const top = at(0, LOOK.feedRiseMs + 100);
    expect(top.flare).toBe(LOOK.cookJump);
    expect(top.steam).toBe(LOOK.cookSteam);
    expect(top.smokeAmount).toBeGreaterThan(rest.smokeAmount);
    const late = at(0, 3500);
    expect(late.flare).toBe(0);
    expect(late.steam).toBe(LOOK.cookSteam);
    // the flame itself stands as it did: only the jump moved it
    expect([late.flameHeight, late.flameWidth, late.flameLean, late.embers]).toEqual([rest.flameHeight, rest.flameWidth, rest.flameLean, rest.embers]);
  });

  test('a fire nobody cooks at answers as it did', () => {
    for (const rain of [0, 0.5, 1]) {
      const was = newFireAnswer();
      fireAnswer(was, 1, 0.3, rain, 700, Infinity);
      const now = newFireAnswer();
      fireAnswer(now, 1, 0.3, rain, 700, Infinity, Infinity, undefined);
      expect(now).toEqual(was);
    }
  });

  test('in rain it adds to the steam and the hiss up to the rain’s own ceiling, never past it', () => {
    const ceiling = at(1, Infinity, false);
    expect(ceiling.steam).toBe(1);
    expect(at(0.1, 3500).steam).toBeCloseTo(LOOK.cookSteam + 0.1, 10);
    for (const rain of [0, 0.3, 0.6, 1]) {
      const wet = at(rain, 3500);
      expect(wet.steam).toBeLessThanOrEqual(ceiling.steam);
      expect(wet.hiss).toBeLessThanOrEqual(LOOK.rainHiss);
      expect(wet.hiss).toBeCloseTo(cookingHiss(rain), 10);
      expect(cookingHiss(rain)).toBeGreaterThanOrEqual(at(rain, Infinity, false).hiss);
    }
    expect(at(1, 3500).steam).toBe(ceiling.steam);
    expect(cookingHiss(1)).toBe(ceiling.hiss);
    expect(cookingHiss(0)).toBeGreaterThan(0);
  });

  test('eases: a frame moves the steam and the plume by a small step', () => {
    const a = at(0, Infinity, false);
    fireAnswer(a, 1, 0, 0, Infinity, 16, Infinity, 16);
    expect(a.steam).toBeGreaterThan(0);
    expect(a.steam).toBeLessThan(0.05);
  });

  test('the last puff uses a wisp in the existing plume and reads pale or dark', () => {
    const shades = (['ready', 'lost'] as const).map((result) => {
      const plume = newFireSmoke(() => 0.5, true);
      stepFireSmoke(plume, 1000, 8);
      const slots = plume.wisps.slice();
      finishSmokePuff(plume, 1000, result);
      expect(plume.wisps).toEqual(slots);
      const puff = plume.wisps.find((wisp) => wisp.at === 1000)!;
      expect(puff.forked).toBe(true);
      stepFireSmoke(plume, 1300, 8);
      expect(puff.alpha).toBeGreaterThan(0);
      return puff.tone;
    });
    expect(shades[0]).toBeGreaterThan(shades[1]!);
  });
});

/** A player at the built camp fire with food in the bag, in the real rules, and the scene's fire over them. */
function camp(rain = 0) {
  const s = Session.fresh(b);
  expect(s.act({ t: 'start', starter: 'core/forager', name: 'Tess' }).ok).toBe(true);
  const [x, y] = campTile(b, 'fire')!;
  const p = s.state.player;
  p.camp = [CAMP];
  p.bag = { 'core/berry': 12, 'core/herb': 12, 'core/mushroom': 12 };
  p.recipes = [MASH, STEW];
  // beside the fire: the tile under it is no place to stand
  p.at = [x + 1, y];
  s.pos = [x + 1, y];
  const pv = {
    x: 32, y: 32, scaleX: 1, scaleY: 1, visible: true,
    setScale(w: number, h = w) { this.scaleX = w; this.scaleY = h; return this; },
    setRotation() { return this; },
    setTintMode() { return this; },
    setTint() { return this; },
  };
  const air = { sources: campAir(CAMP, 32, 32, ambientOf(RICH)), answer: newFireAnswer(), answerAt: -Infinity };
  air.sources[0].fireSmoke = newFireSmoke(() => 0.5, true);
  const world = Object.assign(Object.create(WorldScene.prototype), {
    session: s, b, fireAnswers: true, rainOnFires: () => rain, windAtFire: () => 0,
    fires: new Map(), campLit: new Set([CAMP]), campFireAir: new Map([[CAMP, air]]), ringFires: new Map([[CAMP, { spr: { x: 32, y: 32 }, pv, phase: 0, fit: 1 }]]), embers: new Map(),
    textures: { exists: () => false, createCanvas: () => null }, effects: { scale: 1 }, player: { x: (x + 1.5) * 16, y: (y + 1) * 16 }, hearThreats: () => undefined, crackleGain: () => 1, time: { now: 0 },
    cameras: { main: { worldView: { x: 0, y: 0, right: 64, bottom: 64 } } },
  });
  s.on('busy', ({ recipe }) => world.startCook(s, recipe));
  s.on('events', (events: GameEvent[]) => world.cook && cookTold(world.cook, events));
  /** frames of 16 ms, as `update` runs them; `seen` reads each */
  const run = (ms: number, seen?: () => void) => {
    for (let t = 0; t < ms; t += 16) {
      s.advance(16);
      if (world.cook) world.cookFrame(world.cook, s);
      if (RICH.motion) world.answerFires(s.tick, s.tick);
      seen?.();
    }
  };
  const smoke = () => world.airSources()[0]!;
  const cook = (recipe: string) => {
    const res = s.act({ t: 'craft', recipe, at: s.pos });
    if (!res.ok) throw new Error(res.error);
    return res.events;
  };
  return { s, world, run, smoke, cook, pv, air };
}

describe('the scene’s camp fire', () => {
  test('jumps, thickens and hisses while it cooks, gives a last pale puff, and is as it was', () => {
    const sfx = vi.spyOn(sound, 'sfx').mockImplementation(() => undefined);
    const hiss = vi.spyOn(sound, 'hiss').mockImplementation(() => undefined);
    const { s, world, run, smoke, cook, pv } = camp();
    run(800);
    const cap = smoke().rate.cap;
    const every = smoke().rate.every;
    expect([smoke().steam, smoke().gain]).toEqual([0, 1]);
    world.hearPlace(s);
    expect(hiss).toHaveBeenLastCalledWith(0, expect.any(Number));
    const rest = pv.scaleY;

    cook(MASH);
    let top = 0;
    run(2000, () => (top = Math.max(top, pv.scaleY)));
    // the breath is 4% of the height either way
    expect(top / rest).toBeGreaterThan((1 + LOOK.feedHeight * LOOK.cookJump) * 0.9);
    expect(smoke().steam).toBe(LOOK.cookSteam);
    expect(smoke().fireSmoke!.rain).toBe(LOOK.cookSteam);
    expect([smoke().rate.every, smoke().rate.cap]).toEqual([every, cap]);
    expect(smoke().smokePuff).toBeUndefined();
    world.hearPlace(s);
    expect(hiss.mock.lastCall![0]).toBeCloseTo(cookingHiss(0), 9);

    run(2100);
    expect(s.busy).toBe(false);
    expect(s.state.player.bag['core/berry-mash']).toBe(1);
    expect(world.cook).toBeUndefined();
    expect(smoke().smokePuff).toEqual('ready');
    world.hearPlace(s);
    expect(hiss).toHaveBeenLastCalledWith(0, expect.any(Number));
    run(800);
    expect([smoke().steam, smoke().gain, smoke().rate.every, smoke().rate.cap]).toEqual([0, 1, every, cap]);
    expect(pv.scaleY / rest).toBeCloseTo(1, 0);
    expect(sfx).not.toHaveBeenCalled();
  });

  test('broken off, the steam eases off and no puff goes up; cooked again at once, it jumps again and gives one', () => {
    const { s, world, run, smoke, cook, air } = camp();
    run(200);
    cook(MASH);
    run(1500);
    expect(s.cancelWork()).toBe(true);
    run(16);
    expect(world.cook).toBeUndefined();
    expect(smoke().smokePuff).toBeUndefined();
    const left = smoke().steam;
    expect(left).toBeGreaterThan(0);
    cook(MASH);
    let low = 1;
    let top = 0;
    run(1000, () => { low = Math.min(low, air.answer.steam); top = Math.max(top, air.answer.flare); });
    expect(low).toBeGreaterThanOrEqual(left);
    expect(top).toBe(LOOK.cookJump);
    run(3100);
    expect(smoke().smokePuff).toEqual('ready');
  });

  test('a try the rules lose ends in dark puffs, and the next good one in pale ones', () => {
    const { s, run, smoke, cook } = camp();
    run(200);
    const chance = craftChanceBp(b, s.state, STEW);
    expect(chance).toBeLessThan(10_000);
    const loses = (n: number) => drawBasisPoints(s.state.seed, `craft:${STEW}`, n) >= chance;
    for (const lost of [true, false]) {
      let n = 0;
      while (loses(n) !== lost) n++;
      const p = s.state.player;
      p.tries[STEW] = n;
      // one dish already teaches her enough to lose none
      p.xp = {};
      expect(cook(STEW).some((e) => e.e === 'miss')).toBe(lost);
      run(b.recipes[STEW]!.active_ms + 100);
      expect(smoke().smokePuff).toEqual(lost ? 'lost' : 'ready');
    }
  });

  test('in a heavy rain it steams no more than the rain’s own ceiling, and there is one hiss', () => {
    const sfx = vi.spyOn(sound, 'sfx').mockImplementation(() => undefined);
    const hiss = vi.spyOn(sound, 'hiss').mockImplementation(() => undefined);
    const { s, world, run, smoke, cook } = camp(1);
    run(800);
    expect(smoke().steam).toBe(1);
    world.hearPlace(s);
    const rainHiss = hiss.mock.lastCall!;
    expect(rainHiss[0]).toBeGreaterThan(0);
    expect(rainHiss).toHaveLength(2);
    cook(MASH);
    run(1500);
    expect(smoke().steam).toBe(1);
    hiss.mockClear();
    world.hearPlace(s);
    expect(hiss).toHaveBeenCalledTimes(1);
    expect(hiss).toHaveBeenLastCalledWith(rainHiss[0], rainHiss[1], true);
    expect(sfx).not.toHaveBeenCalled();
  });

  test('beside a fire the rain is heard on, no sizzle goes on top and the hiss stays one, at the ceiling', () => {
    const sfx = vi.spyOn(sound, 'sfx').mockImplementation(() => undefined);
    const hiss = vi.spyOn(sound, 'hiss').mockImplementation(() => undefined);
    const { s, world, cook } = camp(1);
    const wet = newFireAnswer();
    fireAnswer(wet, 1, 0, 1, Infinity, Infinity);
    const own = { at: [s.pos[0] + 1, s.pos[1]], lit: s.tick - 1000, until: s.tick + 1e8, log: 100000 };
    s.state.player.own = own as typeof s.state.player.own;
    world.fires.set(OWN_FIRE, { stage: 'full', answer: wet });
    world.hearPlace(s);
    expect(hiss.mock.lastCall![0]).toBeCloseTo(LOOK.rainHiss, 1);
    cook(MASH);
    expect(sfx).not.toHaveBeenCalled();
    world.hearPlace(s);
    expect(hiss.mock.lastCall![0]).toBeLessThanOrEqual(LOOK.rainHiss);
  });

  test('a window holds it, and then it goes on from where it stood; with motion reduced it is heard and nothing moves', () => {
    const hiss = vi.spyOn(sound, 'hiss').mockImplementation(() => undefined);
    const { s, world, run, cook, air } = camp();
    run(200);
    cook(MASH);
    run(160);
    const steam = air.answer.steam;
    expect(steam).toBeLessThan(LOOK.cookSteam);
    s.pause();
    app.ui = { blocking: true } as typeof app.ui;
    run(3000);
    world.hearPlace(s);
    expect(hiss).toHaveBeenLastCalledWith(0, expect.any(Number));
    s.resume();
    app.ui = { blocking: false } as typeof app.ui;
    run(16);
    expect(air.answer.steam).toBeLessThan(steam + 0.05);
    expect(world.cook).toBeDefined();

    RICH.motion = false;
    world.hearPlace(s);
    expect(hiss.mock.lastCall![0]).toBeCloseTo(cookingHiss(0), 9);
    expect(world.airSources()).toEqual([]);
  });
});

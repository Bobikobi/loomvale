import { OWN_FIRE } from '@game/kernel';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { campAir, type AirSource } from '../src/air-core';
import { ambientOf } from '../src/ambient';
import { app } from '../src/app';
import { nightAt } from '../src/light';
import { RICH, T } from '../src/config';
import { FIRE_ANSWER_LOOK, fireAnswer, hissOf, newFireAnswer } from '../src/fire-answer';
import { fireSpot, type FireStage } from '../src/fires';
import { PaintedMount } from '../src/painted';
import { LyingTorches } from '../src/scenes/lying-torches';
import { WorldScene } from '../src/scenes/world';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, { get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub, apply: () => stub });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, { get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub), has: () => true });
});
vi.mock('../src/painted-scale', () => ({ groundFit: () => 1, castFactor: new Map() }));

function at(stage: FireStage, wind = 0, rain = 0, sinceFeed = Infinity) {
  const answer = newFireAnswer();
  fireAnswer(answer, stage, wind, rain, sinceFeed, Infinity);
  return answer;
}

describe('the visible fire’s answer', () => {
  it('shows four decreasing stages and dwindles to a glow in the last embers', () => {
    const full = at('full');
    const steady = at('steady');
    const low = at('low');
    const embers = at('embers');
    expect(full.flameHeight).toBeGreaterThan(steady.flameHeight);
    expect(steady.flameHeight).toBeGreaterThan(low.flameHeight);
    expect(low.flameHeight).toBeGreaterThan(embers.flameHeight);
    expect(embers.flameHeight).toBeGreaterThan(0);
    for (const burning of [full, steady, low]) {
      expect(burning.smokeAmount).toBeGreaterThan(0);
      expect(burning.embers).toBeGreaterThan(0);
      expect(burning.lightStrength).toBeGreaterThan(0);
    }
    expect(embers.smokeAmount).toBe(0);
    expect(embers.embers).toBe(0);
    expect(embers.lightStrength).toBeGreaterThan(0);
  });

  it('leans smoke and flame together, in either direction, within the strong wind limit', () => {
    const calm = at('full');
    const east = at('full', 1);
    const west = at('full', -1);
    expect(calm.flameLean).toBe(0);
    expect(calm.smokeLean).toBe(0);
    expect(east.flameLean).toBeGreaterThan(0);
    expect(east.smokeLean).toBeGreaterThan(0);
    expect(west.flameLean).toBe(-east.flameLean);
    expect(west.smokeLean).toBe(-east.smokeLean);
    expect(at('full', 2)).toEqual(east);
  });

  it('shortens the flame and turns the plume to steam as dry gives way to light and heavy rain', () => {
    const dry = at('steady');
    const light = at('steady', 0, 0.25);
    const heavy = at('steady', 0, 1);
    expect(dry.steam).toBe(0);
    expect(light.steam).toBeGreaterThan(0);
    expect(heavy.steam).toBeGreaterThan(light.steam);
    for (const field of ['flameHeight', 'flameWidth', 'smokeAmount', 'embers', 'lightStrength'] as const) {
      expect(light[field]).toBeLessThan(dry[field]);
      expect(heavy[field]).toBeLessThan(light[field]);
    }
    expect(at('steady', 0, 1.5)).toEqual(heavy);
  });

  it('begins at the dry look on the feed tick, flares for a few seconds, and settles back to it', () => {
    const normal = at('full');
    const justFed = at('full', 0, 0, 0);
    const rising = at('full', 0, 0, 75);
    const peak = at('full', 0, 0, 400);
    const fading = at('full', 0, 0, 1800);
    expect(justFed).toEqual(normal);
    expect(normal.flare).toBe(0);
    // the flame itself does not move on the answer: the flare is its own envelope, which the scene lays on the size
    expect(peak.flameHeight).toBe(normal.flameHeight);
    expect(peak.flare).toBe(1);
    expect(rising.flare).toBeGreaterThan(0);
    expect(rising.flare).toBeLessThan(1);
    expect(fading.flare).toBeGreaterThan(0);
    expect(fading.flare).toBeLessThan(1);
    for (const field of ['smokeAmount', 'embers', 'lightStrength'] as const) {
      expect(peak[field]).toBeGreaterThan(fading[field]);
      expect(fading[field]).toBeGreaterThan(normal[field]);
    }
    // 150 ms up, 600 ms held, 2.2 s settling: still flaring at 2.5 s, settled by 3 s
    expect(at('full', 0, 0, 2500).flare).toBeGreaterThan(0);
    expect(at('full', 0, 0, 3000)).toEqual(normal);
  });

  it('gives the trial numbers: a log makes the flame 60% taller and 25% wider, a full gust leans it 0.42 rad, a heavy rain takes 38% of its height and 12% of its width', () => {
    const look = FIRE_ANSWER_LOOK;
    expect([look.feedHeight, look.feedWidth, look.flameLean, look.rainHeight, look.rainWidth]).toEqual([0.6, 0.25, 0.42, 0.38, 0.12]);
    expect([look.feedRiseMs, look.feedHoldMs, look.feedFallMs]).toEqual([150, 600, 2200]);
    expect(at('full', 1).flameLean).toBeCloseTo(0.42, 10);
    const wet = at('full', 0, 1);
    expect(wet.flameHeight).toBeCloseTo(1 - 0.38, 10);
    expect(wet.flameWidth).toBeCloseTo(1 - 0.12, 10);
  });

  it('hisses in a heavy rain, at 0.25 x the steam, and not in a light one or a dry spell', () => {
    expect(at('full').hiss).toBe(0);
    expect(at('full', 0, 0.4).hiss).toBe(0);
    const heavy = at('full', 0, 1);
    expect(heavy.hiss).toBeCloseTo(0.25 * heavy.steam, 10);
    expect(heavy.hiss).toBeGreaterThan(0);
    expect(at('embers', 0, 1).hiss).toBe(0);
  });

  it('zeros every field when a fire goes out, including in rain and just after a log', () => {
    const answer = at('full', 1, 1, 200);
    fireAnswer(answer, 'out', 1, 1, 201, 1);
    expect(answer).toEqual(newFireAnswer());
  });

  it('keeps the weather’s share of the height when a fire burns down a stage, so the flame does not flare as it dims', () => {
    const share = (a: ReturnType<typeof at>, stage: FireStage) => a.flameHeight / FIRE_ANSWER_LOOK.height[stage];
    for (const [from, to] of [['steady', 'low'], ['low', 'embers'], ['full', 'steady']] as const) {
      const answer = at(from, 0, 1);
      const before = share(answer, from);
      fireAnswer(answer, to, 0, 1, Infinity, 16);
      expect(share(answer, to)).toBeCloseTo(before, 1);
      expect(share(answer, to)).toBeLessThanOrEqual(before + 1e-9);
    }
  });

  it('limits a one-ms step to 0.003 in relative units and radians, and 0.03 world px/s in smoke drift', () => {
    const answer = at('full', -1);
    for (let tick = 0; tick < 5000; tick++) {
      const before = { ...answer };
      const fed = tick >= 750 ? tick - 750 : tick;
      fireAnswer(answer, 'full', tick < 500 ? 1 : -1, tick < 1000 ? 1 : 0, fed, 1);
      for (const field of Object.keys(answer).filter((key) => key !== 'stage') as Exclude<keyof typeof answer, 'stage'>[]) {
        // the flare is the feed's own smooth envelope, not an eased reading: it may move by 1.5/150 a millisecond, the steepest of the smooth ramp
        expect(Math.abs(answer[field] - before[field])).toBeLessThanOrEqual(field === 'smokeLean' ? 0.03 : field === 'flare' ? 1.5 / 150 + 1e-9 : 0.003);
      }
    }
    expect(answer).toEqual(at('full', -1));
  });
});

const hearth = 'test/hearth';
const initialMotion = RICH.motion;
const initialMotionFull = RICH.motionFull;
afterEach(() => {
  RICH.motion = initialMotion;
  RICH.motionFull = initialMotionFull;
  delete app.painted;
  delete (app as Partial<typeof app>).ui;
});

function image(x: number, y: number, key: string) {
  return {
    x, y, texture: { key }, scaleX: 1, scaleY: 1, rotation: 0, alpha: 1, visible: true, active: true,
    getData() { return undefined; },
    setOrigin() { return this; },
    setDepth() { return this; },
    setBlendMode() { return this; },
    setPosition(x: number, y: number) { this.x = x; this.y = y; return this; },
    setScale(x: number, y = x) { this.scaleX = x; this.scaleY = y; return this; },
    setRotation(rotation: number) { this.rotation = rotation; return this; },
    setAlpha(alpha: number) { this.alpha = Math.min(1, alpha); return this; },
    setVisible(visible: boolean) { this.visible = visible; return this; },
    setTint() { return this; },
    clearTint() { return this; },
  };
}

function scene() {
  RICH.motion = true;
  const spr = image(32, 32, 'hearth');
  const ui = { blocking: false };
  app.ui = ui as typeof app.ui;
  const state = { tick: 100, player: { own: null, quests: {}, fires: { [hearth]: { lit: 0, until: 1000 } } } };
  const session = { state, tick: 600 };
  const world = Object.assign(Object.create(WorldScene.prototype), {
    session, fireAnswers: true, night: 1, rainNow: 0, rainHeard: -1, windAtFire: () => 0,
    b: { params: { fire: { log_ms: 1000, warn_min: 0, safe_tiles: 1 }, day_length_ms: 144000 }, sprites: {} },
    add: { image, particles(x: number, y: number, key: string, config: { alpha?: unknown }) { return { ...image(x, y, key), config }; } },
    cycles: [], campArt: new Map(), campFireAir: new Map(), campLit: [], lampPosts: [], fireSide: [], glintSpots: [],
    light: { add: () => ({}) },
    has: () => false, fireCasts: () => false, falling: true, burst: vi.fn(),
    time: { now: 0 }, effects: { has: () => false },
    cameras: { main: { worldView: { x: 0, y: 0, right: 64, bottom: 64 } } },
  });
  const fire = world.fireAtTile(spr, spr.texture.key, 32, hearth);
  world.fires = new Map([[hearth, fire]]);
  world.refreshFires(session);
  return { world, fire, session, ui };
}

describe('the scene’s fire response', () => {
  it.each([
    ['kindle delivered after another step', OWN_FIRE, 1300, 700, false],
    ['log into an existing burn in the same tick', hearth, 2500, 500, true],
  ] as const)('%s', (_case, id, until, tick, fed) => {
    const { world, fire, session } = scene();
    session.state.tick = tick;
    if (id === OWN_FIRE) {
      world.ensureOwnFire = () => fire;
      world.fires.set(OWN_FIRE, fire);
      Object.assign(session.state.player, { own: { at: [1, 2], lit: 500, until, log: 800 } });
    } else session.state.player.fires[hearth] = { lit: 500, until };
    session.tick = 800;
    world.celebrate([{ e: 'fire', id, until }]);
    expect(fire.fedAt).toBe(fed ? session.tick : -Infinity);
  });

  it('asks the pool to light a map fire by its own sprite from 16:30 to 07:30, the hours its light falls', () => {
    const { world, fire, session } = scene();
    const asked = (world.fireCasts = vi.fn(() => false));
    for (const [minute, lit] of [[720, false], [989, false], [990, true], [1110, true], [1350, true], [449, true], [450, false]] as const) {
      session.tick = (minute * 100 + 72000) % 144000;
      world.night = nightAt(minute);
      world.refreshFires(session);
      expect(asked, `at ${minute}`).toHaveBeenLastCalledWith(fire.spr, lit);
    }
  });

  it('keeps an online relight quiet when only the client frame clock has advanced', () => {
    const { world, fire, session } = scene();
    session.state.tick = 500;
    session.state.player.fires[hearth] = { lit: 500, until: 1500 };
    session.tick = 800;
    world.celebrate([{ e: 'fire', id: hearth, until: 1500 }]);
    expect(fire.fedAt).toBe(-Infinity);
  });

  it('takes the rain from the drops on the painted page, and from the day where none are drawn', () => {
    const { world, session, fire } = scene();
    world.rainNow = 1;
    expect(world.rainOnFires()).toBe(1);
    const hold = new Set<string>();
    app.painted = Object.assign(Object.create(PaintedMount.prototype), { baseMode: true, hold, world: { children: { list: [fire.flame] } } });
    // the day has turned to rain and the first drop is not drawn yet, then the drops come up: the hiss waits for them
    world.rainHeard = -1;
    expect(world.rainOnFires()).toBe(0);
    world.refreshFires(session);
    const steam = FIRE_ANSWER_LOOK.steam[fire.stage as FireStage];
    expect(steam).toBeGreaterThan(FIRE_ANSWER_LOOK.rainHissFrom);
    world.rainHeard = 0.3;
    for (let tick = 600; tick < 1800; tick += 16) world.answerFires(tick, tick);
    expect(fire.answer.steam).toBeCloseTo(0.3 * steam);
    expect(fire.answer.hiss).toBe(0);
    world.rainHeard = 1;
    for (let tick = 1800; tick < 3000; tick += 16) world.answerFires(tick, tick);
    expect(fire.answer.hiss).toBeCloseTo(hissOf(steam));
    expect(fire.answer.hiss).toBeGreaterThan(0);
    hold.add('air');
    world.rainHeard = -1;
    expect(world.rainOnFires()).toBe(1);
  });

  it('keeps the painted low tongue visible and eases it and the steam through rain and back at night', () => {
    const { world, fire, session } = scene();
    const mount = Object.assign(Object.create(PaintedMount.prototype), { baseMode: true, hold: new Set(), world: { children: { list: [fire.flame] } } });
    app.painted = mount;
    world.pool = {};
    world.refreshFires(session);
    mount.hideAir();
    expect(fire.flame.visible).toBe(true);
    world.answerFires(600, 600);
    const dry = fire.flame.scaleY;
    world.rainNow = world.rainHeard = 1;
    world.windAtFire = () => 1;
    world.answerFires(616, 600);
    const first = fire.flame.scaleY;
    for (let tick = 632; tick < 1200; tick += 16) world.answerFires(tick, 600);
    expect(first).toBeLessThan(dry);
    expect(fire.flame.scaleY).toBeLessThan(first);
    expect(fire.flame.rotation).toBeGreaterThan(0);
    expect(world.airSources()[0].steam).toBeGreaterThan(0);
    world.rainNow = world.rainHeard = 0;
    world.windAtFire = () => 0;
    for (let tick = 1200; tick <= 1800; tick += 16) world.answerFires(tick, 600);
    expect(fire.flame.scaleY).toBeCloseTo(dry);
    expect(fire.flame.rotation).toBe(0);
    expect(world.airSources()[0].steam).toBe(0);

    fire.stage = 'full';
    fire.pv = image(32, 32, 'fx-pvfx-campfire').setScale(1.25);
    world.effects.scale = 1;
    world.rainNow = world.rainHeard = 1;
    world.windAtFire = () => 1;
    world.answerFires(2000, 600);
    // at night over the pool too: the answer is a transform of the loop (FlameOver keys its cut to the unanswered frame, flamesOverIn undoes it), so the loop bends from
    // its logs (the bands above them move, the one on the logs never does, and nothing is turned) and grows lower and narrower in rain, whatever the hour
    expect(fire.pv.rotation).toBe(0);
    expect(fire.bendShifts[0]).toBeGreaterThan(0);
    expect(fire.bendShifts.at(-1)).toBe(0);
    expect(fire.pv.scaleY).toBeLessThan(fire.pv.scaleX);
  });

  it('answers wind and rain on the camp fire only: a torch lying beside it keeps its flame and its light', () => {
    const { world, fire } = scene();
    const pieces: ReturnType<typeof image>[] = [];
    const add = (x: number, y: number, key: string) => {
      const o = Object.assign(image(x, y, key), {
        width: 128, height: 128, angle: 0, frame: 0 as number, setData() { return this; }, on() { return this; }, once() { return this; }, setCrop() { return this; }, destroy() {},
        setAngle(angle: number) { this.angle = angle; return this; }, setFrame(frame: number) { this.frame = frame; return this; },
      });
      pieces.push(o);
      return o;
    };
    const light = { on: true };
    const state = { player: { race: 'core/human', torches: [{ id: 'torch@600', item: 'core/torch', at: [2, 1], lit: 600, until: 100_600 }] } };
    const torches = new LyingTorches({ textures: { exists: () => true }, add: { image: add, sprite: add, ellipse: (x: number, y: number) => add(x, y, 'shadow') } } as never, 1, { add: (l: object) => Object.assign(light, l) } as never, false);
    world.lyingTorches = torches;
    // the frame's own order: the torches, then the fires' answers, at one drawing time so the flame's loop stands still
    const frame = (tick: number) => { torches.frame(state as never, tick, 600, 5, () => true); world.answerFires(tick, 600); };
    const look = () => JSON.stringify([pieces, light, torches.poolLights()]);
    frame(600);
    // the stick, its flame and its shadow
    expect(pieces).toHaveLength(3);
    const dry = look();
    const calm = fire.flame.scaleY;
    world.rainNow = 1;
    world.windAtFire = () => 1;
    for (let tick = 616; tick < 1000; tick += 16) frame(tick);
    expect(fire.flame.scaleY).toBeLessThan(calm);
    expect(fire.flame.rotation).toBeGreaterThan(0);
    expect(look()).toBe(dry);
  });

  it('a torch lit at a fed fire gives the fire no flare of its own', () => {
    const { world, fire, session } = scene();
    session.state.player.fires[hearth] = { lit: 0, until: 2500 };
    world.celebrate([{ e: 'fire', id: hearth, until: 2500 }]);
    const fed = fire.fedAt;
    expect(fed).toBe(session.tick);
    session.tick += 5000;
    world.celebrate([{ e: 'torch_lit', item: 'core/torch' }]);
    expect(fire.fedAt).toBe(fed);
  });

  it('lets a painted fire that leaves the low stage stand upright again', () => {
    const { world, fire, session } = scene();
    app.painted = Object.assign(Object.create(PaintedMount.prototype), { baseMode: true, hold: new Set(), world: { children: { list: [fire.flame] } } });
    world.pool = {};
    world.refreshFires(session);
    world.rainNow = world.rainHeard = 1;
    world.windAtFire = () => 1;
    for (let tick = 600; tick < 1200; tick += 16) world.answerFires(tick, 600);
    expect(fire.flame.rotation).toBeGreaterThan(0);
    session.state.player.fires[hearth] = { lit: 0, until: 100000 };
    world.refreshFires(session);
    expect(fire.stage).not.toBe('low');
    expect(fire.flame.rotation).toBe(0);
  });

  it('keeps the painted source heights relative to the ring when a kindled fire moves', () => {
    const { world, fire, session } = scene();
    const tile = [1, 2] as const;
    const at = fireSpot(tile, T);
    world.fires = new Map([[OWN_FIRE, fire]]);
    Object.assign(session.state.player, { own: { at: tile, lit: 0, until: 1000, log: 1000 } });
    // The source factory owns the smoke's offset, including when the kit changes size.
    fire.air[0].y += 0.5;
    const offsets = fire.air.map((source: { ground: number; y: number }) => source.ground - source.y);
    world.ensureOwnFire(session);
    world.ensureOwnFire(session);
    expect(world.airSources().map((source: { ground: number; y: number }) => [source.ground, source.y]))
      .toEqual(offsets.map((offset: number) => [at.bottom, at.bottom - offset]));
  });

  it('updates the painted fire particle caps when the graphics preset changes', () => {
    RICH.motionFull = true;
    const { world } = scene();
    world.campLit = ['test/camp'];
    world.campFireAir.set('test/camp', { sources: campAir('test/camp', 32, 32, ambientOf(RICH)) });
    const high: AirSource[] = world.airSources();
    expect(high.map(source => source.rate.cap)).toEqual([6, 8, 0, 4, 12]);
    RICH.motionFull = false;
    const medium: AirSource[] = world.airSources();
    expect(medium.map(source => source.rate.cap)).toEqual([3, 4, 0, 2, 6]);
    medium.forEach((source, i) => expect(source).toBe(high[i]));
  });

  it('does not compound height between the tongue animator’s pad and the air source pad', () => {
    const { world, fire } = scene();
    fire.spr.x = 100;
    world.rainNow = world.rainHeard = 1;
    world.answerFires(600, 600);
    const height = fire.flame.scaleY;
    world.answerFires(616, 600);
    expect(fire.flame.scaleY).toBe(height);
  });

  it('brightens fading classic smoke and embers within the alpha limit', () => {
    const { world, fire } = scene();
    const puff = fire.smoke;
    const spark = fire.sparks;
    const alpha = () => (puff.config.alpha.onUpdate?.(null, 'alpha', 0.5) ?? puff.config.alpha.values[1]) * puff.alpha;
    world.answerFires(600, 600);
    const dry = alpha();
    fire.fedAt = 600;
    world.answerFires(800, 800);
    expect(alpha()).toBeGreaterThan(dry);
    expect(alpha()).toBeLessThanOrEqual(1);
    expect(spark.config.alpha.onUpdate(null, 'alpha', 0.5)).toBeGreaterThan(0.5);
    expect(spark.config.alpha.onEmit()).toBeLessThanOrEqual(1);
  });

  it.each(['room', 'window'])('samples current weather without a late flare on return from a %s', (place) => {
    const { world, fire, ui } = scene();
    world.answerFires(600, 600);
    fire.fedAt = 600;
    world.answerFires(800, 800);
    expect(fire.answer.flare).toBeGreaterThan(0);
    if (place === 'room') world.room = {};
    else ui.blocking = true;
    world.rainNow = world.rainHeard = 1;
    world.windAtFire = () => -1;
    world.answerFires(800, 820);
    world.room = undefined;
    ui.blocking = false;
    world.answerFires(816, 836);
    expect(fire.answer).toEqual(at('low', -1, 1));
    expect(fire.fedAt).toBe(-Infinity);
  });

  it('clears an extinguished fire and its air even outside the view', () => {
    const { world, fire, session } = scene();
    fire.fedAt = 400;
    world.answerFires(600, 600);
    expect(fire.answer.smokeAmount).toBeGreaterThan(0);
    fire.spr.x = 1000;
    session.tick = 1000;
    world.refreshFires(session);
    expect(fire.answer).toEqual(newFireAnswer());
    expect(fire.fedAt).toBe(-Infinity);
    fire.spr.x = 32;
    expect(world.airSources().slice(0, 2).map((source: { emitting: boolean; gain: number }) => [source.emitting, source.gain])).toEqual([[false, 0], [false, 0]]);
  });
});

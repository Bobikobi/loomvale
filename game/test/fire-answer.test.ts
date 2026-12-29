import { OWN_FIRE, campTile, newState } from '@game/kernel';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { campAir, WIND_DRIFT, type AirSource } from '../src/air-core';
import { ambientOf } from '../src/ambient';
import { app } from '../src/app';
import { NIGHT_LAYERS, nightAt } from '../src/light';
import { RICH, T } from '../src/config';
import { PaintedAir } from '../src/painted-air';
import { FIRE_ANSWER_LOOK, fireAnswer, hissOf, newFireAnswer, newSmokeThread, smokeThreadCount, smokeThreadInk, smokeThreadPiece, smokeThreadSpans, smokeThreadTexel, stepSmokeThread } from '../src/fire-answer';
import { FIRE_STAGE_LOOK, FIRE_STAGE_RISE_MS, newFireRise, setFireStage, stepFireRise } from '../src/fire-rise';
import { CAMPFIRE_SPLIT, EFFECTS, frameAt } from '../src/effects';
import { fireSpot, type FireStage } from '../src/fires';
import { PaintedMount } from '../src/painted';
import { sound } from '../src/audio';
import { WorldScene } from '../src/scenes/world';
import { DISTANCES } from '../src/audio/distance';
import { soundscape } from '../src/soundscape';
import { loadBundle } from '../../tools/test/helpers/world';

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
    expect(embers.smokeAmount).toBeGreaterThan(0);
    expect(embers.smokeAmount).toBeLessThan(low.smokeAmount);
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

  it('zeros every field when a fire is out without a cooling time', () => {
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
    depth: 0, tint: undefined as number | undefined, frame: { name: '0' },
    setDepth(depth: number) { this.depth = depth; return this; },
    setCrop() { return this; },
    setLighting() { return this; },
    setFrame(frame: number) { this.frame.name = String(frame); return this; },
    setTexture(key: string) { this.texture.key = key; return this; },
    setData() { return this; },
    setBlendMode() { return this; },
    setPosition(x: number, y: number) { this.x = x; this.y = y; return this; },
    setDisplaySize() { return this; },
    setActive(active: boolean) { this.active = active; return this; },
    setScale(x: number, y = x) { this.scaleX = x; this.scaleY = y; return this; },
    setRotation(rotation: number) { this.rotation = rotation; return this; },
    setAlpha(alpha: number) { this.alpha = Math.min(1, alpha); return this; },
    setVisible(visible: boolean) { this.visible = visible; return this; },
    get displayHeight() { return 0; },
    get isTinted() { return this.tint !== undefined; },
    setTint(tint: number) { this.tint = tint; return this; },
    destroy() { this.visible = false; },
    clearTint() { this.tint = undefined; return this; },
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
    session, fireAnswers: true, risingFires: new Set(), campRises: new Map(), night: 1, rainNow: 0, rainHeard: -1, windAtFire: () => 0,
    b: { params: { fire: { log_ms: 1000, warn_min: 0, safe_tiles: 1 }, day_length_ms: 144000 }, sprites: {} },
    textures: { exists: () => true },
    add: {
      image,
      particles(x: number, y: number, key: string, config: { alpha?: unknown; maxAliveParticles?: number }) {
        return { ...image(x, y, key), config, maxAliveParticles: config.maxAliveParticles, getAliveParticleCount: () => 0, killAll() {}, emitParticle() {} };
      },
    },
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

function paintedFire() {
  const rig = scene();
  const { world, fire, session } = rig;
  const list = [fire.flame];
  app.painted = Object.assign(Object.create(PaintedMount.prototype), { baseMode: true, hold: new Set(), world: { children: { list } } });
  world.pool = {};
  world.effects = {
    has: () => true, scale: 0.25,
    campfireSheet: (cold: boolean) => cold ? `${EFFECTS.campfire.texture}-cold` : EFFECTS.campfire.texture,
    make: vi.fn((_id: string, x: number, y: number) => {
      const sprite = image(x, y, EFFECTS.campfire.texture);
      list.push(sprite);
      return sprite;
    }),
    loop: vi.fn((sprite: ReturnType<typeof image>, _id: string, time: number, phase: number) => {
      sprite.setFrame(frameAt(EFFECTS.campfire, time + phase)!);
    }),
  };
  world.b.params.fire.warn_min = 2;
  world.firesShown = false;
  const draw = (stage: FireStage, tick = 600) => {
    const left = { full: 900, steady: 700, low: 400, embers: 100, out: 0 };
    session.tick = tick;
    session.state.player.fires[hearth] = { lit: 0, until: tick + left[stage] };
    world.refreshFires(session);
    expect(fire.stage).toBe(stage);
  };
  return { ...rig, draw };
}

describe('a map fire’s pictures', () => {
  it.each([
    ['full', false, true], ['steady', false, true], ['low', true, false], ['embers', true, false], ['out', false, false],
  ] as const)('shows the expected pictures at %s on each page without motion', (stage, tongue, logs) => {
    const { world, fire, draw } = paintedFire();
    RICH.motion = false;
    draw(stage);
    expect(fire.flame.visible).toBe(false);
    expect(!!fire.pv?.visible).toBe(stage !== 'out');
    expect(!!fire.logs?.visible).toBe(logs);
    expect(fire.spr.visible).toBe(!logs);
    if (fire.pv?.visible) {
      expect(fire.pv.frame.name).toBe('0');
      expect(fire.pv.scaleY).toBeCloseTo(world.effects.scale * 51 / 40 * FIRE_STAGE_LOOK[stage].loop);
      for (const band of [fire.pv, ...fire.bands]) {
        expect(band.tint).toBe(stage === 'low' ? 0xf0b060 : stage === 'embers' ? 0xe09050 : undefined);
        expect(band.alpha).toBe(stage === 'low' ? 0.95 : stage === 'embers' ? 0.8 : 1);
      }
    }
    if (tongue) {
      expect(fire.spr.texture.key).toBe(fire.unlit);
      // in the middle of the ring's ash, 9.5 art px above its front rim
      expect(fire.pv.y).toBeCloseTo(fire.spr.y - 9.5 / 4);
      expect(fire.pv.depth).toBeGreaterThan(fire.spr.depth);
    }
    expect(world.risingFires.size).toBe(0);

    world.effects.has = () => false;
    draw(stage);
    expect(!!fire.pv?.visible).toBe(false);
    if (tongue) expect(fire.flame.visible).toBe(true);

    delete app.painted;
    world.night = 0;
    draw(stage);
    expect(fire.spr.texture.key).toBe(logs ? fire.lit : fire.unlit);
    expect(fire.flame.visible).toBe(tongue);
    world.night = 1;
    draw(stage);
    expect(fire.flame.visible).toBe(tongue || logs);
    world.effects.has = () => true;
    draw(stage);
    expect(!!fire.pv?.visible).toBe(logs);
    expect(fire.spr.visible).toBe(!logs);
    expect(fire.flame.visible).toBe(tongue);
  });

  it('eases the height through every falling stage and stops moving at out', () => {
    const { world, fire, draw } = paintedFire();
    draw('full');
    fire.glow = { lit: true };
    const sprites = world.effects.make.mock.calls.length;
    let previous = fire.pv.scaleY;
    let tick = 600;
    for (const next of ['steady', 'low', 'embers', 'out'] as const) {
      draw(next, tick);
      expect(fire.pv.scaleY).toBeCloseTo(previous);
      expect(fire.pv.visible).toBe(true);
      expect(fire.light.on).toBe(true);
      for (let elapsed = 16; elapsed < 400; elapsed += 16) {
        const previousWidth = fire.pv.scaleX;
        const previousHeight = fire.pv.scaleY;
        world.riseFires(tick + elapsed);
        if (next === 'out') expect(fire.pv.scaleX / previousWidth).toBeCloseTo(fire.pv.scaleY / previousHeight);
        expect(fire.pv.scaleY).toBeLessThan(previous);
        expect(previous - fire.pv.scaleY).toBeLessThan(0.02);
        previous = fire.pv.scaleY;
      }
      tick += FIRE_STAGE_RISE_MS;
      world.riseFires(tick);
      previous = fire.pv.visible ? fire.pv.scaleY : 0;
    }
    expect(fire.pv.visible).toBe(false);
    expect(fire.light.on).toBe(false);
    expect(fire.glow.lit).toBe(false);
    expect(fire.glow.strength).toBe(0);
    expect(world.risingFires.size).toBe(0);
    const move = vi.spyOn(fire.pv, 'setScale');
    world.riseFires(tick + 16);
    world.loopFlame(fire, tick + 16);
    expect(move).not.toHaveBeenCalled();
    expect(world.effects.loop).not.toHaveBeenCalled();
    expect(world.effects.make).toHaveBeenCalledTimes(sprites);
  });

  it('grows from the displayed embers when fed', () => {
    const { world, fire, draw } = paintedFire();
    draw('embers');
    world.answerFires(600, 600);
    const height = fire.pv.scaleY;
    fire.fedAt = 600;
    draw('full');
    world.answerFires(600, 600);
    expect(fire.pv.scaleY).toBeCloseTo(height);
    world.riseFires(616);
    world.answerFires(616, 600);
    expect(fire.pv.scaleY).toBeGreaterThan(height);
    expect(fire.pv.scaleY - height).toBeLessThan(0.02);
    expect(fire.logs.visible).toBe(true);
  });
});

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

  it('shows a fire burning at load at once, and raises one lit afterwards from the embers\' light, or lights the ground at once where her lantern goes out', () => {
    const { world, fire, session } = scene();
    const embers = 0.12 / 0.45;
    expect(fire.stageRise.rising).toBe(false);
    expect(fire.stageRise.shown.lit).toBe(1);
    session.state.player.fires[hearth] = { lit: 0, until: 0 };
    world.refreshFires(session);
    expect(fire.stageRise.shown.glow).toBe(0);
    session.state.player.fires[hearth] = { lit: session.tick, until: session.tick + 1000 };
    world.refreshFires(session);
    expect([fire.stageRise.shown.glow, fire.stageRise.shown.lit, fire.light!.strength]).toEqual([0.12, 0, embers]);
    world.riseFires(session.tick + FIRE_STAGE_RISE_MS);
    expect(fire.light!.strength).toBe(1);
    expect(world.risingFires.size).toBe(0);
    // her lantern was lit in the last frame, and the ground is safe now: by day here, which puts it out as well
    session.state.player.fires[hearth] = { lit: 0, until: 0 };
    world.refreshFires(session);
    Object.assign(world, { lanternLit: true, b: { ...world.b, hazards: {}, map: { props: [], slots: [] } } });
    session.state.player.fires[hearth] = { lit: session.tick, until: session.tick + 1000 };
    world.refreshFires(session);
    expect([fire.stageRise.shown.glow, fire.stageRise.shown.lit, fire.light!.strength]).toEqual([0.45, 0, 1]);
  });

  it('raises the camp\'s built fire when it is built, and shows one built before the load at once', () => {
    for (const before of [true, false]) {
      const { world, session } = scene();
      const glow: { lit: boolean; strength?: number } = { lit: false };
      const light = { on: false, strength: 1 };
      const camp = new Set(before ? ['camp'] : []);
      Object.assign(world, {
        b: { ...world.b, camps: { camp: { slot: 'fire' } } }, campArt: new Map([['camp', image(64, 64, 'camp')]]), campLit: camp, ringFires: new Map(),
        campRises: new Map([['camp', newFireRise()]]), campGlows: new Map([['camp', glow]]), campLights: new Map([['camp', light]]), firesShown: false,
      });
      world.refreshFires(session);
      expect(light.strength, 'at load').toBe(before ? 1 : 0);
      if (before) {
        expect(world.risingFires.size).toBe(0);
        continue;
      }
      camp.add('camp');
      world.refreshFires(session);
      expect([glow.strength, light.strength]).toEqual([0.12 / 0.45, 0.12 / 0.45]);
      world.riseFires(session.tick + FIRE_STAGE_RISE_MS / 2);
      expect(light.strength).toBeCloseTo((1 + 0.12 / 0.45) / 2);
      world.riseFires(session.tick + FIRE_STAGE_RISE_MS);
      expect([glow.strength, light.strength, world.risingFires.size]).toEqual([1, 1, 0]);
    }
  });

  it('grows the loop\'s flame from its steady height to its full one, never under it', () => {
    const { world, fire } = scene();
    world.effects = { scale: 1 };
    fire.pv = image(32, 32, 'fx-pvfx-campfire');
    fire.pvOn = true;
    setFireStage(fire.stageRise, 'steady', 0, true);
    world.sizeLoop(fire, 'steady');
    const from = fire.pv.scaleY;
    setFireStage(fire.stageRise, 'full', 0);
    let last = from;
    for (let time = 0; time <= FIRE_STAGE_RISE_MS; time += 1000 / 60) {
      stepFireRise(fire.stageRise, time);
      world.sizeLoop(fire, 'full');
      expect(fire.pv.scaleY).toBeGreaterThanOrEqual(last - 1e-9);
      expect(fire.pv.scaleY - last).toBeLessThanOrEqual(from / 0.9 / 12);
      if (time === 0) expect(fire.pv.scaleY).toBeCloseTo(from);
      last = fire.pv.scaleY;
    }
    stepFireRise(fire.stageRise, FIRE_STAGE_RISE_MS);
    world.sizeLoop(fire, 'full');
    expect(fire.pv.scaleY).toBeCloseTo(from / 0.9);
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

  it('hisses at the built camp fire in a heavy rain, as near as the fire itself sounds, and is quiet there when dry, in a pause and out of earshot', () => {
    const { world, session } = scene();
    const b = loadBundle();
    const [fx, fy] = campTile(b, 'fire')!;
    const id = Object.entries(b.camps).find(([, c]) => c.slot === 'fire')![0];
    // the camp of a new player, its fire built and no other fire burning
    const state = { ...newState(b, 7), tick: 0 };
    state.player.camp = [id];
    Object.assign(session, { state, tick: 0 });
    Object.assign(world, { b, hearThreats: () => {}, crackleGain: () => 1 });
    const hiss = vi.spyOn(sound, 'hiss').mockImplementation(() => {});
    const heard = (dx: number, rain: number): number => {
      world.player = { x: (fx + 0.5 + dx) * T, y: (fy + 1) * T };
      world.rainNow = rain;
      world.hearPlace(session);
      return hiss.mock.lastCall![0];
    };
    expect(heard(0, 1)).toBeCloseTo(FIRE_ANSWER_LOOK.rainHiss, 6);
    expect(heard(5, 1)).toBeCloseTo(FIRE_ANSWER_LOOK.rainHiss * soundscape(b, state as never, 0, fx + 5.5, fy + 0.5).fire.level, 6);
    expect(heard(5, 1)).toBeLessThan(FIRE_ANSWER_LOOK.rainHiss);
    // it comes from the fire's own side
    const beside = soundscape(b, state as never, 0, fx + 5.5, fy + 0.5);
    expect(beside.fire.pan).toBeLessThan(0);
    expect(hiss.mock.lastCall![1]).toBe(beside.fire.pan);
    expect(heard(0, 0)).toBe(0);
    // out of its earshot it adds nothing to what a stone bowl there says
    const away = heard(DISTANCES.bigFire.gone + 1, 1);
    state.player.camp = [];
    expect(heard(DISTANCES.bigFire.gone + 1, 1)).toBe(away);
    // and there the side is the bowl's
    const bowl = soundscape(b, state as never, 0, fx + 0.5 + DISTANCES.bigFire.gone + 1, fy + 0.5).crackle;
    expect(bowl.bowl && away > 0).toBe(true);
    expect(hiss.mock.lastCall![1]).toBe(bowl.pan);
    // a fire nobody has built is silent
    expect(heard(0, 1)).toBe(0);
    state.player.camp = [id];
    world.fireAnswersPaused = true;
    expect(heard(0, 1)).toBe(0);
    hiss.mockRestore();
  });

  it('animates the painted low flame and eases it and the steam through rain and back at night', () => {
    const { world, fire, draw } = paintedFire();
    draw('low');
    expect(fire.flame.visible).toBe(false);
    world.loopFlame(fire, 75);
    const frame = fire.pv.frame.name;
    world.loopFlame(fire, 150);
    expect(fire.pv.frame.name).not.toBe(frame);
    expect(fire.bands.every((band: typeof fire.pv) => band.frame.name === fire.pv.frame.name)).toBe(true);
    world.answerFires(600, 600);
    const dry = fire.pv.scaleY;
    world.rainNow = world.rainHeard = 1;
    world.windAtFire = () => 1;
    world.answerFires(616, 600);
    const first = fire.pv.scaleY;
    for (let tick = 632; tick < 1200; tick += 16) world.answerFires(tick, 600);
    expect(first).toBeLessThan(dry);
    expect(fire.pv.scaleY).toBeLessThan(first);
    expect(fire.pv.rotation).toBe(0);
    expect(fire.bendShifts[0]).toBeGreaterThan(0);
    expect(fire.bendShifts.at(-1)).toBe(0);
    expect(world.airSources()[0].steam).toBeGreaterThan(0);
    world.rainNow = world.rainHeard = 0;
    world.windAtFire = () => 0;
    for (let tick = 1200; tick <= 1800; tick += 16) world.answerFires(tick, 600);
    expect(fire.pv.scaleY).toBeCloseTo(dry);
    expect(fire.bendShifts[0]).toBeCloseTo(0);
    expect(world.airSources()[0].steam).toBe(0);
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

  function smokeOf(world: WorldScene): AirSource | undefined {
    return world.airSources().find((source) => source.key === `smoke:${hearth}`);
  }

  function coolingFire() {
    const { world, session, fire } = scene();
    world.b.params.fire.warn_min = 4;
    session.state.player.fires[hearth] = { lit: 0, until: 10000 };
    function step(tick: number) {
      session.tick = tick;
      world.refreshFires(session);
      world.answerFires(tick, tick);
      return smokeOf(world);
    }
    return { world, session, fire, step };
  }

  it('puts a standing thread on the ring on its first ember frame and keeps it through burnout', () => {
    const { world, fire, session, step } = coolingFire();
    const burning = step(9599)!;
    const fullRate = burning.rate.every;
    expect(burning.thread?.gain).toBe(0);
    const first = step(9600)!;
    expect(fire.stage).toBe('embers');
    expect(first.emitting).toBe(false);
    expect(first.rate.every).toBe(fullRate);
    const started = first.thread!.gain;
    expect(started).toBeGreaterThan(0);
    expect(first.ground).toBe(fire.spr.y);
    expect(fire.threadImages[0].visible).toBe(true);
    const thinGain = FIRE_ANSWER_LOOK.threadSmoke;
    const rising = step(9999)!.thread!.gain;
    expect(rising).toBeGreaterThan(started);
    expect(rising).toBeLessThan(thinGain);
    expect(step(10000)!.thread!.gain).toBeGreaterThanOrEqual(rising);
    expect(step(10300)?.thread?.gain).toBeCloseTo(thinGain);
    expect(fire.threadImages[0]).toMatchObject({
      x: fire.spr.x, y: fire.spr.y - 9.5 / 4, visible: true,
    });
    // by night before the burnt ring, which is lifted over the shade
    expect(fire.threadImages[0].depth).toBeGreaterThan(fire.spr.depth);
    expect(fire.answer.flameHeight).toBe(0);
    expect(fire.answer.hiss).toBe(0);
    RICH.motion = false;
    world.refreshFires(session);
    expect(fire.threadImages[0].visible).toBe(false);
    RICH.motion = true;
    expect(step(20000)?.thread?.gain).toBeLessThan(thinGain);
    expect(step(40000)?.thread?.gain).toBeCloseTo(thinGain / 2);
    expect(step(69999)?.thread?.gain).toBeGreaterThan(0);
    expect(step(70000)).toBeUndefined();
    expect(fire.threadImages.every((img: { visible: boolean }) => !img.visible)).toBe(true);
  });

  it.each([false, true])('shares the smoke cap with the hot plume on motionFull=%s', (motionFull) => {
    RICH.motionFull = motionFull;
    const { world, fire, step, session } = coolingFire();
    world.rainNow = 1;
    const cold = step(10000)!;
    const count = smokeThreadCount(cold.rate.cap);
    const painted = Object.assign(Object.create(PaintedAir.prototype), { scene: world, sourced: new Map(), sourceRng: () => 0.5 });
    const draw = (time: number, view = { x: 0, y: 0, width: 64, height: 64 }) => {
      painted.stepSources(time, view, 0, [cold]);
      const imgs = painted.sourced.get(cold.key)?.imgs ?? [];
      return imgs.filter((img: { visible: boolean }) => img.visible);
    };
    expect(count).toBeLessThanOrEqual(3);
    expect(draw(10000)).toHaveLength(count);
    expect(draw(10000, { x: 100, y: 0, width: 64, height: 64 })).toHaveLength(0);
    expect(fire.smoke.maxAliveParticles + count).toBe(cold.rate.cap);
    expect(fire.smoke.emitting).toBe(false);
    expect(smokeThreadPiece(cold.thread!, 0, count, cold.x, cold.ground, 10000).alpha).toBeGreaterThan(0.2);
    const gain = cold.thread!.gain;
    session.state.player.fires[hearth] = { lit: 10000, until: 20000 };
    expect(step(10000)?.thread).toMatchObject({ gain, hot: 0 });
    expect(fire.smoke.emitting).toBe(true);
    expect(draw(10000).length).toBeLessThanOrEqual(cold.rate.cap);
    const halfway = step(10300)!;
    expect(halfway.thread?.gain).toBeCloseTo(gain / 2);
    expect(halfway.thread?.hot).toBeCloseTo(0.5);
    expect(draw(10300).length).toBeGreaterThan(count);
    expect(draw(10300).length).toBeLessThanOrEqual(cold.rate.cap);
    expect(step(10600)?.thread).toMatchObject({ gain: 0, hot: 1 });
    expect(fire.smoke.maxAliveParticles).toBe(cold.rate.cap);
  });

  it('starts the painted thread high in the flame, on its row by day and over the pool behind the flame by night', () => {
    const { world, fire, draw } = paintedFire();
    world.time = { now: 2000 };
    draw('embers');
    world.riseFires(1080);
    const thread = fire.air[0].thread!;
    for (const night of [0, 1]) {
      world.night = night;
      world.answerFires(1080, 2000 + night);
      expect(thread.gain).toBeGreaterThan(0);
      expect((fire.pv.y - thread.y) / (fire.pv.scaleY * CAMPFIRE_SPLIT.row)).toBeCloseTo(0.7);
      if (night) continue;
      expect(thread.depth).toBeLessThan(fire.pv.depth);
      expect(Math.abs(thread.depth - fire.baseDepth)).toBeLessThan(0.01);
    }
    // a ring that is a body of the pool, its flame shown by the copy over it (pool + 0.4)
    fire.spr.depth = fire.baseDepth;
    fire.pv.depth = fire.baseDepth + 0.01;
    world.answerFires(1080, 2002);
    // under the pool the smoke was lit as ground, beside the flame at 218,156,103 (29.12), and the ring's stones cut its foot
    expect(thread.depth).toBeGreaterThan(NIGHT_LAYERS.pool);
    expect(thread.depth).toBeLessThan(NIGHT_LAYERS.pool + 0.4);
    // a ring lifted over the dark itself: before its stones, behind its flame
    fire.spr.depth = NIGHT_LAYERS.pool + 0.8;
    fire.pv.depth = NIGHT_LAYERS.pool + 0.81;
    world.answerFires(1080, 2003);
    expect(thread.depth).toBeGreaterThan(fire.spr.depth);
    expect(thread.depth).toBeLessThan(fire.pv.depth);
  });

  it('hides by night the pieces of the thread behind a body, and by day leaves them to their row', () => {
    const { world, step } = coolingFire();
    const cold = step(10000)!;
    const count = smokeThreadCount(cold.rate.cap);
    const covered = vi.fn(() => true);
    const painted = Object.assign(Object.create(PaintedAir.prototype), { scene: world, sourced: new Map(), sourceRng: () => 0.5, cover: { covered } });
    const shown = (darkness: number) => {
      painted.stepSources(10000, { x: 0, y: 0, width: 64, height: 64 }, darkness, [cold]);
      return painted.sourced.get(cold.key).imgs.filter((img: { visible: boolean }) => img.visible).length;
    };
    expect(shown(0)).toBe(count);
    expect(covered).not.toHaveBeenCalled();
    expect(shown(1)).toBe(0);
    covered.mockReturnValue(false);
    expect(shown(1)).toBe(count);
  });

  it.each([2, 3])('fades one slowly widening ribbon across %i pieces', (count) => {
    const alpha = (x: number, t: number) => smokeThreadSpans(count).reduce((under, [bottom, top], i) => {
      if (t < bottom || t > top) return under;
      const a = smokeThreadTexel(count, i, x, (t - bottom) / (top - bottom));
      return a + under * (1 - a);
    }, 0);
    expect(alpha(0, 0)).toBe(0);
    expect(alpha(0, 1)).toBe(0);
    expect(alpha(0, 4 / 58)).toBeLessThan(alpha(0, 5.5 / 58));
    expect(alpha(0, 6 / 58)).toBeLessThan(alpha(0, 5.5 / 58));
    let lastWidth = 0;
    for (let y = 6; y <= 54; y += 4) {
      const t = y / 58;
      const peak = alpha(0, t);
      expect(peak / (1 - t)).toBeCloseTo(0.86);
      let width = 0;
      while (alpha(width / 1000, t) > peak / 4) width++;
      if (lastWidth) {
        expect(width).toBeGreaterThan(lastWidth);
        expect(width / lastWidth).toBeLessThanOrEqual(1.15);
      }
      lastWidth = width;
    }
  });

  it('stays dark at night, when no fire is left to light it', () => {
    const grey = (ink: number) => ((ink >> 16) + ((ink >> 8) & 255) + (ink & 255)) / 3;
    for (let darkness = 0; darkness <= 1; darkness += 0.05) expect(grey(smokeThreadInk(darkness)), `darkness ${darkness.toFixed(2)}`).toBeLessThan(128);
    expect(grey(smokeThreadInk(1))).toBeGreaterThanOrEqual(grey(smokeThreadInk(0)));
  });

  it('bends from the ring without jumping when the wind changes', () => {
    const thread = newSmokeThread();
    stepSmokeThread(thread, 0.5, 7, 0, 0);
    const tip = () => smokeThreadPiece(thread, 2, 3, 32, 32, 0);
    const before = tip();
    stepSmokeThread(thread, 0.5, -7, 0, 0);
    expect(tip()).toEqual(before);
    stepSmokeThread(thread, 0.5, -7, 0, 16);
    expect(Math.abs(tip().x - before.x)).toBeLessThan(0.5);
    stepSmokeThread(thread, 0.5, -7, 0, 600);
    expect(tip().x).toBeLessThan(32);
    expect(smokeThreadPiece(thread, 0, 3, 32, 32, 600).x).toBe(32);
  });

  it('comes up as the hot smoke goes when the flame falls to embers, and stands at once on a fire found already out', () => {
    const thread = newSmokeThread();
    stepSmokeThread(thread, 0, 0, 0, 1000, true);
    let before = thread.gain;
    for (let time = 1016; time <= 1700; time += 16) {
      stepSmokeThread(thread, 0.5, 0, 0, time);
      expect(thread.gain - before, `at ${time}`).toBeLessThan(0.02);
      before = thread.gain;
    }
    expect(thread.gain).toBe(0.5);
    const found = newSmokeThread();
    stepSmokeThread(found, 0.5, 0, 0, 1000);
    expect(found.gain).toBe(0.5);
  });

  it('damps a thread even when rain arrives late and stays out when the rain clears', () => {
    const { world, step } = coolingFire();
    const dry = step(20000)!.thread!.gain;
    expect(dry).toBeGreaterThan(0);
    world.rainNow = 1;
    expect(step(20000)?.thread?.gain).toBe(dry);
    for (let tick = 20200; tick < 21000; tick += 200) step(tick);
    expect(step(21000)?.thread?.gain).toBeLessThan(dry);
    for (let tick = 21200; tick < 24000; tick += 200) step(tick);
    expect(step(24000)).toBeUndefined();
    world.rainNow = 0;
    expect(step(25000)).toBeUndefined();
  });

  it('a rain just begun does not take a thread at once in a loaded game, and takes it in a few seconds', () => {
    const { world, step } = coolingFire();
    world.rainNow = 1;
    expect(step(20000)?.thread?.gain).toBeGreaterThan(0);
    for (let tick = 20200; tick < 24000; tick += 200) step(tick);
    expect(step(24000)).toBeUndefined();
  });

  it('a fire lit again while its thread rises has its whole flame and light at once', () => {
    const { fire, session, step } = coolingFire();
    step(12000);
    expect(step(12016)?.thread?.gain).toBeGreaterThan(0);
    session.state.player.fires[hearth] = { lit: 12016, until: 22016 };
    step(12032);
    expect(fire.stage).not.toBe('out');
    expect(fire.answer.flameHeight).toBe(FIRE_ANSWER_LOOK.height[fire.stage as 'full']);
    expect(fire.answer.lightStrength).toBe(1);
  });

  it('uses the saved expiry on entry and restores the burning smoke after relighting', () => {
    const { world, fire, session, step } = coolingFire();
    app.painted = { hold: new Set() } as unknown as PaintedMount;
    fire.spr.x = 1000;
    expect(step(12000)).toBeUndefined();
    fire.spr.x = 32;
    const recent = step(12000)!;
    expect(recent.thread?.gain).toBeGreaterThan(0);
    expect(recent.emitting).toBe(false);
    RICH.motion = false;
    expect(smokeOf(world)).toBeUndefined();
    RICH.motion = true;
    const oldLand = coolingFire();
    expect(oldLand.step(71000)).toBeUndefined();
    session.state.player.fires[hearth] = { lit: 12000, until: 14000 };
    expect(step(12001)).toMatchObject({ emitting: true, rate: { every: 550 } });
    expect(step(12601)?.gain).toBe(1);
  });

  it('shares one eased rain gain across the painted chimneys', () => {
    scene();
    const draw = vi.fn<(frame: { sources: AirSource[] }) => void>();
    const painted = Object.assign(Object.create(PaintedMount.prototype), {
      hold: new Set<string>(), rain: { heard: 0 }, chimneyRain: 0, wind: { k: 1 },
      world: { cameras: { main: { worldView: {} } }, airSources: () => [], airZones: () => [] },
      chimneys: () => [{ x: 1, y: 2, ground: 3, house: 'awake' }, { x: 4, y: 5, ground: 6, house: 'sleeping' }],
      minuteNow: () => 0, windows: { smokeOf: (house: string) => house === 'awake' ? 1 : 0.5 },
      airOf: () => ({ step: draw, hide: vi.fn() }),
    });
    function frame(time: number, heard: number) {
      painted.rain.heard = heard;
      painted.stepAir(time);
      return draw.mock.lastCall![0].sources.map(({ gain }) => gain);
    }
    const { rainSmoke, easeMs } = FIRE_ANSWER_LOOK;
    expect(frame(0, 0)).toEqual([1, 0.5]);
    expect(frame(easeMs / 2, 1)).toEqual([1 - rainSmoke / 2, (1 - rainSmoke / 2) / 2]);
    expect(frame(easeMs, 1)).toEqual([1 - rainSmoke, (1 - rainSmoke) / 2]);
    expect(frame(easeMs * 1.5, 0)).toEqual([1 - rainSmoke / 2, (1 - rainSmoke / 2) / 2]);
    expect(frame(easeMs * 2, 0)).toEqual([1, 0.5]);
    const drifts = () => draw.mock.lastCall![0].sources.map(({ drift }) => drift);
    expect(drifts()).toEqual([0, 0]);
    painted.wind.k = 1.5;
    painted.stepAir(easeMs * 2);
    expect(drifts()).toEqual([WIND_DRIFT.smoke / 2, WIND_DRIFT.smoke / 2]);
    RICH.motion = false;
    painted.stepAir(easeMs * 3);
    expect(draw.mock.lastCall![0].sources).toEqual([]);
  });
});

import { OWN_FIRE, campTile, newState } from '@game/kernel';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { campAir, WIND_DRIFT, type AirSource } from '../src/air-core';
import { ambientOf } from '../src/ambient';
import { app } from '../src/app';
import { NIGHT_LAYERS, nightAt } from '../src/light';
import { RICH, T } from '../src/config';
import { PaintedAir } from '../src/painted-air';
import { FIRE_ANSWER_LOOK, fireAnswer, hissOf, newFireAnswer } from '../src/fire-answer';
import { newFireSmoke, SMOKE_DRY_MS, SMOKE_FULL, SMOKE_LITE, stepFireSmoke, type FireSmoke } from '../src/fire-smoke';
import { seeded } from '../src/flicker';
import { FIRE_CATCH_MS, FIRE_OUT_MS, fireTint, newFireRise, setFireWood, stepFireRise } from '../src/fire-rise';
import { CAMPFIRE_SPLIT, EFFECTS, frameAt } from '../src/effects';
import { fireSpot, logCentre, type FireStage } from '../src/fires';
import { newSparkPlace } from '../src/fire-sparks';
import { FlameOutline, flameWood, LIVE_FLAME } from '../src/flame-outline';
import { PaintedMount } from '../src/painted';
import { LyingTorches } from '../src/scenes/lying-torches';
import { COLD_WOOD } from '../src/scenes/piles';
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

/** how high a fire burns at the wood each stage has in the middle of it */
const LEVEL: Record<FireStage, number> = { out: 0, embers: 0.36, low: 0.62, steady: 0.9, full: 1 };

function at(stage: FireStage, wind = 0, rain = 0, sinceFeed = Infinity) {
  const answer = newFireAnswer();
  fireAnswer(answer, LEVEL[stage], wind, rain, sinceFeed, Infinity);
  return answer;
}

describe('camp fire wisps', () => {
  function samples(seed: number, rain = 0, relight = Infinity) {
    const smoke = newFireSmoke(seeded(seed));
    smoke.rain = rain;
    const frames: { ink: number; rise: number; height: number; width: number; tone: number }[] = [];
    for (let frame = -180; frame <= 750; frame++) {
      const ms = frame * 1000 / 30;
      const burning = ms < 0 || ms >= relight;
      smoke.coolAge = burning ? -1 : ms * (rain ? 25 / 4 : 1);
      smoke.heat = burning ? 0.9 : 0;
      stepFireSmoke(smoke, frame * 1000 / 30 + 6000, SMOKE_FULL);
      frames.push(readSmoke(smoke));
    }
    return frames;
  }

  function readSmoke(smoke: FireSmoke) {
    let ink = 0, rise = 0, height = 0, tone = 0;
    let left = Infinity, right = -Infinity;
    for (const p of smoke.wisps) {
      const weight = p.alpha * p.width * p.height;
      if (weight < 0.001) continue;
      ink += weight;
      tone += p.tone * weight;
      rise = Math.max(rise, p.riseRate);
      if (p.alpha < 0.12) continue;
      height = Math.max(height, -p.y + p.height / 2);
      left = Math.min(left, p.x - p.width / 2);
      right = Math.max(right, p.x + p.width / 2);
    }
    return { ink, rise, height, width: Math.max(0, right - left), tone: ink ? tone / ink : 0 };
  }

  const percentile = (values: number[], share: number) => values.sort((a, b) => a - b)[Math.floor((values.length - 1) * share)]!;

  it('rises at visibly different speeds and runs out at the dry and wet deadlines', () => {
    const dry = Array.from({ length: 40 }, (_, seed) => samples(seed + 1));
    const rates = dry.map(frames => Math.max(...frames.slice(40, 180).map(f => f.rise)));
    expect(Math.min(...rates)).toBeGreaterThan(2);
    expect(Math.max(...rates) / Math.min(...rates)).toBeGreaterThan(2);
    const median = percentile(dry.map(frames => frames[420]!.ink / Math.max(...frames.map(f => f.ink))), 0.5);
    expect(median).toBeLessThanOrEqual(0.65);
    expect(dry.every(frames => frames[930]!.ink === 0)).toBe(true);
    expect(samples(27, 1)[300]!.ink).toBe(0);
  });

  it('eases births and tears through burnout and relight', () => {
    for (const relight of [8000, Infinity]) {
      for (let seed = 1; seed <= 40; seed++) {
        const frames = samples(seed, 0, relight);
        const peak = Math.max(...frames.map(f => f.ink));
        let jump = 0;
        for (let i = 1; i < frames.length; i++) {
          jump = Math.max(jump, Math.abs(frames[i]!.ink - frames[i - 1]!.ink) / peak);
        }
        expect(jump, `seed ${seed}, relight ${relight}`).toBeLessThanOrEqual(0.08);
      }
    }
  });

  it('keeps variation around a substantial noon plume', () => {
    const burning = Array.from({ length: 200 }, (_, seed) => samples(seed + 1).slice(90, 180).filter((_, i) => i % 15 === 0)).flat();
    for (const field of ['height', 'width', 'ink'] as const) {
      const values = burning.map(f => f[field]);
      expect(percentile(values, 0.9), field).toBeGreaterThanOrEqual((field === 'width' ? 1.5 : 2) * percentile(values, 0.1));
    }
    const tones = burning.map(f => f.tone);
    expect(percentile(tones, 0.1)).toBeLessThanOrEqual(0.42);
    expect(percentile(tones, 0.9)).toBeGreaterThanOrEqual(0.88);
  });
});

describe('the visible fire’s answer', () => {
  it('dwindles to a glow in the last embers', () => {
    const full = at('full');
    const steady = at('steady');
    const low = at('low');
    const embers = at('embers');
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
    // past the valley's gust only the flame's lean goes on, to a storm's
    expect(at('full', 2).flameLean).toBeGreaterThan(east.flameLean);
    expect(at('full', 2.5)).toEqual({ ...east, flameLean: at('full', 9).flameLean });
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
    // a storm lays it further over, to about 40 degrees and no more
    expect(at('full', 2.5).flameLean).toBeCloseTo(0.7, 10);
    expect(at('full', -9).flameLean).toBeCloseTo(-0.7, 10);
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
    fireAnswer(answer, 0, 1, 1, 201, 1);
    expect(answer).toEqual(newFireAnswer());
  });

  it('leaves the weather’s share of the height to itself: burning down changes none of it, so the flame does not flare as it dims', () => {
    const answer = at('full', 0, 1);
    const { flameHeight } = answer;
    for (const level of [0.9, 0.7, 0.5, 0.36, 0.1]) {
      fireAnswer(answer, level, 0, 1, Infinity, 16);
      expect(answer.flameHeight).toBe(flameHeight);
    }
  });

  it('limits a one-ms step to 0.003 in relative units and radians, and 0.03 world px/s in smoke drift', () => {
    const answer = at('full', -1);
    for (let tick = 0; tick < 5000; tick++) {
      const before = { ...answer };
      const fed = tick >= 750 ? tick - 750 : tick;
      fireAnswer(answer, 1, tick < 500 ? 1 : -1, tick < 1000 ? 1 : 0, fed, 1);
      for (const field of Object.keys(answer) as (keyof typeof answer)[]) {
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
    setFlipX() { return this; },
    setActive(active: boolean) { this.active = active; return this; },
    setScale(x: number, y = x) { this.scaleX = x; this.scaleY = y; return this; },
    setRotation(rotation: number) { this.rotation = rotation; return this; },
    setAlpha(alpha: number) { this.alpha = Math.min(1, alpha); return this; },
    setVisible(visible: boolean) { this.visible = visible; return this; },
    get displayHeight() { return 0; },
    get isTinted() { return this.tint !== undefined; },
    setTint(tint: number) { this.tint = tint; return this; },
    setTintMode() { return this; },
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
    session, fireAnswers: true, risingFires: new Set(), campRises: new Map(), night: 1, stormLamps: 0, rainNow: 0, rainHeard: -1, windAtFire: () => 0,
    b: { params: { fire: { cap: 3, log_ms: 1000, warn_min: 0, safe_tiles: 1 }, day_length_ms: 144000 }, sprites: {} },
    textures: { exists: () => true },
    add: {
      image,
      particles(x: number, y: number, key: string, config: { alpha?: unknown; maxAliveParticles?: number }) {
        return { ...image(x, y, key), config, maxAliveParticles: config.maxAliveParticles, getAliveParticleCount: () => 0, killAll() {}, emitParticle() {} };
      },
    },
    cycles: [], campArt: new Map(), campFireAir: new Map(), ringFires: new Map(), campLit: [], lampPosts: [], fireSide: [],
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
    laidLogs: (_n: number, x: number, y: number, depth: number, fit: number, turn: number) =>
      image(x, y, `log-${turn}`).setDepth(depth).setScale(0.25 * fit),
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
  it('stands the flame, light and smoke over the crossing of offset logs', () => {
    const { world, fire, session } = paintedFire();
    RICH.motion = false;
    session.tick = 100;
    world.fires = new Map([[OWN_FIRE, fire]]);
    const at = [1, 2] as const;
    const lie = [{ x: 0, y: 1, turn: 7 }, { x: 0, y: 0, turn: 1 }];
    Object.assign(session.state.player, { own: { at, lie, lit: 0, until: 1000, log: 1000 } });
    world.refreshFires(session);
    const [x, y] = logCentre(at, { x: 5 / 3, y: 0.5, turn: 1 }, T);
    expect(fire.pv.x).toBeCloseTo(x);
    expect(fire.pv.y).toBeCloseTo(y);
    expect(fire.pv.depth).toBeGreaterThan(Math.max(...fire.handWood.images.map((log: { depth: number }) => log.depth)));
    expect(fire.nightLight.x).toBeCloseTo(x);
    expect(fire.nightLight.y).toBeCloseTo(y - 51 / 64);
    expect(fire.air[0].x).toBeCloseTo(x);
    expect(fire.air[0].ground).toBeCloseTo(y + 3 * 51 / 64);
  });

  it.each([0, 1])('keeps the kindled logs at the same size and foot through burnout, darkness %s', (night) => {
    const { world, fire, session } = paintedFire();
    RICH.motion = false;
    world.night = night;
    session.tick = 100;
    world.fires = new Map([[OWN_FIRE, fire]]);
    const at = [1, 2] as const;
    const lie = [{ x: -2, y: 1, turn: 7 }, { x: 4, y: 2, turn: 1 }];
    Object.assign(session.state.player, { own: { at, lie, lit: 0, until: 1000, log: 1000 } });
    world.refreshFires(session);
    const logs = fire.handWood.images as ReturnType<typeof image>[];
    const outline = () => logs.map(({ x, y, scaleX, scaleY, texture, visible }) => [x, y, scaleX, scaleY, texture.key, visible]);
    const lit = outline();
    expect(lit.map((log) => log.slice(0, 2))).toEqual(lie.map((pose) => logCentre(at, pose, T)));
    expect(fire.pv.x).toBe(fireSpot(at, T, lie).x);

    session.tick = 900;
    world.refreshFires(session);
    expect(fire.stage).toBe('embers');
    expect(outline()).toEqual(lit);

    session.tick = 1000;
    world.refreshFires(session);
    expect(fire.stage).toBe('out');
    expect(fire.handWood.images).toBe(logs);
    expect(outline()).toEqual(lit);
    expect(logs.map((log) => log.tint)).toEqual([COLD_WOOD, COLD_WOOD]);
    expect(fire.spr.visible).toBe(false);

    Object.assign(session.state.player, { own: null });
    world.refreshFires(session);
    expect(logs.every((log) => !log.visible)).toBe(true);
  });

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
      expect(fire.pv.scaleY).toBeCloseTo(world.effects.scale * 51 / 40 * fire.stageRise.shown.loop);
      for (const band of [fire.pv, ...fire.bands]) {
        expect(band.tint).toBe(fireTint(fire.stageRise.shown.loop).tint);
        expect(band.alpha).toBe(fireTint(fire.stageRise.shown.loop).alpha);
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
      // so much wood gone at once, as after a sleep
      draw(next, tick);
      expect(fire.pv.scaleY).toBeCloseTo(previous);
      expect(fire.pv.visible).toBe(true);
      expect(fire.light.on).toBe(true);
      for (let elapsed = 16; elapsed < 500; elapsed += 16) {
        const previousWidth = fire.pv.scaleX;
        const previousHeight = fire.pv.scaleY;
        world.riseFires(tick + elapsed);
        if (next === 'out') expect(fire.pv.scaleX / previousWidth).toBeCloseTo(fire.pv.scaleY / previousHeight);
        expect(fire.pv.scaleY).toBeLessThan(previous);
        expect(previous - fire.pv.scaleY).toBeLessThan(0.02);
        previous = fire.pv.scaleY;
      }
      tick += FIRE_OUT_MS;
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
    for (const [minute, lit] of [[720, false], [990, false], [991, true], [1110, true], [1350, true], [449, true], [450, false]] as const) {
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
    // its last glow goes after it
    world.riseFires(session.tick + FIRE_OUT_MS);
    expect(fire.stageRise.shown.glow).toBe(0);
    session.state.player.fires[hearth] = { lit: session.tick, until: session.tick + 1000 };
    world.refreshFires(session);
    expect([fire.stageRise.shown.glow, fire.stageRise.shown.lit, fire.light!.strength]).toEqual([0.12, 0, embers]);
    world.riseFires(session.tick + FIRE_CATCH_MS);
    expect(fire.light!.strength).toBe(1);
    expect(world.risingFires.size).toBe(0);
    // her lantern was lit in the last frame, and the ground is safe now: by day here, which puts it out as well
    session.state.player.fires[hearth] = { lit: 0, until: 0 };
    world.refreshFires(session);
    world.riseFires(session.tick + FIRE_OUT_MS);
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
      world.riseFires(session.tick + FIRE_CATCH_MS / 2);
      expect(light.strength).toBeCloseTo((1 + 0.12 / 0.45) / 2);
      world.riseFires(session.tick + FIRE_CATCH_MS);
      expect([glow.strength, light.strength, world.risingFires.size]).toEqual([1, 1, 0]);
    }
  });

  it('grows the loop\'s flame from its steady height to its full one, never under it', () => {
    const { world, fire } = scene();
    world.effects = { scale: 1 };
    fire.pv = image(32, 32, 'fx-pvfx-campfire');
    fire.pvOn = true;
    setFireWood(fire.stageRise, 0.625, 0, true);
    world.sizeLoop(fire, 'steady');
    const from = fire.pv.scaleY;
    setFireWood(fire.stageRise, 1, 0);
    let last = from;
    for (let time = 0; time <= FIRE_CATCH_MS; time += 1000 / 60) {
      stepFireRise(fire.stageRise, time);
      world.sizeLoop(fire, 'full');
      expect(fire.pv.scaleY).toBeGreaterThanOrEqual(last - 1e-9);
      expect(fire.pv.scaleY - last).toBeLessThanOrEqual(from / 0.9 / 12);
      if (time === 0) expect(fire.pv.scaleY).toBeCloseTo(from);
      last = fire.pv.scaleY;
    }
    stepFireRise(fire.stageRise, FIRE_CATCH_MS);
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
    const steam = newFireAnswer();
    fireAnswer(steam, fire.stageRise.shown.loop, 0, 1, Infinity, Infinity);
    expect(steam.steam).toBeGreaterThan(FIRE_ANSWER_LOOK.rainHissFrom);
    world.rainHeard = 0.3;
    for (let tick = 600; tick < 1800; tick += 16) world.answerFires(tick, tick);
    expect(fire.answer.steam).toBeCloseTo(0.3 * steam.steam);
    expect(fire.answer.hiss).toBe(0);
    world.rainHeard = 1;
    for (let tick = 1800; tick < 3000; tick += 16) world.answerFires(tick, tick);
    expect(fire.answer.hiss).toBeCloseTo(hissOf(steam.steam));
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
    // a flame sways a little of itself (flame-life.ts): the wind's lean comes on top of it
    const own = fire.bendShifts[0];
    world.rainNow = world.rainHeard = 1;
    world.windAtFire = () => 1;
    world.answerFires(616, 600);
    const first = fire.pv.scaleY;
    for (let tick = 632; tick < 1200; tick += 16) world.answerFires(tick, 600);
    expect(first).toBeLessThan(dry);
    expect(fire.pv.scaleY).toBeLessThan(first);
    expect(fire.pv.rotation).toBe(0);
    expect(fire.bendShifts[0]).toBeGreaterThan(own + 1);
    expect(fire.bendShifts.at(-1)).toBe(0);
    expect(world.airSources()[0].steam).toBeGreaterThan(0);
    world.rainNow = world.rainHeard = 0;
    world.windAtFire = () => 0;
    for (let tick = 1200; tick <= 1800; tick += 16) world.answerFires(tick, 600);
    expect(fire.pv.scaleY).toBeCloseTo(dry);
    expect(fire.bendShifts[0]).toBeCloseTo(own);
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

  it('fills the supplied painted air list without changing the default snapshots', () => {
    const { world } = scene();
    const sources: AirSource[] = [];
    const snapshot: AirSource[] = world.airSources();
    expect(world.airSources(sources)).toBe(sources);
    expect(sources).toEqual(snapshot);
    world.fires.clear();
    expect(world.airSources(sources)).toBe(sources);
    expect(sources).toHaveLength(0);
    expect(snapshot).toHaveLength(3);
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

  it('burns on behind a window: the flame moves by itself while the world waits, and stands still only out of sight', () => {
    const { world, fire, ui, draw } = paintedFire();
    draw('full');
    world.answerFires(600, 600);
    const seen = (from: number) => {
      const looks = new Set<string>();
      for (let time = from; time < from + 3000; time += 100) {
        world.answerFires(600, time);
        looks.add(`${fire.life.frame}:${fire.pv.scaleY}`);
      }
      return looks.size;
    };
    ui.blocking = true;
    expect(seen(700)).toBeGreaterThan(12);
    ui.blocking = false;
    world.room = {};
    expect(seen(4000)).toBe(1);
  });

  it('makes fed logs shade the wisps and brighten the existing embers', () => {
    const { world, fire } = scene();
    const spark = fire.sparks;
    world.answerFires(600, 600);
    expect(fire.air[0].fireSmoke.flare).toBe(0);
    fire.fedAt = 600;
    world.answerFires(800, 800);
    expect(fire.air[0].fireSmoke.flare).toBeGreaterThan(0);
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
    const now = newFireAnswer();
    fireAnswer(now, fire.stageRise.shown.loop, -1, 1, Infinity, Infinity);
    expect(fire.answer).toEqual(now);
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

  it('keeps one plume through embers, burnout and relight', () => {
    const { world, fire, session, step } = coolingFire();
    const burning = step(9599)!;
    const plume = burning.fireSmoke!;
    expect(plume.coolAge).toBe(-1);
    expect(step(9600)?.fireSmoke).toBe(plume);
    expect(fire.stage).toBe('embers');
    expect(step(10000)?.fireSmoke).toBe(plume);
    expect(plume.coolAge).toBe(0);
    expect(fire.answer.flameHeight).toBe(0);
    expect(fire.answer.hiss).toBe(0);
    session.state.player.fires[hearth] = { lit: 10016, until: 20016 };
    expect(step(10016)?.fireSmoke).toBe(plume);
    expect(plume.coolAge).toBe(-1);
    expect(fire.answer.flameHeight).toBe(1);
    expect(fire.answer.lightStrength).toBe(1);
    RICH.motion = false;
    world.refreshFires(session);
    expect(fire.smokeImages.every((img: { visible: boolean }) => !img?.visible)).toBe(true);
  });

  it.each([false, true])('keeps the atlas images within the tier cap on motionFull=%s', (motionFull) => {
    RICH.motionFull = motionFull;
    const { world, step } = coolingFire();
    const source = step(9750)!;
    app.painted = { hold: new Set() } as unknown as PaintedMount;
    const cover = { covered: vi.fn(() => false) };
    const smokeImages = new Map();
    const painted = Object.assign(Object.create(PaintedAir.prototype), { scene: world, sourced: new Map(), sourcesHere: new Set(), smokeImages, cover });
    const view = { x: 0, y: 0, width: 64, height: 64 };
    const cap = motionFull ? SMOKE_FULL : SMOKE_LITE;
    for (let time = 9750; time < 11500; time += 30) {
      step(time);
      painted.stepSources(time, view, 0, [source]);
      expect(smokeImages.get(source.key).length).toBeLessThanOrEqual(cap);
    }
    expect(smokeImages.get(source.key).some((img: { visible: boolean }) => img.visible)).toBe(true);
    expect(cover.covered).not.toHaveBeenCalled();
    cover.covered.mockReturnValue(true);
    painted.stepSources(11500, view, 1, [source]);
    expect(cover.covered).toHaveBeenCalled();
    expect(smokeImages.get(source.key).some((img: { visible: boolean }) => img.visible)).toBe(false);
    painted.stepSources(11530, { ...view, x: 100 }, 1, [source]);
    expect(smokeImages.has(source.key)).toBe(false);
  });

  it('roots the painted wisps in the flame, behind its copy at night', () => {
    const { world, fire, draw } = paintedFire();
    world.time = { now: 2000 };
    draw('embers');
    world.riseFires(1080);
    const plume = fire.air[0].fireSmoke;
    world.night = 0;
    world.answerFires(1080, 2000);
    expect((fire.pv.y - plume.y) / (fire.pv.scaleY * CAMPFIRE_SPLIT.row)).toBeCloseTo(0.2);
    expect(plume.depth).toBeLessThan(fire.pv.depth);
    world.night = 1;
    fire.spr.depth = fire.baseDepth;
    fire.pv.depth = fire.baseDepth + 0.01;
    world.answerFires(1080, 2002);
    expect(plume.depth).toBeGreaterThan(NIGHT_LAYERS.pool);
    expect(plume.depth).toBeLessThan(NIGHT_LAYERS.pool + 0.4);
    // a storm by day lights the same pool: smoke left under it was lifted as ground is, a cream cloud with cut edges
    world.night = 0;
    world.stormLamps = 0.9;
    world.answerFires(1080, 2004);
    expect(plume.depth).toBeGreaterThan(NIGHT_LAYERS.pool);
    world.stormLamps = 0;
    world.answerFires(1080, 2006);
    expect(plume.depth).toBeLessThan(fire.pv.depth);
  });

  it('leaves a live flame in the open to its own picture: one piece at one size through gust, rain, feed and burnout, on its own logs', () => {
    const { world, session } = paintedFire();
    const unlit = 'core/base-kit:props/campfire_unlit';
    const fire = world.fireAtTile(image(32, 32, unlit), unlit, 32, hearth);
    world.fires = new Map([[hearth, fire]]);
    world.b.params.fire.cap = 3;
    world.sparkAt = newSparkPlace();
    const { width, height, split } = LIVE_FLAME;
    const picture = { key: `${EFFECTS.campfire.texture}-live-0`, outline: new FlameOutline(1), wood: flameWood([new Uint8ClampedArray(40 * 56 * 4)]), upload: vi.fn() };
    world.effects.liveFlame = () => picture;
    const lit = () => {
      const { bytes } = picture.outline;
      let count = 0;
      for (let i = 3; i < width * split.row * 4; i += 4) if (bytes[i]) count++;
      return count;
    };
    const draw = (tick: number, left: number) => {
      session.tick = tick;
      session.state.player.fires[hearth] = { lit: 0, until: tick + left };
      world.refreshFires(session);
    };
    draw(600, 900);
    // the wood is held at what is left, so the weather alone changes
    const hold = (from: number, left: number) => { for (let t = from; t < from + 6000; t += 50) { session.state.player.fires[hearth].until = t + left; world.answerFires(t, t); } };
    hold(6600, 900);
    expect(fire.pv.texture.key).toBe(picture.key);
    expect(fire.logs.texture.key).toBe(picture.key);
    expect(fire.logs.visible).toBe(true);
    expect(fire.bands.some((band: { visible: boolean }) => band.visible)).toBe(false);
    const size = [fire.pv.scaleX, fire.pv.scaleY], calm = lit(), foot = fire.pv.y;
    expect(size[0]).toBe(size[1]);
    expect(calm).toBeGreaterThan(60);
    const plume = fire.air[0].fireSmoke;
    expect(plume.y).toBeLessThan(fire.pv.y);
    world.windAtFire = () => 2.5;
    world.rainNow = world.rainHeard = 1;
    hold(12600, 900);
    expect([fire.pv.scaleX, fire.pv.scaleY, fire.pv.rotation]).toEqual([...size, 0]);
    expect(lit()).toBeLessThan(calm);
    expect(plume.x).toBeGreaterThan(fire.pv.x);
    // the last wood burns on the same logs, in the same picture at the same size
    world.windAtFire = () => 0;
    world.rainNow = world.rainHeard = 0;
    draw(18600, 400);
    expect(fire.stage).toBe('low');
    hold(18600, 400);
    expect(fire.logs.visible).toBe(true);
    expect(fire.pv.y).toBe(foot);
    expect([fire.pv.scaleX, fire.pv.scaleY]).toEqual(size);
    expect(lit()).toBeLessThan(calm);
    expect(height).toBeGreaterThan(split.foot);
    // burnt out, it shrinks in its picture and is gone
    draw(24600, 0);
    expect(fire.stage).toBe('out');
    for (let t = 24600; t < 24600 + FIRE_OUT_MS; t += 50) world.riseFires(t);
    expect([fire.pv.scaleX, fire.pv.scaleY]).toEqual(size);
    expect(fire.wild.air.strength).toBeLessThan(0.1);
    world.riseFires(24600 + FIRE_OUT_MS);
    expect(fire.pv.visible).toBe(false);
    // lit again, it is whole
    draw(30000, 900);
    expect(fire.stage).toBe('full');
    expect(fire.pv.alpha).toBe(1);
  });

  it('uses the saved burnout time and remembers rain that shortened cooling', () => {
    const { fire, step } = coolingFire();
    app.painted = { hold: new Set() } as unknown as PaintedMount;
    fire.spr.x = 1000;
    expect(step(12000)).toBeUndefined();
    fire.spr.x = 32;
    expect(step(12000)?.fireSmoke?.coolAge).toBe(2000);
    expect(step(10000 + SMOKE_DRY_MS)).toBeUndefined();

    app.painted = undefined;
    const rained = coolingFire();
    rained.world.rainNow = 1;
    for (let t = 10000; t < 14000; t += 16) rained.step(t);
    expect(rained.step(14016)).toBeUndefined();
    rained.world.rainNow = 0;
    expect(rained.step(14300)).toBeUndefined();
  });

  it('shares one eased rain gain across the painted chimneys', () => {
    scene();
    const draw = vi.fn<(frame: { sources: AirSource[] }) => void>();
    const painted = Object.assign(Object.create(PaintedMount.prototype), {
      hold: new Set<string>(), rain: { heard: 0 }, chimneyRain: 0, windWeather: { strength: 1, direction: 0, gustiness: 0 },
      world: { cameras: { main: { worldView: {} } }, airSources: () => [], airZones: () => [], body: { moving: false } },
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
    painted.windWeather.strength = 1.5;
    painted.stepAir(easeMs * 2);
    expect(drifts()).toEqual([WIND_DRIFT.smoke / 2, WIND_DRIFT.smoke / 2]);
    RICH.motion = false;
    painted.stepAir(easeMs * 3);
    expect(draw.mock.lastCall![0].sources).toEqual([]);
  });
});

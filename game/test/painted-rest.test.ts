import type { Bundle } from '@game/kernel';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { BobEnds } from '../src/feel';
import { app } from '../src/app';
import { KeptPress } from '../src/kept-press';
import { ClipPlayer, DEFERRED_CLIPS, type ClipSprite, type ClipVerb } from '../src/clips';
import { RICH } from '../src/config';
import type { Dir } from '../src/input';
import { Bites } from '../src/telegraph';
import { MomentLight } from '../src/moment-light';
import type { PoolCaster } from '../src/painted-pool';
import { StrikeWatch } from '../src/room-strike';
import { WorldScene } from '../src/scenes/world';
import { GainFloats } from '../src/gain-float';
import { Walker, facingFor, type Facing8 } from '../src/walking';

// Use the scene's update and walking methods, with stand-ins for Phaser's rendering objects.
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

const race = 'core/human';
const base = 'core/base-kit:chars/human';
const alt = 'test/looks:chars/human_alt';
const set = 'test/looks:chars/human_alt_coat';
const walk = (stem: string) => `${stem}_down`;
const idle = (stem: string, view: string) => `${stem}_idle_${view}`;
const hit = (view: string) => `${base}_hit_${view}`;
const nothing = () => {};
const empty = () => [];
const initialMotion = RICH.motion;
const params = {
  day_length_ms: 144_000, liftables: {}, gait: { run_div: 2, sneak_mul: 2 },
  load: { base: 100, light_permille: 500, light_step_ms: 360 }, per_point: { might: 0 },
};

beforeEach(() => {
  RICH.motion = true;
  vi.stubGlobal('window', { location: { search: '' } });
});

afterEach(() => {
  RICH.motion = initialMotion;
  delete app.painted;
  delete (app as Partial<typeof app>).controls;
  delete (app as Partial<typeof app>).ui;
  vi.unstubAllGlobals();
});

function harness({ omitAltSide = false } = {}) {
  const sheet: ClipSprite = { url: '', w: 128, h: 128, density: 4, frames: 4 };
  const sprites: Record<string, ClipSprite> = {
    [walk(base)]: sheet, [walk(alt)]: sheet, [walk(set)]: sheet,
    [`${alt}_left`]: sheet, [`${alt}_down_left`]: sheet,
  };
  for (const view of ['front', 'left', 'back'] as const) {
    sprites[hit(view)] = sheet;
    for (const stem of [base, alt, set]) {
      sprites[idle(stem, view)] = {
        ...sheet, normal: true,
        clip: { race, view, verb: 'idle', frame_ms: stem === set ? 200 : 120, anchor: [64, 100],
          ...(stem === base ? {} : { look_sprite: walk(stem) }), ...(stem === set ? { lead: 1 } : {}) },
      };
    }
  }
  sprites[idle(set, 'left') + '_v2'] = {
    ...sheet, clip: { ...sprites[idle(set, 'left')]!.clip!, take: 2, frame_ms: 50 },
  };
  if (omitAltSide) delete sprites[idle(alt, 'left')];
  const ready = new Set(Object.keys(sprites));
  const b = {
    resources: {},
    params, sprites, map: { id: 'test/valley' }, races: { [race]: { sprite: walk(base), sprite_alt: walk(alt), home: [] } },
    items: { 'test/top': { wear: { set: 'test/coat' } }, 'test/legs': { wear: { set: 'test/coat' } } },
  } as unknown as Bundle;
  const s = {
    started: true, advance: nothing, busy: false, tick: 0, pos: [0, 0],
    facing: 'down' as Dir, report: nothing,
    state: { player: { race, look: 0, worn: {}, restored: [], bag: {}, attrs: {} } },
  };
  const player = {
    texture: { key: walk(base) },
    frame: { name: '1', cutX: 128, cutY: 0, cutWidth: 128, cutHeight: 128 },
    flipX: false, active: true, visible: true, alpha: 1, x: 20, y: 20, depth: 20,
    getBounds: () => ({ x: 12, y: 0, width: 16, height: 20, right: 28, bottom: 20 }),
  };
  const draw = vi.fn((key: string, frame: number | undefined, flip: boolean) => {
    player.texture.key = key;
    player.frame.name = String(frame);
    player.frame.cutX = (frame ?? 0) * 128;
    player.flipX = flip;
  });
  let input: [number, number] = [0, 0];
  app.controls = { mode: 'old', vector: () => input, gait: () => 'walk' } as unknown as typeof app.controls;
  app.ui = { blocking: false } as typeof app.ui;
  app.painted = {
    hold: new Set(), afterAdvance: nothing, holdsWalk: () => false,
    woodsCasters: () => undefined, pieceCasters: empty, windowLamps: empty,
    groundLight: () => undefined, standing: empty, bodyLight: () => undefined, noonLight: () => undefined, lampTop: () => undefined,
    stepFolkEdge: nothing, stepEdge: nothing, houseSeed: () => 0, houseDawn: () => undefined, gaitGround: () => undefined, riseOn: () => 0,
  } as unknown as typeof app.painted;
  const noopMethods = Object.fromEntries([
    'animate', 'placeLabels', 'placeHalos', 'placeSmoke',
    'releaseStones', 'chargeFrame', 'dimInCover', 'playSong',
    'workTick', 'stepEndsWork', 'drawFishing', 'drawBusy', 'drawStreak', 'gripFrame', 'updatePrompt', 'haunt',
    'drawBody', 'puffAt', 'arrive',
  ].map((name) => [name, nothing]));
  const world = Object.assign(Object.create(WorldScene.prototype) as Pick<WorldScene, 'update' | 'playerFrame'> & {
    faceFrame(): void;
    playClip(verb: ClipVerb): boolean;
  }, noopMethods, {
    hazards: [],
    kept: new KeptPress(),
    gains: new GainFloats(), groundLit: new Map(), pickupAir: [],
    hopFrame: (_s: unknown, ms: number) => ms,
    b, session: s, player, built: true, look: 'down' as Facing8,
    textures: { exists: (key: string) => ready.has(key) },
    showPlayer: draw, figure: new ClipPlayer(), holdsLarge: (): boolean => false, body: new Walker(),
    bobEnds: new BobEnds(), falling: false, hop: null as object | null, hopAsked: false, lifting: null as object | null,
    auto: null as object | null, blinkUntil: 0, peek: { active: false }, doors: new Map(), fires: new Map(), risingFires: new Set(),
    canWalk: () => true, carryFigure: () => false, stoppedPhase: (_clip: unknown, walked: number) => walked,
    time: { now: 0 }, game: { loop: { rawDelta: 16 } },
    cameras: { main: { worldView: { x: 0, y: 0, right: 100, bottom: 100, width: 100, height: 100 } } },
    strikeWatch: new StrikeWatch(), worldAir: { swayFog: nothing, bakeNextCloud: nothing, drawMist: empty, stepClassicSunDust: nothing }, air: { now: { charge: 0 } }, refreshIn: Infinity, shade: { setFillStyle() { return this; }, setVisible: nothing },
    stillReports: { frame: nothing }, cast: undefined, pool: undefined, people: [],
    momentGlow: new MomentLight(), lamps: [{ x: 20, y: 20, head: 24 }], windows: [],
    kitCasters: empty, townCasters: empty, coversOf: empty, fireLights: empty,
    normals: { of: vi.fn(() => ({})), ahead: () => undefined, awaited: () => false, pump: () => undefined },
    // no GPU: the night's pools, made at the first dark hour, lay nothing here
    renderer: {}, campArt: new Map(), bowls: [], digs: new Map(),
  });
  Object.assign((world as unknown as { wolves: object }).wolves, { placePredators: nothing });
  const shown = () => [player.texture.key, Number(player.frame.name), player.flipX] as const;
  const tick = (time: number, dir: [number, number] = [0, 0]): void => {
    input = dir;
    world.time.now = time;
    world.update(time, 16);
  };
  return { world, s, ready, shown, draw, tick };
}

describe('painted player rest', () => {
  test('a work with no move of its own keeps the look the player stands in, and bends to one on the ground', () => {
    const { world, s, draw } = harness();
    const bar = { clear: () => bar, fillStyle: () => bar, fillRect: () => bar };
    const at = Object.assign(world, { bar }) as unknown as { busyVerb: string; busyMs: number; busyFrom: number; busyBlows?: number };
    const drawBusy = (WorldScene.prototype as unknown as { drawBusy(this: unknown, s: unknown): void }).drawBusy;
    const played = vi.spyOn(world, 'playClip').mockReturnValue(true);
    s.busy = true;
    for (const [verb, bends] of [['light', true], ['craft', false]] as const) {
      Object.assign(at, { busyVerb: verb, busyMs: 1000, busyFrom: 0, busyBlows: undefined });
      draw.mockClear();
      played.mockClear();
      for (const t of [0, 200, 400]) {
        s.tick = t;
        drawBusy.call(world, s);
      }
      expect(played.mock.calls.map(([v]) => v)).toEqual(bends ? ['pickup', 'pickup', 'pickup'] : []);
      expect(draw.mock.calls.some(([key]) => key === walk(base))).toBe(false);
    }
  });

  test('a deferred clip stops the current clip, restores the standing pose and warns once per verb in play', () => {
    const { world, draw, shown } = harness();
    vi.stubEnv('MODE', 'production');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      for (const verb of DEFERRED_CLIPS.keys()) {
        expect(world.playClip('idle')).toBe(true);
        draw(idle(base, 'front'), 2, false);
        expect(world.playClip(verb)).toBe(false);
        expect(world.figure.active).toBe(false);
        expect(shown()).toEqual([idle(base, 'front'), 0, false]);
        expect(world.playClip(verb)).toBe(false);
        expect(warn.mock.calls.filter(([message]) => String(message).includes(`"${verb}"`))).toHaveLength(1);
      }
    } finally {
      warn.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  test('starts each view on cell zero of the effective look, with the gait projection and mirroring', () => {
    const { world, s, shown } = harness();
    window.location.search = '?sets=1';
    for (const stem of [base, alt, set]) {
      s.state.player.look = stem === base ? 0 : 1;
      s.state.player.worn = stem === set ? { top: 'test/top', legs: 'test/legs' } : {};
      for (const [facing, view, flip] of [
        ['down', 'front', false], ['left', 'left', false],
        ['right', 'left', true], ['up', 'back', false],
      ] as const) {
        s.facing = facing;
        world.faceFrame();
        expect(shown()).toEqual([idle(stem, view), 0, flip]);
      }
    }
    s.state.player.worn = {};
    world.look = 'down_right';
    s.facing = facingFor([1, 1], 'right');
    world.faceFrame();
    expect(shown()).toEqual([idle(alt, 'left'), 0, true]);
  });

  test("a newly loaded exact idle replaces the look's walk pose only in the loaded view", () => {
    const { world, s, ready, tick, shown } = harness({ omitAltSide: true });
    const front = idle(alt, 'front');
    s.state.player.look = 1;
    ready.delete(front);
    ready.delete(hit('front'));
    world.faceFrame();
    expect(shown()).toEqual([walk(alt), 1, false]);
    ready.add(hit('front'));
    tick(1000);
    expect(shown()).toEqual([walk(alt), 1, false]);
    ready.add(front);
    tick(1760);
    expect(shown()).toEqual([front, 0, false]);
    s.facing = 'right';
    tick(1776);
    expect(shown()).toEqual([`${alt.replace('_down', '')}_left`, 1, true]);
  });

  test('runs take one at its sheet cadence and wraps behind the lead on the same texture', () => {
    const { s, tick, shown, draw, world } = harness();
    s.state.player.look = 1;
    for (const [time, frame] of [[1000, 0], [1119, 0], [1120, 1], [1479, 3], [1480, 0]] as const) {
      tick(time);
      expect(shown()).toEqual([idle(alt, 'front'), frame, false]);
    }
    expect(draw.mock.calls.filter(([, frame]) => frame === 0)).toHaveLength(2);
    window.location.search = '?sets=1';
    s.state.player.worn = { top: 'test/top', legs: 'test/legs' };
    s.facing = 'left';
    for (const [time, frame] of [[2000, 0], [2199, 0], [2200, 1], [2799, 3], [2800, 1], [3200, 3]] as const) {
      tick(time);
      expect(shown()).toEqual([idle(set, 'left'), frame, false]);
    }
    world.faceFrame();
    expect(shown()).toEqual([idle(set, 'left'), 3, false]);
    s.facing = 'right';
    tick(3216);
    expect(shown()).toEqual([idle(set, 'left'), 0, true]);
  });

  test('each guard leaves the sprite to its owner and rest re-enters on zero, including after reduced motion', () => {
    const { world, s, tick, shown, draw } = harness();
    const guards = [
      [() => { world.falling = true; }, () => { world.falling = false; }],
      [() => { world.hop = {}; }, () => { world.hop = null; }],
      [() => { world.hopAsked = true; }, () => { world.hopAsked = false; }],
      [() => { world.lifting = {}; }, () => { world.lifting = null; }],
      [() => { world.body.moving = true; }, () => { world.body.moving = false; }],
      [() => { s.busy = true; }, () => { s.busy = false; }],
      [() => { world.auto = {}; }, () => { world.auto = null; }],
      [() => { world.figure.start({ key: 'action', flip: false, frames: 2, frame_ms: 120, anchor: [0, 0], fit: 1 }, 0); }, () => { world.figure.stop(); }],
      [() => { world.blinkUntil = 1; }, () => { world.blinkUntil = 0; }],
      [() => { world.holdsLarge = () => true; }, () => { world.holdsLarge = () => false; }],
    ] as const;
    // Isolate the guard checks from walking and action drawing, which would own those ticks.
    Object.assign(world, { walk: nothing, drawClip: nothing });
    const front = idle(base, 'front');
    let time = 0;
    tick(time);
    for (const [on, off] of guards) {
      tick(time += 120);
      expect(shown()).toEqual([front, 1, false]);
      on();
      draw('action', 2, true);
      draw.mockClear();
      tick(time += 16);
      expect(shown()).toEqual(['action', 2, true]);
      expect(draw).not.toHaveBeenCalled();
      off();
      tick(time += 16);
      expect(shown()).toEqual([front, 0, false]);
    }
    tick(time += 120);
    expect(shown()).toEqual([front, 1, false]);
    RICH.motion = false;
    tick(time += 120);
    tick(time += 120);
    expect(shown()).toEqual([front, 0, false]);
    RICH.motion = true;
    tick(time + 16);
    expect(shown()).toEqual([front, 0, false]);
  });

  test('walk, stop, idle, restart and turn all keep the chosen look at their handoffs', () => {
    const { s, tick, shown, draw } = harness();
    s.state.player.look = 1;
    for (const [time, input, key, cell, flip] of [
      [0, [0, 0], idle(alt, 'front'), 0, false],
      [16, [0, 1], walk(alt), 0, false],
      [32, [0, 1], walk(alt), 0, false],
      [48, [0, 0], idle(alt, 'front'), 0, false],
      [168, [0, 0], idle(alt, 'front'), 1, false],
      [184, [0, 1], walk(alt), 0, false],
      [200, [1, 0], `${alt}_left`, 0, true],
      [216, [0, 0], idle(alt, 'left'), 0, true],
      [336, [0, 0], idle(alt, 'left'), 1, true],
    ] as [number, [number, number], string, number, boolean][]) {
      tick(time, input);
      expect(shown()).toEqual([key, cell, flip]);
    }
    expect(draw.mock.calls.every(([key]) => key.startsWith(alt))).toBe(true);
  });

  test('the cast, day normals and night lamp pool read the displayed mirrored pose across repeat light keys', () => {
    const { world, s, tick, shown } = harness();
    s.facing = 'right';
    const key = idle(base, 'left');
    const casts: [number, ...ReturnType<typeof shown>][] = [];
    const normalReads: ReturnType<typeof shown>[] = [];
    const pool = vi.fn((_view, _lights, _options: { casters: PoolCaster[] }) => {});
    Object.assign(world, {
      cast: { update: (minute: number) => casts.push([minute, ...shown()]), of: () => undefined },
      pool: { update: pool },
    });
    world.normals.of.mockImplementation(() => {
      normalReads.push(shown());
      return {};
    });
    for (const [time, day, frame] of [[0, true, 0], [120, false, 1], [240, true, 2], [600, false, 1], [960, true, 0]] as const) {
      s.tick = day ? 0 : params.day_length_ms / 2;
      world.normals.of.mockClear();
      normalReads.length = 0;
      tick(time);
      expect(casts.at(-1)).toEqual([day ? 720 : 0, key, frame, true]);
      expect(world.normals.of).toHaveBeenCalledWith(key);
      expect(normalReads[0]).toEqual([key, frame, true]);
      const casters = pool.mock.lastCall![2].casters;
      if (day) expect(casters).toEqual([]);
      else expect(casters).toMatchObject([{ key: `${key}#${frame}#1`, view: { cutX: frame * 128, flipX: true } }]);
      expect(shown()).toEqual([key, frame, true]);
    }
    expect(casts[0]).toEqual(casts[4]);
    expect(casts[1]).toEqual(casts[3]);
  });

  test('a torch on the ground is the last of the pool\'s lights at night and none of them by day', () => {
    const { world, s, tick } = harness();
    const pool = vi.fn((_view, _lights: { kind: string }[]) => {});
    let torches: object[] = [];
    Object.assign(world, { pool: { update: pool }, preparePools: () => {}, lyingTorches: { any: true, poolLights: () => torches, frame: () => {} } });
    const kinds = (time: number, night: boolean) => {
      s.tick = night ? params.day_length_ms / 2 : 0;
      // the harness never runs the 250 ms refresh that reads the night off the clock
      Object.assign(world, { night: night ? 1 : 0 });
      tick(time);
      return pool.mock.lastCall![1].map((l) => l.kind);
    };
    const before = kinds(0, true);
    expect(before).toContain('lamp');
    torches = [{ x: 30, y: 30, kind: 'torch', seed: 1, share: 1 }];
    // every light that was there keeps its place, so the pool keeps its box
    expect(kinds(120, true)).toEqual([...before, 'torch']);
    expect(kinds(240, false)).toEqual([]);
  });
});

describe("a wolf's bite plays the hit clip on the player's body", () => {
  const frameMs = 50;
  /** The scene with a hit sheet of its own for each view (4 frames of 50 ms) and one for felling; `bite` tells it the kernel's event. */
  function bitten() {
    const h = harness();
    const { world } = h;
    const b = (world as unknown as { b: Bundle }).b;
    const sprites = b.sprites as Record<string, ClipSprite>;
    for (const view of ['front', 'left', 'back'] as const) {
      sprites[hit(view)] = { url: '', w: 128, h: 128, density: 4, frames: 4, clip: { race, view, verb: 'hit', frame_ms: frameMs, anchor: [64, 100] } };
      const fell = `${base}_fell_${view}`;
      sprites[fell] = { url: '', w: 128, h: 128, density: 4, frames: 4, clip: { race, view, verb: 'fell', frame_ms: frameMs, anchor: [64, 100] } };
      h.ready.add(fell);
    }
    (b.params as unknown as { hazard: unknown }).hazard = { predator: { telegraph: { hit_ms: 450 } } };
    app.ui = { blocking: false, meterHit: nothing } as unknown as typeof app.ui;
    const scene = world as unknown as {
      wolves: { bites: Bites; biteDrawn(events: readonly unknown[]): void };
      endWork(w: unknown): void;
      figure: ClipPlayer;
      auto: unknown;
    };
    scene.wolves.bites = new Bites(b);
    const tell = (e: object): void => scene.wolves.biteDrawn([{ e: 'hurt', hp: 90, ...e }]);
    return { ...h, scene, tell, bite: () => tell({ by: 'predator', id: 'test/wolf' }) };
  }

  test('it plays once in the view the player faces, then the standing pose is back', () => {
    for (const [facing, view, flip] of [['down', 'front', false], ['left', 'left', false], ['right', 'left', true], ['up', 'back', false]] as const) {
      const { s, tick, bite, shown } = bitten();
      s.facing = facing;
      tick(0);
      bite();
      expect(shown()).toEqual([hit(view), 0, flip]);
      tick(2 * frameMs);
      expect(shown()).toEqual([hit(view), 2, flip]);
      tick(4 * frameMs);
      expect(shown()[0]).toBe(idle(base, view));
    }
  });

  test('a hurt from anything but a predator plays nothing', () => {
    const { tick, tell, shown } = bitten();
    tick(0);
    for (const by of ['fall', 'pit', 'trap', 'deep_water']) tell({ by, id: 'test/other' });
    expect(shown()[0]).toBe(idle(base, 'front'));
  });

  test('a step ends it on the same frame, and a body on the move keeps its walk', () => {
    const { world, tick, bite, shown, scene } = bitten();
    tick(0);
    bite();
    world.body.moving = true;
    (scene as unknown as { drawClip(now: number): void }).drawClip(frameMs);
    expect(scene.figure.active).toBe(false);
    world.faceFrame();
    const walking = shown();
    bite();
    expect(scene.figure.active).toBe(false);
    expect(shown()).toEqual(walking);
  });

  test('a turn on the spot ends it', () => {
    const { s, tick, bite, shown } = bitten();
    tick(0);
    bite();
    s.facing = 'left';
    tick(frameMs);
    expect(shown()[0]).toBe(idle(base, 'left'));
  });

  test('a second bite does not start it over, a strike under way plays on, and an idle clip gives way', () => {
    const { world, tick, bite, shown } = bitten();
    tick(0);
    expect(world.playClip('idle')).toBe(true);
    bite();
    expect(shown()).toEqual([hit('front'), 0, false]);
    tick(2 * frameMs);
    bite();
    expect(shown()).toEqual([hit('front'), 2, false]);
    world.figure.stop();
    expect(world.playClip('fell')).toBe(true); // a clip that is not the work's own: nobody is at work here
    bite();
    expect(shown()[0]).toBe(`${base}_fell_front`);
  });

  test("work goes on under it: the swing comes back where it would have been, a new unit waits, and the work's end does not cut it", () => {
    const { world, tick, bite, shown, scene } = bitten();
    const fell = `${base}_fell_front`;
    tick(0);
    scene.auto = { node: 'n', kind: 'fell' };
    (world as unknown as { playClip(v: ClipVerb, lasts: number): boolean }).playClip('fell', 1000);
    tick(frameMs);
    bite();
    expect(shown()).toEqual([hit('front'), 0, false]);
    tick(frameMs * 6);
    expect(shown()).toEqual([fell, 2, false]);
    bite();
    (world as unknown as { playClip(v: ClipVerb, lasts: number): boolean }).playClip('fell', 1000);
    expect(shown()[0]).toBe(hit('front'));
    scene.figure.endWork();
    tick(frameMs * 8);
    expect(shown()).toEqual([hit('front'), 2, false]);
    scene.auto = null;
    tick(frameMs * 10);
    expect(shown()[0]).toBe(idle(base, 'front'));
  });

  test('a new unit of any work waits under it, and a bite at work with no work clip showing outlives the end of the work', () => {
    const { world, tick, bite, shown, scene, ready } = bitten();
    const sprites = (world as unknown as { b: Bundle }).b.sprites as Record<string, ClipSprite>;
    const pick = `${base}_pickup_front`;
    sprites[pick] = { ...sprites[`${base}_fell_front`]!, clip: { ...sprites[`${base}_fell_front`]!.clip!, verb: 'pickup' } };
    ready.add(pick);
    tick(0);
    scene.auto = { node: 'n', kind: 'pick' };
    bite();
    expect(shown()).toEqual([hit('front'), 0, false]);
    (world as unknown as { playClip(v: ClipVerb, lasts: number): boolean }).playClip('pickup', 1000);
    expect(shown()[0]).toBe(hit('front'));
    tick(frameMs * 5);
    expect(shown()[0]).toBe(pick);
    world.figure.stop();
    bite();
    scene.figure.endWork();
    scene.auto = null;
    tick(frameMs * 6);
    expect(shown()).toEqual([hit('front'), 1, false]);
  });

  test('none under reduced motion', () => {
    const { tick, bite, shown } = bitten();
    RICH.motion = false;
    tick(0);
    bite();
    expect(shown()[0]).toBe(idle(base, 'front'));
  });
});

/** The figure in a room stands and walks by its sheet's own rule, a night in the cellar's bed is dark before the day's summary opens, and lightning never reaches a room that is closed. */
import { EventEmitter } from 'node:events';
import { sound } from '../src/audio';
import { NaturePlayer } from '../src/audio/nature-player';
import type { NatureFrame, ThunderStrike } from '../src/audio/nature-schedule';
import { RICH } from '../src/config';
import { seedOf } from '../src/flicker';
import type { GameSession } from '../src/session-surface';
import type { Bundle, SpriteInfo } from '@game/kernel';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { app } from '../src/app';
import { RoomScene } from '../src/scenes/room';
import { UI } from '../src/ui/ui';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, { get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub, apply: () => stub });
  const known = { default: stub, Scene: class {}, GameObjects: { Sprite: class {} }, BlendModes: { ADD: 1 }, Loader: { Events: { COMPLETE: 'complete' } } };
  return new Proxy(known as Record<string | symbol, unknown>, { get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub), has: () => true });
});
const shown: (number | undefined)[] = [];
vi.mock('../src/kitart', async (real) => ({ ...(await real<object>()), retex: (_s: unknown, _k: string, frame?: number) => void shown.push(frame), kitSprite: () => ({ x: 0, y: 0, setOrigin() { return this; } }) }));
const opened = vi.fn(() => new Promise<void>(() => undefined));
vi.mock('../src/ui/panels', async (real) => ({ ...(await real<object>()), openDaySummary: () => opened() }));
vi.mock('@game/kernel', async (real) => ({ ...(await real<object>()), isSafe: () => true, walkStepMs: () => 364 }));

afterEach(() => { delete app.session; delete app.world; shown.length = 0; opened.mockClear(); });

/** The room's figure on a sheet of `frames` pictures; `stride`: each pose is walked for 8 art px and the last frame stands. */
function figure(frames: number, stride: boolean) {
  const info = { url: '', w: 16, h: 16, frames, density: 4, ...(stride ? { stride: { travel_mpx: 8000, anchor: [8, 16] } } : {}) } as SpriteInfo;
  const body = { walked: 0, moving: false, frame() { /* the test moves it */ } };
  const room = Object.assign(Object.create(RoomScene.prototype) as object, {
    b: { sprites: { walk: info } } as unknown as Bundle, world: { playerFrame: () => ({ key: 'walk', flip: false }) }, textures: { exists: () => false },
    player: { setFlipX() {}, setOrigin() {} }, body, facing: 'up', look: 'up', drawBody() {}, canControl: () => false, atDoor: () => false,
  }) as unknown as { faceFrame(): void; walk(s: unknown, delta: number): void };
  const at = (walked: number) => { body.walked = walked; body.moving = true; room.walk({ state: {} }, 16); return shown.at(-1); };
  return { room, at };
}

describe('the figure in a room', () => {
  test('stands in the standing pose: the last of a stride sheet, the middle of an older one', () => {
    figure(9, true).room.faceFrame();
    figure(3, false).room.faceFrame();
    expect(shown).toEqual([8, 1]);
  });

  test('walks every pose of a stride sheet by the ground covered, and never the standing one', () => {
    const { at } = figure(9, true);
    expect([0, 8, 16, 24, 32, 40, 48, 56, 64].map(at)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 0]);
  });
});

test("the day's summary waits while the night in the bed passes, and opens once the room is lit", () => {
  const ui = Object.assign(Object.create(UI.prototype) as object, { morning: { day: { n: 1 }, dawn: { e: 'dawn' } }, morningOpen: false, layers: [], titleOpen: false }) as unknown as { tellMorning(): void };
  const room = { sleeping: true };
  Object.assign(app, { session: { started: true, state: { player: { at: [0, 0] } } }, world: { room } });
  ui.tellMorning();
  expect(opened).not.toHaveBeenCalled();
  room.sleeping = false;
  ui.tellMorning();
  expect(opened).toHaveBeenCalledTimes(1);
});

test('lightning seen in a room does not stop the game at the next door: a closed room takes no flash until it is built again', () => {
  let close = (): void => undefined;
  app.ui = { setPrompt() { /* not looked at */ } } as unknown as UI;
  // the strike's picture: once destroyed it must not be touched
  const light = { gone: false, alpha: 0, visible: false, setAlpha: (v: number) => { if (light.gone) throw new TypeError('destroyed'); light.alpha = v; return light; }, setVisible: (v: boolean) => { light.visible = v; return light; } };
  const room = Object.assign(Object.create(RoomScene.prototype) as object, {
    b: { npcs: { keeper: { shop: 'shop' } }, shops: { shop: { interior: 'bare' } } }, npcId: 'keeper', world: { darkness: 1, playerFrame: () => ({ key: 'walk', flip: false }) }, came: 'door',
    grid: { cols: 7, rows: 9, cell: 16, door: 3 }, body: { place() { /* stands */ } }, rings: { reset() { /* none */ } }, cameras: { main: { setBackgroundColor() { /* ink */ }, fadeIn() { /* lit */ } } },
    scale: { width: 100, height: 50, on() { /* resize */ }, off() { /* resize */ } }, events: { once: (_name: string, run: () => void) => void (close = run) },
    textures: { exists: () => false }, shell() { /* walls */ }, drawBody() { /* figure */ }, faceFrame() { /* figure */ }, fit() { /* view */ }, strike: light, strikeMost: 1, flash: 0,
  }) as unknown as { create(): void; setFlash(lift: number): void; ready: boolean };
  room.create();
  expect(room.ready).toBe(true);
  room.setFlash(0.06);
  expect([light.visible, light.alpha > 0]).toEqual([true, true]);
  room.setFlash(0);
  expect(light.visible).toBe(false);
  room.setFlash(0.06);
  // the player walks out: the scene closes, and everything drawn in it is destroyed
  close();
  light.gone = true;
  // the next door: the valley names the room again and lights it in the same frame, a step before it is built
  expect(() => { room.setFlash(0); room.setFlash(0.06); }).not.toThrow();
});

test("everyone in a room is held under white by its fire at night, and drawn in full by day", () => {
  const person = (x: number, y: number) => { const p = { x, y, tintTopLeft: 0xffffff, sets: 0, setTint: (t: number) => { p.tintTopLeft = t; p.sets++; } }; return p; };
  const near = person(104, 64);
  const keeper = person(100, 60);
  const world = { darkness: 1 };
  const room = Object.assign(Object.create(RoomScene.prototype) as object, {
    world, player: near, host: keeper, zoom: 1, glowMost: 0.55, house: {}, b: { sprites: {} },
    burns: { lights: [{ x: 115, y: 52, heart: 14, reach: 104 }], glows: [{ x: 115, y: 52, r: 36, add: [0.4, 0.34, 0.14] }], adds: false, held: [{ x: NaN, y: NaN, dark: NaN }, { x: NaN, y: NaN, dark: NaN }] },
  }) as unknown as { holdSkin(): void };
  Object.defineProperty(room, 'tall', { value: 24 });
  room.holdSkin();
  for (const p of [near, keeper]) expect(p.tintTopLeft & 0xff).toBeLessThan(0xf5);
  // one that stands is not written again
  room.holdSkin();
  expect([near.sets, keeper.sets]).toEqual([1, 1]);
  // and one that walks away is lit again
  const by = near.tintTopLeft;
  near.x = 40;
  room.holdSkin();
  expect(near.tintTopLeft).toBeGreaterThan(by);
  expect(keeper.sets).toBe(1);
  world.darkness = 0;
  room.holdSkin();
  expect([near.tintTopLeft, keeper.tintTopLeft]).toEqual([0xffffff, 0xffffff]);
});

describe('the light of a room by the dark outside', () => {
  const at = (darkness: number, [shade, sun, lamp]: readonly [number, number, number], isLit = true) => {
    const got = { lit: undefined as { night: number; dark: number } | undefined, air: NaN };
    const inside = { lanternUp: 1, heat: 1, points: [], candles: [], breath: 1, hearthBurning: true, data: { px: 2, fire: {} }, step: () => false };
    const room = Object.assign(Object.create(RoomScene.prototype) as object, {
      b: { params: { day_length_ms: 1_200_000 } }, world: { darkness, roomWeather: { shade, sun, lamp } }, house: { room: inside }, seen: {}, nextLook: Infinity, candleGlows: [], glowMost: 1, flash: 0,
      sys: { settings: { visible: true } }, litNow: {}, air: { step: (_time: number, night: number) => { got.air = night; }, fireAt() { /* shadows */ } },
      lit: isLit ? { hearth: { level: 1, light: 1 }, step: (f: { night: number; dark: number }) => { got.lit = { night: f.night, dark: f.dark }; } } : undefined,
    }) as unknown as { daylight(s: unknown, time: number): void };
    room.daylight({ tick: 0 }, 1000);
    return { ...got, lantern: inside.lanternUp };
  };
  const CLEAR = [0, 1, 0] as const;
  const STORM = [0.4, 0, 1] as const;

  test('a storm by day lays the flames of a lit house as far as its own dark, and other rooms keep their lamp', () => {
    expect(at(0, STORM)).toEqual({ lit: { night: 0.4, dark: 0.4 }, air: 0.4, lantern: 1 });
    expect(at(0, STORM, false)).toEqual({ lit: undefined, air: 1, lantern: 1 });
  });

  test('a full night is laid whole under any sky, and a clear evening by its own dark', () => {
    for (const sky of [CLEAR, STORM]) expect(at(1, sky)).toEqual({ lit: { night: 1, dark: 1 }, air: 1, lantern: 1 });
    for (const dark of [0.55, 0.7, 0.9]) expect(at(dark, CLEAR)).toEqual({ lit: { night: dark, dark }, air: dark, lantern: 1 });
    expect(at(0.3, CLEAR)).toMatchObject({ lit: { night: 0, dark: 0.3 }, air: 0, lantern: 0 });
  });
});

describe('the night heard from bed', () => {
  function sleeper({ rain = 0, thunder = undefined as ThunderStrike | undefined, muted = false, slept = true, light = true } = {}) {
    vi.stubGlobal('window', new EventTarget());
    const camera = Object.assign(new EventEmitter(), { fadeOut: vi.fn(), fadeIn: vi.fn() });
    const timer = { remove: vi.fn() };
    const time = { delayedCall: vi.fn((_ms: number, _wake: () => void) => timer) };
    const events = new EventEmitter();
    const morning = vi.fn();
    const close = vi.fn();
    const outside = vi.fn(() => ({ rain, thunder, dawn: undefined, dawnRain: 0 }));
    vi.spyOn(sound, 'muted', 'get').mockReturnValue(muted);
    vi.spyOn(sound, 'sleepAudio').mockReturnValue({ morning, close });
    RICH.light = light;
    const player = { huntPausedMs: 20, asleepUntil: 0 };
    app.session = { state: { player }, sky: () => undefined } as unknown as GameSession;
    app.ui = { sleep: async () => {
      Object.assign(player, { huntPausedMs: 500020, asleepUntil: 1450000 });
      return slept;
    } } as unknown as UI;
    const room = Object.assign(Object.create(RoomScene.prototype) as object, {
      cameras: { main: camera }, time, events, ready: true, scene: { isActive: () => true },
      world: { sleptOutside: outside },
    }) as unknown as { sleep(place: string): Promise<void>; sleeping: boolean };
    return { room, camera, time, timer, events, outside, morning, close };
  }

  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); RICH.light = true; });

  test.each([
    [0, undefined, 500],
    [0.5, undefined, 2600],
    [0.5, { seed: 1 }, 2600],
  ] as const)('holds the dark for the weather it heard (%s, %j)', async (rain, thunder, hold) => {
    const s = sleeper({ rain, thunder: thunder as ThunderStrike | undefined });
    await s.room.sleep('bed');
    expect(s.camera.fadeOut).toHaveBeenCalledWith(500, 27, 26, 46);
    expect(s.outside).not.toHaveBeenCalled();
    s.camera.emit('camerafadeoutcomplete');
    expect(s.outside).toHaveBeenCalledOnce();
    expect(s.outside).toHaveBeenCalledWith(app.session, 950000, 1450000, undefined);
    expect(sound.sleepAudio).toHaveBeenCalledWith(s.outside.mock.results[0]!.value);
    expect(s.time.delayedCall).toHaveBeenCalledWith(hold, expect.any(Function));
    s.time.delayedCall.mock.calls[0]![1]();
    expect(s.morning).toHaveBeenCalledOnce();
    expect(s.camera.fadeIn).toHaveBeenCalledWith(900, 27, 26, 46);
    s.camera.emit('camerafadeincomplete');
    expect(s.close).toHaveBeenCalledOnce();
    expect(s.room.sleeping).toBe(false);
  });

  test.each(['keydown', 'pointerdown'])('%s skips the long hold exactly once', async (event) => {
    const s = sleeper({ rain: 0.5 });
    await s.room.sleep('bed');
    s.camera.emit('camerafadeoutcomplete');
    window.dispatchEvent(new Event(event));
    s.time.delayedCall.mock.calls[0]![1]();
    expect(s.timer.remove).toHaveBeenCalled();
    expect(s.morning).toHaveBeenCalledOnce();
    s.camera.emit('camerafadeincomplete');
  });

  test('closing the scene during the hold ends the audio and cancels the return', async () => {
    const s = sleeper({ rain: 0.5 });
    await s.room.sleep('bed');
    s.camera.emit('camerafadeoutcomplete');
    s.events.emit('shutdown');
    expect(s.close).toHaveBeenCalledOnce();
    expect(s.timer.remove).toHaveBeenCalled();
    expect(s.camera.fadeIn).not.toHaveBeenCalled();
  });

  test.each([{ muted: true }, { slept: false }, { light: false }])('keeps the existing sleep path for %j', async (options) => {
    const s = sleeper(options);
    await s.room.sleep('bed');
    s.camera.emit('camerafadeoutcomplete');
    expect(s.outside).not.toHaveBeenCalled();
    expect(sound.sleepAudio).not.toHaveBeenCalled();
    if (options.muted) expect(s.time.delayedCall).toHaveBeenCalledWith(500, expect.any(Function));
    else expect(s.camera.fadeOut).not.toHaveBeenCalled();
  });
});

test.each([
  [950000, false, false],
  [2150000, true, true],
  [3350000, true, false],
] as const)('replays the saved valley sky at tick %s', async (from, wet, storm) => {
  const { readFileSync } = await import('node:fs');
  const { worldSky } = await import('@game/kernel');
  const { DayAir, sleptWeather } = await import('../src/day-air');
  const map = JSON.parse(readFileSync(new URL('../../content/core/map.json', import.meta.url), 'utf8')).map;
  const length = 1200000;
  const b = { map: { ...map, id: 'core/world' }, params: { day_length_ms: length } } as Bundle;
  const pos = [13, 6] as const;
  const state = { sky: 0 };
  const until = from + 500000;
  function replay() {
    const air = new DayAir(b);
    const read = vi.fn((tick: number) => air.read({ tick, pos, state, sky: () => worldSky(b, state, ...pos, Math.floor(tick / length)).word }));
    const night = sleptWeather(air, from, until, seedOf(b.map.id), read);
    expect(read).toHaveBeenCalledTimes(23);
    expect(read.mock.calls.every(([tick]) => tick > from && tick < until)).toBe(true);
    return night;
  }
  const night = replay();
  expect(night.rain > 0).toBe(wet);
  expect(Boolean(night.thunder)).toBe(storm);
  expect(replay()).toEqual(night);
});

test('the first recorded morning bird follows the sunrise and rain schedule', () => {
  const voice = vi.fn(() => ({}));
  const player = Object.assign(Object.create(NaturePlayer.prototype), { recordings: { voice } }) as NaturePlayer;
  const far = { distance: Infinity, pan: 0 };
  const dawn: NatureFrame = {
    seed: 7, tick: 250000, minute: 300, sunrise: 300, cover: 0,
    meadow: far, water: far, grove: far, at: [0, 0], hunter: Infinity,
    trees: [{ x: 2, y: 0, area: 'wood' }],
  };
  expect(player.morningBird(dawn, 0)).toBeDefined();
  expect(voice).toHaveBeenCalledTimes(1);
  expect(player.morningBird({ ...dawn, minute: dawn.sunrise - 90 }, 0)).toBeDefined();
  expect(player.morningBird({ ...dawn, minute: 1230 }, 0)).toBeUndefined();
  expect(player.morningBird(dawn, 1)).toBeUndefined();
  expect(voice).toHaveBeenCalledTimes(2);
});

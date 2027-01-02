/** The valley's shadows and night pool stand still while a room hides it, and are whole again before it shows (track #88). */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { RICH } from '../src/config';
import { nightAt } from '../src/light';
import { MomentLight } from '../src/moment-light';
import { RoomScene } from '../src/scenes/room';
import { WorldScene } from '../src/scenes/world';
import { GainFloats } from '../src/gain-float';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const bundle = loadBundle();
const day = bundle.params.day_length_ms;
const tickOf = (minute: number): number => (Math.ceil((minute * day) / 1440) + Math.floor(day / 2)) % day;

type Valley = { room?: unknown; wakeOwed: number; readonly valleyRests: boolean; readonly valleyReady: boolean; placeNightPools(s: unknown): void };
function valley(pool: { darkOwed: boolean; mapStands: boolean; update: ReturnType<typeof vi.fn>; prepare: ReturnType<typeof vi.fn> }, visible = false) {
  const view = { x: 0, y: 0, width: 480, height: 270, right: 480, bottom: 270 };
  const w = Object.create(WorldScene.prototype) as Valley;
  Object.assign(w, {
    b: bundle, falling: false, player: { x: 200, y: 150 }, body: { x: 200 * 4, y: 150 * 4 }, digs: new Map(), halos: { open: () => 0 }, stormLamps: 0, stormAhead: false, lamps: [{ x: 210, y: 150, head: 30 }], windows: [], fires: new Map(), campArt: new Map(), bowls: [],
    cameras: { main: { worldView: view, zoom: 4, visible } }, time: { now: 0 }, poolCasters: vi.fn(() => []), townCasters: () => [], momentGlow: new MomentLight(), pool, prepareIn: 0, wakeOwed: 0,
    twinLifts: new Map([[{}, 1.2]]),
    gains: new GainFloats(), groundLit: new Map(), pickupAir: [],
  });
  const at = (minute: number): void => {
    Object.assign(w, { night: nightAt(minute) });
    w.placeNightPools({ tick: tickOf(minute), pos: [0, 0], state: { player: { camp: [], race: 'core/human' } } });
  };
  return { w, at };
}
const poolOf = () => ({ darkOwed: false, mapStands: true, update: vi.fn(), prepare: vi.fn(() => false) });

let light: boolean;
beforeEach(() => {
  light = RICH.light;
  vi.stubGlobal('window', { location: { search: '' } });
  app.painted = {
    hold: new Set<string>(['norim']), windowLamps: () => [], houseSeed: () => 1, houseDawn: () => 390, groundLight: () => undefined, noonLight: () => undefined, lampsOnLight: () => undefined, lampTop: () => undefined, standing: () => undefined, bodyLight: () => undefined,
  } as never;
});
afterEach(() => {
  RICH.light = light;
  delete app.painted;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('the valley rests while a room hides it, the stairs to the cellar included, and not once she is on the way out', () => {
  const { w } = valley(poolOf());
  expect(w.valleyRests).toBe(false);
  w.room = { ready: true, leaving: false, goingOut: false };
  expect(w.valleyRests).toBe(true);
  w.room = { ready: false, leaving: true, goingOut: false }; // the stairs: the room is built again
  expect(w.valleyRests).toBe(true);
  w.room = { ready: true, leaving: true, goingOut: true };
  expect(w.valleyRests).toBe(false);
  const shown = valley(poolOf(), true).w;
  shown.room = { goingOut: false };
  expect(shown.valleyRests).toBe(false);
});

test('the night pool is not laid behind a room, and is again on the way out', () => {
  const pool = poolOf();
  const { w, at } = valley(pool);
  w.room = { goingOut: false };
  at(1320);
  expect(pool.update).not.toHaveBeenCalled();
  expect((w as unknown as { twinLifts: Map<object, number> }).twinLifts.size).toBe(0);
  w.room = { goingOut: true };
  at(1320);
  expect(pool.update).toHaveBeenCalledTimes(1);
  expect(pool.update.mock.calls[0]![1]).not.toHaveLength(0);
});

test('a night that fell behind the room is laid there until its map stands, then rests', () => {
  const pool = { ...poolOf(), mapStands: false };
  const { w, at } = valley(pool);
  w.room = { goingOut: false };
  at(1320);
  expect(pool.update).toHaveBeenCalledTimes(1);
  expect(pool.update.mock.calls[0]![1]).not.toHaveLength(0);
  pool.mapStands = true;
  at(1320);
  expect(pool.update).toHaveBeenCalledTimes(1);
});

test('what the lamps need is still made ahead behind a room, and by day the pool is put out', () => {
  const pool = poolOf();
  const { w, at } = valley(pool);
  w.room = { goingOut: false };
  at(1015);
  expect(pool.update.mock.calls[0]![1]).toHaveLength(0);
  expect(pool.prepare).toHaveBeenCalledTimes(1);
});

test('the valley is ready once its owed updates have run and no piece waits for its first light', () => {
  const pool = poolOf();
  const { w } = valley(pool);
  expect(w.valleyReady).toBe(true);
  w.wakeOwed = 1;
  expect(w.valleyReady).toBe(false);
  w.wakeOwed = 0;
  pool.darkOwed = true;
  expect(w.valleyReady).toBe(false);
});

test('the room holds the dark until the valley is ready, and never past its cap', () => {
  RICH.light = false;
  app.ui = { setPrompt: vi.fn() } as never;
  app.session = undefined as never;
  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const visit = (world: { valleyReady: boolean }) => {
    const onLeave = vi.fn();
    const room = Object.assign(Object.create(RoomScene.prototype), { scene: { stop: vi.fn() }, onLeave, world }) as RoomScene;
    room.leave();
    return { room, onLeave };
  };
  expect(visit({ valleyReady: true }).onLeave).toHaveBeenCalledTimes(1);

  const world = { valleyReady: false };
  const soon = visit(world);
  soon.room.update(0, 16);
  expect(soon.onLeave).not.toHaveBeenCalled();
  world.valleyReady = true;
  soon.room.update(0, 16);
  soon.room.update(0, 16);
  expect(soon.onLeave).toHaveBeenCalledTimes(1);

  const never = visit({ valleyReady: false });
  now += 299;
  never.room.update(0, 16);
  expect(never.onLeave).not.toHaveBeenCalled();
  now += 1;
  never.room.update(0, 16);
  expect(never.onLeave).toHaveBeenCalledTimes(1);
});

test('the shadow layer and its copies ask whether the valley rests', () => {
  // the frame's step is too wide for a stand-in: the two places are held by their text
  const world = readFileSync(new URL('../src/scenes/world.ts', import.meta.url), 'utf8');
  expect(world).toMatch(/else if \(!this\.valleyRests\) this\.cast\?\.update\(/);
  const painted = readFileSync(new URL('../src/painted.ts', import.meta.url), 'utf8');
  expect(painted).toMatch(/if \(!this\.world\.valleyRests\) \{\s+this\.copyShade\(\);\s+this\.copyShadeUnits\(\);/);
});

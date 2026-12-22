/**
 * A painted land's night pools are there because it is night, not because her lantern was lit (track #1204): until 22.12 only `lightLantern` made them, so a night spent in town,
 * where no lantern is ever lit, had no light on the ground under its lamps, its windows and its fires.
 */
import { isNight } from '@game/kernel';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { nightAt, poolHour } from '../src/light';
import { WorldScene } from '../src/scenes/world';

const made = vi.hoisted(() => [] as { lights: { kind: string }[] }[]);
vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});
vi.mock('../src/painted-pool', async (real) => ({
  ...(await real<object>()),
  PaintedPool: class {
    lights: { kind: string }[] = [];
    constructor() { made.push(this); }
    update(_view: unknown, lights: { kind: string }[]): void { this.lights = [...lights]; }
  },
}));

const bundle = loadBundle();
const day = bundle.params.day_length_ms;
/** The first tick of a minute of the day (minuteOfDay, turned round; tick 0 is noon). */
const tickOf = (minute: number): number => (Math.ceil((minute * day) / 1440) + Math.floor(day / 2)) % day;

/** The scene as a fresh page has it in the town: one lamp in view, no lantern lit; `at` runs its light's step at a minute of the day. */
function town() {
  const w = Object.create(WorldScene.prototype) as Record<string, unknown> & { placeLantern(s: unknown): void };
  const view = { x: 0, y: 0, width: 480, height: 270 };
  Object.assign(w, {
    b: bundle, falling: false, lanternFor: undefined, dark: { setVisible() {} }, player: { x: 200, y: 150 },
    lamps: [{ x: 210, y: 150, head: 30 }], windows: [], fires: new Map(), campArt: new Map(), cameras: { main: { worldView: view, zoom: 4 } }, time: { now: 0 },
    poolCasters: vi.fn(() => []), townCasters: () => [],
  });
  const at = (minute: number): void => {
    w['night'] = nightAt(minute);
    w.placeLantern({ tick: tickOf(minute), pos: [0, 0], state: { player: { camp: [], race: 'core/human' } } });
  };
  return { w, at };
}

beforeEach(() => {
  made.length = 0;
  vi.stubGlobal('window', { location: { search: '' } });
  app.painted = {
    hold: new Set<string>(['norim']), windowLamps: () => [], houseSeed: () => 1, houseDawn: () => 390, groundLight: () => undefined, noonLight: () => undefined, standing: () => undefined, bodyLight: () => undefined,
  } as never;
});
afterEach(() => {
  delete app.painted;
  vi.unstubAllGlobals();
});

test('a fresh page at 22:30 in the town, no lantern ever lit: the pools are there and the lamp lays its light', () => {
  const { w, at } = town();
  at(1350);
  expect(w['pool']).toBeDefined();
  expect(made[0]!.lights.map((l) => l.kind)).toEqual(['lamp']);
  // the page's holds reach them as they did
  expect(w['pool']).toMatchObject({ noRim: true, noContact: false });
});

test('the pools are made once, at the first dusk, and none by day', () => {
  const { at } = town();
  for (const m of [450, 720, 989]) at(m);
  expect(made).toHaveLength(0);
  for (const m of [990, 1020, 1200, 1439, 0, 300, 449, 720, 1350]) at(m);
  expect(made).toHaveLength(1);
});

test('every minute of the night, and every minute her lantern can burn, has the pools', () => {
  for (let m = 0; m < 1440; m++) if (nightAt(m) > 0 || isNight(bundle, tickOf(m))) expect(poolHour(m), `minute ${m}`).toBe(true);
});

test('the day after a night gathers no bodies for the pools', () => {
  const { w, at } = town();
  at(1350);
  expect(w['poolCasters']).toHaveBeenCalledTimes(1);
  at(720);
  expect(w['poolCasters']).toHaveBeenCalledTimes(1);
  expect(made[0]!.lights).toEqual([]);
});

test('her lantern is only her own light: lighting it makes no pools', () => {
  const { w } = town();
  Object.assign(w, { session: { state: { player: { race: 'core/human' } }, pos: [0, 0], tick: 0 }, torchHeld: false });
  (w as unknown as { lightLantern(): void }).lightLantern();
  expect(made).toHaveLength(0);
});

test('a full fire lights the ground while the camp-fire loop stands in for its own sprite, at the same place and share', () => {
  const { w, at } = town();
  const fire = (visible: boolean, pvOn: boolean) => ({ spr: { visible, x: 100, y: 120 }, pvOn, stage: 'full' });
  const lit = (f: object): unknown[] => {
    w['fires'] = new Map([['core/a-fire', f]]);
    at(1350);
    return made[0]!.lights.filter((l) => l.kind === 'fire');
  };
  const own = lit(fire(true, false));
  expect(own).toHaveLength(1);
  expect(lit(fire(false, true))).toEqual(own);
  // hidden with nothing in its place, or burnt out: no light
  expect(lit(fire(false, false))).toEqual([]);
  expect(lit({ ...fire(false, true), stage: 'out' })).toEqual([]);
});

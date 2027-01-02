/**
 * The copies of the shadows (the water's, the blades' and the covers' reading of them) are drawn again when a shadow moved and at no other time: the cast shadows count their
 * own changes, and the light's step asks only when the walls' shade moved to another offset. A game minute that changes the light's colour alone copies nothing, under a held
 * sky as under the game's own. Until 02.01 a held sky (the measuring pages and the stills) copied at every game minute.
 */
import { expect, test, vi } from 'vitest';
import { sunAt, sunTableOf } from '../src/cast';
import { dayLit, dayWeight, wallOffset } from '../src/day-light';
import { PaintedMount } from '../src/painted';
import { litAt, lightRowsOf, shearOf } from '../src/painted-table';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const rows = lightRowsOf({ id: 'valley-v1', hourset: 'river' });
const keys = rows.filter((r) => r.sunUp).map((r) => ({ at: `${String(Math.floor(r.minute / 60)).padStart(2, '0')}:${String(r.minute % 60).padStart(2, '0')}`, ...shearOf(r) }));
const sun = { alpha: 100, cap: 400, keys };
const table = sunTableOf(sun);
const lightAt = (m: number): ReturnType<typeof litAt> => dayLit(litAt(rows, m), sunAt(table, m), dayWeight(litAt(rows, m).elev));
const offsetAt = (m: number): string => wallOffset(lightAt(m).wall, table, m).join();

type Mount = Record<string, unknown> & { minute: number; movingSky: boolean; shadeAt: number; world: { cast: { version: number } } };
const run = (name: string, self: object, ...args: unknown[]): void => (PaintedMount.prototype as unknown as Record<string, (...a: unknown[]) => void>)[name]!.apply(self, args);

/** A streamed land with one unit's copy, its light laid by the mount's own step; `copies` counts the times the unit's canvas was drawn again. */
function land(movingSky: boolean): { self: Mount; step: (minute: number) => number } {
  let copies = 0;
  const ctx = { clearRect: () => void copies++, drawImage: () => undefined };
  const light = { color: { set: () => undefined }, setIntensity: () => undefined, setPosition: () => undefined, z: 0 };
  const self = Object.assign(Object.create(PaintedMount.prototype) as Mount, {
    minute: 0, movingSky, rows, hold: new Set<string>(), bundle: { params: { light: { sun } } }, scene: { width: 2560, height: 1792 }, x0: 0, y0: 0,
    world: { gradedRows: undefined, lights: { ambientColor: { set: () => undefined } }, cast: { version: 1, flat: false, canvasBox: () => undefined }, textures: { get: () => ({ getSourceImage: () => ({}) }) } },
    sun: light, litMinute: -1, storm: 0, stormNext: 0, moonLift: 0, sunWeather: 1, sunShare: 1, skyShare: 1, shadeImgs: new Map(), shadeCanvas: new Map(), tiles: { units: [] },
    shadeAt: 0, waterShadeAt: -1, shadeCopied: 0, waterUnits: new Map([['0,0', { unit: { ux: 0, uy: 0, x: 0, y: 0 }, shade: { width: 1280, height: 896, getContext: () => ctx, refresh: () => undefined } }]]),
    minuteNow(this: Mount) { return this.minute; },
    skyLit: (m: number) => lightAt(m),
    dayAt: () => 1,
    coverDepthOf: () => 1,
    lightCover: () => undefined,
    shadeObjects: () => undefined,
  });
  return {
    self,
    /** the clock reaches `minute`, the light is laid, and the frame asks for the copies as every frame does: the copies drawn so far */
    step: (minute: number): number => {
      self.minute = minute;
      run('applyLight', self);
      run('copyShadeUnits', self);
      return copies;
    },
  };
}

/** The first minute after `from` at which the walls' shade lies at the same offset (`same`) or at another. */
const next = (from: number, same: boolean): number => {
  for (let m = from + 1; m < from + 240; m++) if ((offsetAt(m) === offsetAt(from)) === same) return m;
  throw new Error(`no minute after ${from} with ${same ? 'the same' : 'another'} offset`);
};

for (const movingSky of [false, true])
  test(`a game minute with the walls' shade unmoved copies nothing, and one that moved it copies once (${movingSky ? "the game's own sky" : 'a held sky'})`, () => {
    const { self, step } = land(movingSky);
    // the first light lays the walls' shade: one copy
    expect(step(720)).toBe(1);
    const still = next(720, true);
    self.shadeAt = 5;
    expect(step(still)).toBe(1);
    expect(self.shadeAt).toBe(5);
    // the frames between two minutes ask again and get nothing
    expect(step(still)).toBe(1);
    const moved = next(still, false);
    expect(step(moved)).toBe(2);
    expect(self.shadeAt).toBe(-1);
    expect(step(moved)).toBe(2);
    // a cast shadow that moved counts itself
    self.world.cast.version++;
    expect(step(moved)).toBe(3);
  });

test('by night the walls\' shade keeps its place: a whole night of minutes copies nothing after the first', () => {
  const { step } = land(false);
  expect(step(1380)).toBe(1);
  for (let m = 1381; m < 1440; m++) expect(step(m)).toBe(1);
});

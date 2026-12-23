/**
 * Her ring, her contact patch and her shadow lie on the ground while she walks: on the row of the foot that lands, in every gait, race and view. A sheet with a flight in it (both feet
 * in the air) carried them up with the lifted foot (18 screen px in one frame in a side jog), and the walk's bob carried them up with the body (up to 4 art px).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { PNG } from 'pngjs';
import { beforeAll, describe, expect, test, vi } from 'vitest';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

import { app } from '../src/app';
import { SOLE_BELOW_BOTTOM, bottomRow, standSole } from '../src/contact';
import { PaintedMount } from '../src/painted';
import { PaintedPool } from '../src/painted-pool';
import { HER_SHADOW } from '../src/her-shadow';
import type { Sun } from '../src/cast';

/** a person drawn at 50 of its 67 art px on a painted land, world units a 128 px frame; 4 art px a world unit */
const SIZE = 32 * (50 / 67);
const ART = 4;
const ORIGIN = 100 / 128;
/** the lowest opaque rows of a jog with a flight: two landings, the feet up to 12 rows over them between */
const FLIGHT = [112, 112, 108, 103, 100, 104, 109, 111, 112, 112, 107, 103, 100, 105, 109, 111];

type Sole = [number, number];
interface Mount { drawnSole(p: unknown): Sole; gaitGround(p: unknown): Sole | undefined }

/** Every pose of a sheet laid as the scene lays it, the bob (`bob` art px, a pose) and a leap's lift in the drawing's origin; the rows in art px. */
function rows(verb: string, bottoms: readonly number[], bob: (f: number) => number = () => 0, lift = 0): { ring: number[]; cast: number[] } {
  const key = `core:chars/human_${verb}_left`;
  app.bundle = { sprites: { [key]: { w: 128, h: 128, frames: bottoms.length, density: 4, clip: { verb } } } } as never;
  const player = { x: 100, y: 200, originX: 0.5, originY: ORIGIN, displayWidth: SIZE, displayHeight: SIZE, scaleX: SIZE / 128, flipX: false, texture: { key }, frame: { name: '0' } };
  const world = { player, bobNow: 0 };
  const sole = new Map(bottoms.map((b, f) => [String(f), b + SOLE_BELOW_BOTTOM]));
  const soles = [...sole.values()];
  const m = Object.assign(Object.create(PaintedMount.prototype), { world, feetOff: new Map([[key, { x: 0, sole, stand: standSole(soles), land: Math.max(...soles) }]]) }) as Mount;
  const ring: number[] = [];
  const cast: number[] = [];
  bottoms.forEach((b, f) => {
    world.bobNow = bob(f) / ART;
    player.originY = ORIGIN - (bob(f) - lift) / ART / SIZE;
    player.frame.name = String(f);
    ring.push(m.drawnSole(player)[1] * ART);
    // the cast layer's own row: the registered ground, else the frame's bottom edge less what is empty under its lowest row
    const ground = m.gaitGround?.(player);
    cast.push((ground ? ground[1] : player.y + (b / 128 - player.originY) * SIZE) * ART);
  });
  return { ring, cast };
}
const travel = (v: readonly number[]): number => Math.max(...v) - Math.min(...v);

describe('the ground under her does not move while she walks', () => {
  const bob = (f: number): number => -4 * Math.abs(Math.sin((f / 8) * Math.PI));

  test.each(['jog', 'slow_walk', 'run', 'sneak'])('%s: with a flight and a bob the ring, the patch and the shadow keep one row', (verb) => {
    const { ring, cast } = rows(verb, FLIGHT, bob);
    expect(travel(ring)).toBeLessThan(0.001);
    expect(travel(cast)).toBeLessThan(0.001);
  });

  test('the row is the landing foot\'s, where today\'s landing pose has it', () => {
    const land = rows('jog', FLIGHT);
    const own = rows('strike', FLIGHT);
    expect(land.ring[0]).toBeCloseTo(own.ring[0]!, 6);
    expect(land.cast[0]).toBeCloseTo(own.cast[0]!, 6);
  });

  test('another clip keeps the frame\'s own sole, and a leap\'s lift stays in a gait\'s row', () => {
    expect(travel(rows('jump', FLIGHT).ring)).toBeGreaterThan(5);
    expect(rows('jog', FLIGHT).ring[0]! - rows('jog', FLIGHT, () => 0, 6).ring[0]!).toBeCloseTo(6, 6);
  });
});

describe('every gait sheet of the game', () => {
  const dir = new URL('../../content/kit/core/chars/', import.meta.url);
  const sheets = readdirSync(dir).filter((f) => /^(human|elf|skeleton)_(jog|slow_walk|run|sneak)_(front|back|left|right)\.png$/.test(f));
  const lows = new Map<string, number[]>();
  beforeAll(() => {
    for (const f of sheets) {
      const png = PNG.sync.read(readFileSync(new URL(f, dir)));
      const at = (k: number, x: number, y: number): number => png.data[(y * png.width + k * 128 + x) * 4 + 3]!;
      lows.set(f, Array.from({ length: png.width / 128 }, (_, k) => bottomRow(k, 128, 128, at)));
    }
  });

  test('there are some', () => expect(sheets.length).toBeGreaterThan(20));

  test.each(sheets)('%s keeps its ring and its shadow within 1 art px under a 4 px bob', (f) => {
    const verb = /_(jog|slow_walk|run|sneak)_/.exec(f)![1]!;
    const { ring, cast } = rows(verb, lows.get(f)!, (k) => (k % 2 ? -4 : 0));
    expect(travel(ring)).toBeLessThanOrEqual(1);
    expect(travel(cast)).toBeLessThanOrEqual(1);
  });
});

describe('by night, in the pool\'s own light', () => {
  /** her body 8 art px wide, its lowest foot on land row 139 - `up`, her place's row 130 */
  const tex = (up: number) => {
    const w = 8, h = 40;
    const mask = new Uint8Array(w * h).fill(1);
    return { place: `f${up},100,${100 - up}`, full: mask, raster: { x: 100, y: 100 - up, w, h, foot: 130, mask, n: new Float32Array(0), cx: 104, cy: 120, count: w * h, lying: false } };
  };
  const sun: Sun & { light: number } = { up: true, sx: 0.8, sy: 0, length: 0.8, alpha: 1, thick: HER_SHADOW.depth, soft: true, light: 0 };
  interface Pool {
    dropOf(ct: unknown, cs: { below?: number }): number;
    herShadesOf(ct: unknown, suns: unknown[], blur: number, mine: boolean, foot: undefined, round: boolean, drop: number): { key: string; sh: { y: number; h: number } }[];
  }
  const pool = (): Pool =>
    Object.assign(Object.create(PaintedPool.prototype), { boxes: [{}], herShades: new Map(), herShapes: new Map(), counters: { herReuse: 0, herCast: 0, herCastHer: 0 }, verifyKeep: false }) as Pool;

  test('her shade lies where the landing pose lays it, however high the feet are', () => {
    const p = pool();
    const rowsOf = [0, 3, 9].map((up) => {
      const ct = tex(up);
      const drop = p.dropOf(ct, { below: 9 });
      expect(drop).toBe(up);
      return p.herShadesOf(ct, [sun], 0, true, undefined, false, drop)[0]!.sh.y;
    });
    expect(new Set(rowsOf).size).toBe(1);
  });

  test('on another sheet nothing comes down', () => expect(pool().dropOf(tex(9), {})).toBe(0));
});

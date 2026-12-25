import type Phaser from 'phaser';
import { describe, expect, test } from 'vitest';

import { DESK, LAMP } from '../src/room-home';
import {
  CELLAR_LIGHT, GLOW_DEPTH, SHADE_DEPTH, SHADE_FAR, STOVE_LIGHT, WINDOW_GLASS, doorPool, glowBox, glowUnder, nightBox, roomGlow, roomGlowPicture, roomShade, shadeAt, shadeUnder, stairsPool, sunLean, windowLight,
  windowPool,
} from '../src/room-shade';

const lamp = { x: LAMP.x, y: LAMP.flame, heart: LAMP.heart, reach: LAMP.reach };
/** the room up to its beams' outer edge (scenes/room.ts: 7 x 9 tiles of 16, a wall of 4 whose last unit is ink) */
const BOX = nightBox(112, 144, 4);
/** the drawn boards' own colour, and its lightness */
const lightness = ([r, g, b]: readonly number[]) => 0.299 * 158 * r! + 0.587 * 107 * g! + 0.114 * 60 * b!;
const noon = lightness([1, 1, 1]);

describe('a room at night', () => {
  test.each([['the shop, its stove', STOVE_LIGHT, [48, 72]], ["Maru's room, the lantern", lamp, [48, DESK.bottom - 6]]] as const)('%s: dark away from the light, never black, bright beside it', (_name, light, beside) => {
    for (const [x, y] of [[8, 136], [104, 136], [56, 140]] as const) {
      const share = lightness(shadeAt(light, x, y)) / noon;
      expect(share).toBeLessThan(0.3);
      expect(share).toBeGreaterThan(0.22);
    }
    expect(lightness(shadeAt(light, beside[0], beside[1])) / noon).toBeGreaterThan(0.6);
    expect(shadeAt(light, light.x, light.y)[0]).toBeCloseTo(1, 5);
  });

  test('the light only falls away from its heart, and nothing is lifted over its day colour', () => {
    let last = 2;
    for (let d = 0; d <= 140; d += 2) {
      const now = shadeAt(STOVE_LIGHT, STOVE_LIGHT.x, STOVE_LIGHT.y + d);
      expect(now[0]).toBeLessThanOrEqual(last);
      last = now[0];
      now.forEach((v, c) => { expect(v).toBeLessThanOrEqual(1); expect(v).toBeGreaterThanOrEqual(SHADE_FAR[c]! - 1e-9); });
    }
  });

  test('the shade lies over the outer wall, the glows over the shade and the flash over both', () => {
    expect(SHADE_DEPTH).toBeGreaterThan(5000);
    expect(GLOW_DEPTH).toBeGreaterThan(SHADE_DEPTH);
    expect(GLOW_DEPTH).toBeLessThan(5001);
  });

  test('the window is a small cold blue, and the ways out are found in the dark without being lamps', () => {
    const [r, g, b] = shadeAt(windowPool(20, 20), 20, 20);
    expect(b).toBeGreaterThan(1.5 * g);
    expect(g).toBeGreaterThan(r);
    // small: nothing of it a tile away
    expect(shadeAt(windowPool(20, 20), 36, 20)).toEqual([...SHADE_FAR]);
    for (const way of [doorPool(56, 140), stairsPool(56, 140)]) {
      const share = lightness(shadeAt(way, 56, 140)) / lightness(SHADE_FAR);
      expect(share).toBeGreaterThan(1.4);
      expect(lightness(shadeAt(way, 56, 140)) / noon).toBeLessThan(0.5);
    }
    // beside a flame they take nothing from its light
    expect(shadeUnder([lamp, doorPool(lamp.x, lamp.y)], lamp.x, lamp.y)).toEqual(shadeAt(lamp, lamp.x, lamp.y));
  });

  test('the glows of all the flames are one picture, the strongest at each place, no larger than their light and never past the beams', () => {
    const glows = [roomGlow(lamp.x, lamp.y, 36, 0.8), roomGlow(60, 30, 10, 0.4)];
    expect(glowUnder(glows, lamp.x, lamp.y)).toEqual([...glows[0]!.add]);
    expect(glowUnder(glows, 60, 30)[0]).toBeCloseTo(Math.max(glowUnder([glows[0]!], 60, 30)[0], glows[1]!.add[0]), 9);
    expect(glowUnder(glows, 60, 90)).toEqual([0, 0, 0]);
    // the lamp hangs high: its light is cut at the top beam and whole on the other sides
    expect(glowBox(glows, BOX)).toEqual({ x: 12, y: -3, w: 72, h: 49 });
    let data = new Uint8ClampedArray();
    const canvas = (w: number, h: number) => ({ getContext: () => ({ createImageData: () => ({ data: (data = new Uint8ClampedArray(w * h * 4)) }), putImageData() {} }), refresh() {}, setFilter() {} });
    const scene = { textures: { exists: () => false, createCanvas: (_k: string, w: number, h: number) => canvas(w, h) } } as unknown as Phaser.Scene;
    expect(roomGlowPicture(scene, 'room-glow:home', glows, { x: 40, y: 0, w: 16, h: 16 })).toBe('room-glow:home');
    // colour times alpha is what it adds
    const i = (9 * 16 + 8) * 4;
    const want = glowUnder(glows, 48.5, 9.5);
    for (let c = 0; c < 3; c++) expect((data[i + c]! / 255) * (data[i + 3]! / 255)).toBeCloseTo(want[c]!, 2);
  });

  test('outside the beams the night changes nothing', () => {
    expect(BOX).toEqual({ x: -3, y: -3, w: 118, h: 150 });
  });

  test("the cellar's light comes down its stairs: full at their foot, the bed still readable, the far wall darkest, nothing black", () => {
    const at = (x: number, y: number) => shadeAt(CELLAR_LIGHT, x, y)[0]!;
    expect(at(56, 140)).toBeGreaterThan(0.95);
    expect(at(48, 56)).toBeGreaterThan(0.4);
    expect(at(48, 56)).toBeGreaterThan(at(56, 12));
    expect(at(0, 0)).toBeGreaterThanOrEqual(SHADE_FAR[0]);
  });

  test('ten visits make one picture a room, the size of the room and not of the screen', () => {
    const made: [string, number, number][] = [];
    let puts = 0;
    const textures = {
      exists: (key: string) => made.some(([k]) => k === key),
      createCanvas: (key: string, w: number, h: number) => {
        made.push([key, w, h]);
        return { getContext: () => ({ createImageData: () => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: () => void puts++ }), refresh() {}, setFilter() {} };
      },
    };
    const scene = { textures } as unknown as Phaser.Scene;
    for (let i = 0; i < 10; i++) {
      expect(roomShade(scene, 'room-shade:food', STOVE_LIGHT, BOX)).toBe('room-shade:food');
      expect(roomShade(scene, 'room-shade:home', lamp, BOX)).toBe('room-shade:home');
    }
    expect(made).toEqual([['room-shade:food', 118, 150], ['room-shade:home', 118, 150]]);
    expect(puts).toBe(2);
  });
});

describe("the window's light by day", () => {
  /** where the line through two corners of a side meets the row the glass ends on */
  const atGlass = (a: readonly [number, number], b: readonly [number, number]) => a[0] + ((b[0] - a[0]) / (b[1] - a[1])) * (WINDOW_GLASS.foot - a[1]);
  const hours = [6, 9, 12, 15, 18, 20];
  test.each(hours)('at %i:00 every side of the patch and of the beam comes from the glass', (hour) => {
    const { panes, beam } = windowLight(hour);
    expect(panes).toHaveLength(4);
    panes.forEach(([tl, tr, br, bl], i) => {
      const [x0, x1] = WINDOW_GLASS.columns[i < 2 ? 0 : 1];
      expect(atGlass(tl, bl)).toBeCloseTo(x0, 6);
      expect(atGlass(tr, br)).toBeCloseTo(x1, 6);
      expect(tl[1]).toBeGreaterThanOrEqual(48); // on the floor, never on the wall
    });
    expect(atGlass(beam[0], beam[3])).toBeCloseTo(WINDOW_GLASS.columns[0][0], 6);
    expect(atGlass(beam[1], beam[2])).toBeCloseTo(WINDOW_GLASS.columns[1][1], 6);
    expect(beam[2][1]).toBe(Math.max(...panes.map((p) => p[2][1])));
  });
  test('it leans less as the day goes', () => {
    for (let i = 1; i < hours.length; i++) expect(sunLean(hours[i]!)).toBeLessThanOrEqual(sunLean(hours[i - 1]!));
  });
});

import type Phaser from 'phaser';
import { describe, expect, test } from 'vitest';

import { DESK, LAMP } from '../src/room-home';
import { GLOW_DEPTH, SHADE_DEPTH, SHADE_FAR, STOVE_LIGHT, CELLAR_LIGHT, WINDOW_GLASS, glowCrop, nightBox, roomShade, shadeAt, sunLean, windowLight } from '../src/room-shade';

const lamp = { x: LAMP.x, y: LAMP.flame, heart: LAMP.heart, reach: LAMP.reach };
/** the room up to its beams' outer edge (scenes/room.ts: 7 x 9 tiles of 16, a wall of 4 whose last unit is ink) */
const BOX = nightBox(112, 144, 4);
/** the drawn boards' own colour, and its lightness */
const lightness = ([r, g, b]: readonly number[]) => 0.299 * 158 * r! + 0.587 * 107 * g! + 0.114 * 60 * b!;
const noon = lightness([1, 1, 1]);

describe('a room at night', () => {
  test.each([['the shop, its stove', STOVE_LIGHT, [16, 72]], ["Maru's room, the lantern", lamp, [48, DESK.bottom - 6]]] as const)('%s: dark away from the light, never black, bright beside it', (_name, light, beside) => {
    for (const [x, y] of [[8, 136], [104, 136], [56, 140]] as const) {
      const share = lightness(shadeAt(light, x, y)) / noon;
      expect(share).toBeLessThan(0.6);
      expect(share).toBeGreaterThan(0.38);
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

  test('outside the beams the night changes nothing: the shade and the lamp both end at their outer edge', () => {
    expect(BOX).toEqual({ x: -3, y: -3, w: 118, h: 150 });
    const span = 72;
    const part = glowCrop(lamp, span, 144, BOX);
    // back to room units: the lamp hangs high, so its light is cut at the top beam and whole on the other sides
    expect(lamp.y - span / 2 + part.y / 2).toBeCloseTo(-3, 6);
    expect([part.x, part.w]).toEqual([0, 144]);
    expect(part.y + part.h).toBeCloseTo(144, 6);
    expect(glowCrop(STOVE_LIGHT, 40, 80, BOX)).toEqual({ x: 0, y: 0, w: 80, h: 80 });
  });

  test("the cellar's light comes down its stairs: full at their foot, the bed still readable, the far wall darkest, nothing black", () => {
    const at = (x: number, y: number) => shadeAt(CELLAR_LIGHT, x, y)[0]!;
    expect(at(56, 140)).toBeGreaterThan(0.95);
    expect(at(48, 56)).toBeGreaterThan(0.55);
    expect(at(48, 56)).toBeGreaterThan(at(56, 12));
    expect(at(0, 0)).toBeGreaterThanOrEqual(0.4);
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
    expect(atGlass(beam[0], beam[3])).toBeCloseTo(5.4, 6);
    expect(atGlass(beam[1], beam[2])).toBeCloseTo(19.6, 6);
    expect(beam[2][1]).toBe(Math.max(...panes.map((p) => p[2][1])));
  });
  test('the patch of before is refused: its lean was counted from the floor line, so it lay 5 units off the glass at noon', () => {
    const old = (x: number, y: number) => [x + sunLean(12) * (y - 50), y] as const;
    expect(Math.abs(atGlass(old(6, 51.5), old(6, 62.5)) - 5.4)).toBeGreaterThan(5);
  });
  test('it leans less as the day goes', () => {
    for (let i = 1; i < hours.length; i++) expect(sunLean(hours[i]!)).toBeLessThanOrEqual(sunLean(hours[i - 1]!));
  });
});

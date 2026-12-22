import type Phaser from 'phaser';
import { describe, expect, test } from 'vitest';

import { DESK, LAMP } from '../src/room-home';
import { GLOW_DEPTH, SHADE_DEPTH, SHADE_FAR, STOVE_LIGHT, roomShade, shadeAt } from '../src/room-shade';

const lamp = { x: LAMP.x, y: LAMP.flame, heart: LAMP.heart, reach: LAMP.reach };
/** the room and its outer wall (scenes/room.ts: 7 x 9 tiles of 16, a wall of 4) */
const BOX = { x: -4, y: -4, w: 120, h: 152 };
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
    expect(made).toEqual([['room-shade:food', 120, 152], ['room-shade:home', 120, 152]]);
    expect(puts).toBe(2);
  });
});

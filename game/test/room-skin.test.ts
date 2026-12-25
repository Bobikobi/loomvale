import { describe, expect, test } from 'vitest';

import { type RoomGlow, type RoomLight, SHADE_NEAR, glowUnder, roomGlow, shadeUnder } from '../src/room-shade';
import { FAIR_RED, SKIN_CAP, SKIN_RED, shareTint, skinRed, skinShare } from '../src/room-skin';

/** Maru's fire as the room draws it (house-room.ts) */
const FIRE = { x: 112, y: 54 };
const lights: RoomLight[] = [{ ...FIRE, heart: 12, reach: 68 }];
const glows: RoomGlow[] = [roomGlow(FIRE.x, FIRE.y, 50, 0.86)];
const NIGHT = { dark: 1, glow: 1, adds: false };
const glowAt = (g: readonly RoomGlow[], x: number, y: number): number => glowUnder(g, x, y)[0];
/** a person whose soles stand at (x, y): a body's 24 units */
const body = (x: number, y: number) => ({ x: x - 6, y: y - 24, w: 12, h: 24 });

/** the brightest red a skin of `red` shows on any part of the body, of 1 */
function shown(x: number, y: number, share: number, red = SKIN_RED): number {
  let most = 0;
  const b = body(x, y);
  for (let i = 0; i <= 12; i++) {
    for (let j = 0; j <= 24; j++) {
      const at = [b.x + i, b.y + j] as const;
      most = Math.max(most, red * share * shadeUnder(lights, ...at)[0] * (1 + NIGHT.glow * glowAt(glows, ...at)));
    }
  }
  return most;
}

describe("a person's skin by a room's fire", () => {
  test('without the limit the skin burns by the fire; with it no place in the room does', () => {
    expect(shown(104, 64, 1)).toBeGreaterThan(1);
    for (let x = 6; x <= 114; x += 4) {
      for (let y = 40; y <= 88; y += 4) expect(shown(x, y, skinShare(body(x, y), lights, glows, NIGHT))).toBeLessThanOrEqual(SKIN_CAP + 1e-9);
    }
  });

  test("an elf's skin is drawn brighter, and is held under white by its own measure", () => {
    expect([skinRed('core/human'), skinRed('core/elf'), skinRed('core/skeleton')]).toEqual([SKIN_RED, FAIR_RED, FAIR_RED]);
    // by the human's share it would burn
    expect(shown(104, 64, skinShare(body(104, 64), lights, glows, NIGHT), FAIR_RED)).toBeGreaterThan(1);
    for (let x = 6; x <= 114; x += 4) expect(shown(x, 64, skinShare(body(x, 64), lights, glows, NIGHT, FAIR_RED), FAIR_RED)).toBeLessThanOrEqual(SKIN_CAP + 1e-9);
  });

  test('beside the fire they are still as bright as the light allows, and away from it nothing is taken', () => {
    const share = skinShare(body(104, 64), lights, glows, NIGHT);
    expect(share).toBeLessThan(0.95);
    expect(shown(104, 64, share)).toBeGreaterThan(0.95 * SKIN_CAP);
    expect(skinShare(body(40, 80), lights, glows, NIGHT)).toBe(1);
  });

  test('by day nothing is taken', () => {
    expect(skinShare(body(104, 64), lights, glows, { dark: 0, glow: 0, adds: false })).toBe(1);
  });

  test('two glows over one place are the stronger of them, never the sum', () => {
    const two = [glows[0]!, { ...glows[0]!, x: FIRE.x - 10 }];
    expect(glowAt(two, FIRE.x, FIRE.y)).toBe(glowAt(glows, FIRE.x, FIRE.y));
    expect(skinShare(body(112, 64), lights, two, NIGHT)).toBeCloseTo(skinShare(body(112, 64), lights, glows, NIGHT), 2);
  });

  test('a glow that is added keeps the skin under white too', () => {
    const ADDED = { dark: 1, glow: 0.42, adds: true };
    const share = skinShare(body(112, 64), lights, glows, ADDED);
    expect(share).toBeLessThan(1);
    expect(SKIN_RED * share * SHADE_NEAR[0] + ADDED.glow * glowAt(glows, FIRE.x, FIRE.y)).toBeLessThanOrEqual(SKIN_CAP + 1e-9);
  });

  test('the tint is one grey', () => {
    expect(shareTint(1)).toBe(0xffffff);
    expect(shareTint(0.5)).toBe(0x7f7f7f);
  });
});

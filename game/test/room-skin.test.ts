import { describe, expect, test, vi } from 'vitest';

import { madeLightAt } from '../src/made-light';
import { SHADE_NEAR, type RoomLight, shadeUnder } from '../src/room-shade';
import { SKIN_CAP, SKIN_RED, type RoomGlow, glowAt, shareTint, skinShare } from '../src/room-skin';

// made-light.ts loads the engine for its texture; only its fall is read here
vi.mock('phaser', () => ({ default: {} }));

/** Maru's fire as the room draws it: 72 units across, 0.55 of the made light's warm yellow (scenes/room.ts) */
const FIRE = { x: 112, y: 54 };
const lights: RoomLight[] = [{ ...FIRE, heart: 14, reach: 104 }];
const glows: RoomGlow[] = [{ ...FIRE, r: 36, red: (244 / 255) * madeLightAt(0) }];
const NIGHT = { dark: 1, glow: 0.55, adds: false };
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
  test('the glow is the picture the room lays: the made light, by its own fall', () => {
    for (const r of [0, 0.25, 0.5, 0.9, 1, 1.4]) expect(glowAt(glows, FIRE.x + r * 36, FIRE.y)).toBeCloseTo((244 / 255) * madeLightAt(r), 6);
  });

  test('without the limit the skin burns by the fire; with it no place in the room does', () => {
    expect(shown(104, 64, 1)).toBeGreaterThan(1);
    for (let x = 6; x <= 114; x += 4) {
      for (let y = 40; y <= 88; y += 4) expect(shown(x, y, skinShare(body(x, y), lights, glows, NIGHT))).toBeLessThanOrEqual(SKIN_CAP + 1e-9);
    }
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
    const share = skinShare(body(112, 64), lights, glows, { ...NIGHT, adds: true });
    expect(share).toBeLessThan(1);
    expect(SKIN_RED * share * SHADE_NEAR[0] + NIGHT.glow * glowAt(glows, FIRE.x, FIRE.y)).toBeLessThanOrEqual(SKIN_CAP + 1e-9);
  });

  test('the tint is one grey', () => {
    expect(shareTint(1)).toBe(0xffffff);
    expect(shareTint(0.5)).toBe(0x7f7f7f);
  });
});

import { describe, expect, test } from 'vitest';

import { NIGHT_LIGHT_HIGH, SHARE_STEPS, heightLength, herSuns } from '../src/her-shadow';
import { CASTER_LIGHT, PAINTED_POOL } from '../src/light';
import { shadeGroups, shadeLut, shadePatch } from '../src/pool-casters';

// Contact step 3 (track #1204, the manager's rulings of 13.12): every standing thing casts in the night pool from each light that reaches it, the way she does, and a shadow's
// length comes from the light's height: a point light throws a thing `height` tall to d / (high - height) heights out, ending at the pool's edge.

const torch = (x: number, y: number, extra = {}) => ({ x, y, radius: 128, strength: 1, ...extra });

describe('a shadow\'s length from the light\'s height', () => {
  test('a thing under a high light: d / (high - height), longer the farther it stands', () => {
    // a lamp head 16 px up, a thing 8 px tall: 1 px out throws 1/8, 3 px out 3/8
    expect(heightLength(8, 32, 16, 8)).toBe(1);
    expect(heightLength(4, 32, 16, 8)).toBe(0.5);
    expect(heightLength(4, 32, 16, 8)).toBeLessThan(heightLength(12, 32, 16, 8));
  });
  test('a thing as tall as its light or taller casts to the pool\'s edge and never past it', () => {
    // 10 px out in a pool 32 wide, a thing 11 px tall under a light 8 up: the edge is 22 px on, 2 heights
    expect(heightLength(10, 32, 8, 11)).toBe(2);
    expect(heightLength(10, 32, 11, 11)).toBe(2);
    // a lower light's throw past the edge is cut there
    expect(heightLength(20, 32, 12, 10)).toBe(1.2);
    expect(heightLength(32, 32, 16, 8)).toBe(0);
  });
  test('a flame with no height of its own stands at the bodies\' ground height', () => {
    expect(NIGHT_LIGHT_HIGH).toBe(CASTER_LIGHT.groundHigh / 4);
  });
  test('herSuns takes the height for a piece, and her own table without one', () => {
    const lamp = torch(100, 100, { high: 16 });
    const piece = herSuns(108, 100, [lamp], 1, 8);
    expect(piece[0]!.length).toBe(1);
    const her = herSuns(108, 100, [lamp], 1);
    // her table: 0.3 at the light to 1.1 at the edge, 8 px out of 32
    expect(her[0]!.length).toBe(0.5);
    // nearer the post a piece's shadow is shorter (the lamp's shadow is no longer long and flat beside it, #1277)
    expect(herSuns(104, 100, [lamp], 1, 8)[0]!.length).toBeLessThan(piece[0]!.length);
  });
});

describe('shades in groups, composed per group', () => {
  test('touching rectangles share a group, far ones do not', () => {
    const g = shadeGroups([{ x: 0, y: 0, w: 4, h: 4 }, { x: 3, y: 3, w: 4, h: 4 }, { x: 40, y: 0, w: 2, h: 2 }, { x: 6, y: 6, w: 2, h: 2 }]);
    expect(g.map((x) => [...x].sort()).sort((a, b) => a[0]! - b[0]!)).toEqual([[0, 1, 3], [2]]);
  });
  test('two shades of one light over a texel take the stronger share, not their sum', () => {
    const size = 8;
    const grey = (v: number) => (0xff000000 | (v << 16) | (v << 8) | v) >>> 0;
    const boxes = [{ u32: new Uint32Array(size * size).fill(grey(200)), at: [10, 10] as const }];
    const lut = shadeLut(PAINTED_POOL.passes);
    const half = { k: 0, x: 8, y: 8, w: 4, h: 1, s: new Uint8Array(4).fill(SHARE_STEPS / 2) };
    const whole = { k: 0, x: 10, y: 8, w: 4, h: 1, s: new Uint8Array(4).fill(SHARE_STEPS) };
    const p = shadePatch(boxes, size, [half, whole], lut)!;
    const px = (x: number) => p.u32[x - p.x]! & 0xff;
    const one = shadePatch(boxes, size, [half], lut)!;
    expect(px(8)).toBe(one.u32[0]! & 0xff);
    expect(px(10)).toBe(0);
    expect(px(12)).toBe(0);
  });
  test('her shade over a piece\'s shadow already in the box takes the stronger share, on the texel as it was before it', () => {
    const size = 8;
    const grey = (v: number) => (0xff000000 | (v << 16) | (v << 8) | v) >>> 0;
    const lut = shadeLut(PAINTED_POOL.passes);
    const halfOf = (v: number) => lut[(SHARE_STEPS / 2) * 256 + v]!;
    // the box holds a piece's half shadow over its left half: there the texel shows darkened, and the clean one is kept
    const share = new Uint8Array(size * size);
    const clean = new Uint32Array(size * size);
    const u32 = new Uint32Array(size * size).fill(grey(200));
    for (let i = 0; i < size * size; i++) if (i % size < 4) {
      share[i] = SHARE_STEPS / 2;
      clean[i] = grey(200);
      u32[i] = grey(halfOf(200));
    }
    const boxes = [{ u32, at: [10, 10] as const, share, clean }];
    // her half shade across the row: over the piece's half it stays a half, past it it is a half on the lit texel
    const p = shadePatch(boxes, size, [{ k: 0, x: 6, y: 8, w: 8, h: 1, s: new Uint8Array(8).fill(SHARE_STEPS / 2) }], lut)!;
    const px = (x: number) => p.u32[x - p.x]! & 0xff;
    expect(px(7)).toBe(halfOf(200));
    expect(px(12)).toBe(halfOf(200));
    // a whole shade over it is whole
    const q = shadePatch(boxes, size, [{ k: 0, x: 6, y: 8, w: 2, h: 1, s: new Uint8Array(2).fill(SHARE_STEPS) }], lut)!;
    expect(q.u32[0]! & 0xff).toBe(lut[SHARE_STEPS * 256 + 200]!);
  });
});

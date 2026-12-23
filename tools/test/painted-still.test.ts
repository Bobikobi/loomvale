import { describe, expect, test } from 'vitest';
import { grownAlready, regrow, wholeOf } from '../src/painted-still';

describe('the stored still water grown to the painted shore', () => {
  // 10 x 6 texels of 4 scene px: water in the four left columns, the plate's shallows two texels wider, sand after them
  const W = 10;
  const H = 6;
  const px = (f: (x: number, y: number) => readonly number[]): { width: number; height: number; data: Uint8ClampedArray } => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set(f(x, y), (y * W + x) * 4);
    return { width: W, height: H, data };
  };
  const field = px((x, y) => (x < 4 ? (x === 1 && y === 2 ? [4, 0, 0, 255] : [16, 40, 16, 255]) : [0, 0, 0, 0]));
  const ramp = px((x) => (x < 4 ? [200 - 40 * x, 180, 0, 255] : [0, 0, 0, 0]));
  const plate = new Uint8ClampedArray(W * H * 16 * 4);
  for (let y = 0; y < H * 4; y++) for (let x = 0; x < W * 4; x++) plate.set(x < 24 ? [110, 150, 175, 255] : [226, 190, 120, 255], (y * W * 4 + x) * 4);
  const r = regrow(field, ramp, plate, W * 4, H * 4);
  const at = (a: Uint8ClampedArray, x: number, y: number): number[] => [...a.subarray((y * W + x) * 4, (y * W + x) * 4 + 4)];

  test('the shallows are water in the field and in the ramp, the sand is not', () => {
    expect(r.added).toBe(8 * H * 4);
    for (const a of [r.field, r.ramp]) {
      expect(at(a, 5, 3)[3]).toBe(255);
      expect(at(a, 6, 3)[3]).toBe(0);
    }
    expect(at(r.field, 5, 3)[0]).toBe(4); // one texel from the shore
  });

  test('the ramp keeps what it had, the new water takes its neighbour\'s, and a thing standing in the water stays', () => {
    expect(at(r.ramp, 2, 3)).toEqual([120, 180, 0, 255]);
    expect(at(r.ramp, 5, 3)).toEqual([80, 180, 0, 255]);
    expect(at(r.field, 1, 2)[1]).toBe(0);
  });

  test('water far past the old ramp still takes the nearest depth, not none', () => {
    // 40 texels of pale shallows past a bed 4 wide: the clear and the murky reach fill 20 of them, the wet sand's reach 3 more
    const w = 44;
    const tile = (wet: readonly number[]): { width: number; height: number; data: Uint8ClampedArray } => {
      const data = new Uint8ClampedArray(w * 2 * 4);
      for (let i = 0; i < w * 2; i++) if (i % w < 4) data.set(wet, i * 4);
      return { width: w, height: 2, data };
    };
    const shallows = new Uint8ClampedArray(w * 4 * 8 * 4).map((_, i) => [110, 150, 175, 255][i % 4]!);
    const far = regrow(tile([16, 40, 16, 255]), tile([80, 180, 0, 255]), shallows, w * 4, 8);
    expect([...far.ramp.subarray(24 * 4, 24 * 4 + 4)]).toEqual([80, 180, 0, 255]);
  });

  test('a pool the growth joins to a larger water takes its strength, and keeps its depth', () => {
    // columns 0-3 the lake (strength 180), column 6 a pool (strength 25), painted shallows between and one texel past them, then sand
    const wet = (x: number): boolean => x < 4 || x === 6;
    const f = px((x) => (wet(x) ? [16, 40, 16, 255] : [0, 0, 0, 0]));
    const d = px((x) => (wet(x) ? [x === 6 ? 7 : 80, x === 6 ? 25 : 180, 0, 255] : [0, 0, 0, 0]));
    const ground = new Uint8ClampedArray(W * H * 16 * 4);
    for (let y = 0; y < H * 4; y++) for (let x = 0; x < W * 4; x++) ground.set(x < 32 ? [110, 150, 175, 255] : [226, 190, 120, 255], (y * W * 4 + x) * 4);
    const one = regrow(f, d, ground, W * 4, H * 4);
    expect(at(one.ramp, 6, 3)).toEqual([7, 180, 0, 255]);
    expect(at(one.ramp, 7, 3)[1]).toBe(180);
  });

  test('a field that is not this tool\'s own work is taken', () => {
    expect(grownAlready(new Uint8Array([1, 2, 3]))).toBe(false);
  });

  test('a unit whose file is wider than the unit is laid row by row at the file\'s own width', async () => {
    // two units side by side, 4 and 2 wide; the second one's file is padded to 4
    const file = (w: number, base: number): { width: number; height: number; data: Uint8ClampedArray } => ({ width: w, height: 2, data: new Uint8ClampedArray(w * 2 * 4).map((_, i) => base + (i >> 2)) });
    const units = [{ x: 0, y: 0, w: 4, h: 2 }, { x: 4, y: 0, w: 2, h: 2 }] as unknown as Parameters<typeof wholeOf>[0];
    const out = await wholeOf(units, 6, 2, (u) => file(4, u.x ? 100 : 0));
    expect([...out].filter((_, i) => i % 4 === 0)).toEqual([0, 1, 2, 3, 100, 101, 4, 5, 6, 7, 104, 105]);
  });
});

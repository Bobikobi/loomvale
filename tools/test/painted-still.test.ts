import { describe, expect, test } from 'vitest';
import { regrow } from '../src/painted-still';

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
});

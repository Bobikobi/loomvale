import { expect, test } from 'vitest';
import { GROUND_SCENES, groundDarker, type Picture } from '../src/ground-darker-check';

const flat = (v: number, change: Record<number, number> = {}): Picture => {
  const data = new Uint8Array(8 * 4 * 4).fill(v);
  for (const [i, to] of Object.entries(change)) data.fill(to, Number(i) * 4, Number(i) * 4 + 3);
  return { width: 8, height: 4, data };
};
const all = [[0, 0, 8, 4]] as const;

test('a pixel that lost more light than the picture loses to itself is named; one within it, or lighter, is not', () => {
  expect(groundDarker(flat(60), flat(60, { 3: 58 }), flat(60, { 5: 58, 6: 90, 7: 40 }), all)).toEqual({ pixels: 32, own: 2, darker: 1, most: 20 });
  expect(groundDarker(flat(60), flat(60), flat(60), all).darker).toBe(0);
});

test('only the boxes are judged, and a box outside the still or another size is refused', () => {
  expect(groundDarker(flat(60), flat(60), flat(60, { 31: 0 }), [[0, 0, 8, 3]]).darker).toBe(0);
  expect(() => groundDarker(flat(60), flat(60), flat(60), [[4, 0, 8, 4]])).toThrow('outside');
  expect(() => groundDarker(flat(60), flat(60), { ...flat(60), width: 4 }, all)).toThrow('one size');
});

test('every box lies in a 1920 x 1080 still', () => {
  for (const s of GROUND_SCENES) for (const [x, y, w, h] of s.boxes) expect(x >= 0 && y >= 0 && x + w <= 1920 && y + h <= 1080, s.name).toBe(true);
});

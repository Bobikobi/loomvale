/** The trial of start tools that lie on the ground as objects (src/lain.ts): off unless asked, a shade that is darkest under it. */
import { describe, expect, test, vi } from 'vitest';

vi.mock('phaser', () => ({}));
const { edgeShare, lainOf, litEdge, shadeOf } = await import('../src/lain');

const N = 21;
const block = (): Uint8Array => Uint8Array.from({ length: N * N }, (_, k) => (Math.abs((k % N) - 10) <= 3 && Math.abs(Math.floor(k / N) - 10) <= 2 ? 1 : 0));

describe('things that lie on the ground', () => {
  test('only the two asked looks turn it on', () => {
    expect(['', '?groundthings=b', '?groundthings=', '?debug'].map(lainOf)).toEqual([undefined, undefined, undefined, undefined]);
    expect(lainOf('?debug&groundthings=a')).toBe('a');
    expect(lainOf('?groundthings=lit')).toBe('lit');
  });

  test('the shade is darkest under the thing, never over its strongest, and gone at the edge', () => {
    const shade = shadeOf(block(), N, { alpha: 0.6, sigma: 1.5, down: 1 });
    expect(shade[11 * N + 10]).toBeCloseTo(0.6, 5);
    expect(Math.max(...shade)).toBeLessThanOrEqual(0.6 + 1e-6);
    expect(shade[14 * N + 10]!).toBeGreaterThan(shade[6 * N + 10]!);
    expect(shade[0]).toBe(0);
  });

  test('the lit edge is on the thing alone, on its upper side, full at the torch and nothing at the far end', () => {
    const solid = block();
    const right = litEdge(solid, N, 1);
    right.forEach((a, k) => a > 0 && expect(solid[k]).toBe(1));
    expect(right[8 * N + 13]).toBeCloseTo(1, 5);
    expect(right[8 * N + 7]!).toBeLessThan(right[8 * N + 13]!);
    expect(right[8 * N + 7]).toBe(0);
    expect(right[11 * N + 13]).toBe(0);
    expect(litEdge(solid, N, -1)[8 * N + 7]).toBeCloseTo(1, 5);
  });

  test('a thing that stands up is lit down its side toward the torch alone, and not at its base', () => {
    const left = litEdge(block(), N, -1, true);
    expect(left[10 * N + 7]).toBeCloseTo(0.5, 5);
    expect(left[10 * N + 13]).toBe(0);
    expect(left[12 * N + 7]).toBe(0);
  });

  test('a torch lights it from near and not from two tiles', () => {
    expect([0.5, 1, 2, 5].map(edgeShare)).toEqual([1, 1, 0, 0]);
  });
});

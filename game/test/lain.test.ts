/** The trial of start tools that lie on the ground as objects (src/lain.ts): off unless asked, a shade that is darkest under it. */
import { describe, expect, test, vi } from 'vitest';

vi.mock('phaser', () => ({}));
const { lainOf, shadeOf } = await import('../src/lain');

const N = 21;
const block = (): Uint8Array => Uint8Array.from({ length: N * N }, (_, k) => (Math.abs((k % N) - 10) <= 3 && Math.abs(Math.floor(k / N) - 10) <= 2 ? 1 : 0));

describe('things that lie on the ground', () => {
  test('only the two asked looks turn it on', () => {
    expect(['', '?groundthings=t', '?groundthings=', '?debug'].map(lainOf)).toEqual([undefined, undefined, undefined, undefined]);
    expect(lainOf('?debug&groundthings=a')).toBe('a');
    expect(lainOf('?groundthings=b')).toBe('b');
  });

  test('the shade is darkest under the thing, never over its strongest, and gone at the edge', () => {
    const shade = shadeOf(block(), N, { alpha: 0.6, sigma: 1.5, down: 1 });
    expect(shade[11 * N + 10]).toBeCloseTo(0.6, 5);
    expect(Math.max(...shade)).toBeLessThanOrEqual(0.6 + 1e-6);
    expect(shade[14 * N + 10]!).toBeGreaterThan(shade[6 * N + 10]!);
    expect(shade[0]).toBe(0);
  });
});

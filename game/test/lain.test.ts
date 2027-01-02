/** The start tools that lie on the ground as objects (src/lain.ts): a shade that is darkest under them, a lit edge toward a torch. */
import { describe, expect, test, vi } from 'vitest';

vi.mock('phaser', () => ({}));
const { edgeShare, litEdge, shadeOf } = await import('../src/lain');
const { hasPose } = await import('../src/lain-pose');
const { loadBundle } = await import('../../tools/test/helpers/world');
const { startsTool } = await import('../src/mist');

const N = 21;
const block = (): Uint8Array => Uint8Array.from({ length: N * N }, (_, k) => (Math.abs((k % N) - 10) <= 3 && Math.abs(Math.floor(k / N) - 10) <= 2 ? 1 : 0));

describe('things that lie on the ground', () => {
  test('every tool a start lays on the ground has a way to lie', () => {
    const b = loadBundle();
    const tools = Object.values(b.pockets).flatMap((p) => p.ground ?? []).map(({ item }) => b.items[item]!.sprite!);
    expect(tools.length).toBeGreaterThan(2);
    expect(tools.filter((ref) => !hasPose(ref))).toEqual([]);
  });

  test('a start\'s own tool lies so, a hidden find of the same thing does not', () => {
    const b = { pockets: { p: { ground: [{ item: 'a/axe', qty: 1 }] }, q: { ground: [{ item: 'a/staff', qty: 1 }] } } } as unknown as Parameters<typeof startsTool>[0];
    const find = (pocket: string | undefined, tool?: string): Parameters<typeof startsTool>[1] => ({ pocket, tool, finds: [{ item: 'a/axe' }] }) as unknown as Parameters<typeof startsTool>[1];
    expect([find('p'), find('q'), find(undefined), find('p', 'trowel')].map((t) => startsTool(b, t))).toEqual([true, false, false, false]);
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

  test('a torch lights it from near and not from two tiles', () => {
    expect([0.5, 1, 2, 5].map(edgeShare)).toEqual([1, 1, 0, 0]);
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({}));
const { RING, lattice, ringDepth } = await import('../src/target-ring.js');

describe('the mark on the ground', () => {
  it('ties the two rings with straight lines that close on themselves', () => {
    const lines = lattice();
    expect(lines).toHaveLength(2 * RING.corners);
    const radius = ([x, y]: readonly [number, number]) => Math.hypot(x, y);
    for (const [i, [from, to]] of lines.entries()) {
      // every line runs from one ring to the other
      expect(Math.min(radius(from), radius(to))).toBeCloseTo(RING.inner);
      expect(Math.max(radius(from), radius(to))).toBeCloseTo(0.93);
      const next = lines[(i + 1) % lines.length]!;
      expect(next[0][0]).toBeCloseTo(to[0]);
      expect(next[0][1]).toBeCloseTo(to[1]);
    }
  });

  it('lies at its north edge, so what stands further south covers it', () => {
    expect(ringDepth(100, RING.wide)).toBeLessThan(100);
    expect(ringDepth(100, RING.creature)).toBeLessThan(ringDepth(100, RING.wide));
  });

  it('is what both scenes draw, in the place of the arrow', () => {
    for (const scene of ['world', 'room']) {
      const source = readFileSync(new URL(`../src/scenes/${scene}.ts`, import.meta.url), 'utf8');
      expect(source).toContain('new TargetRings(this)');
      expect(source).not.toContain('fx-arrow');
    }
  });
});

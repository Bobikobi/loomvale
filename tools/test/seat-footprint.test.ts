import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { coveringDepths, footprint, type FootprintOptions } from '../src/seat/footprint';

function sample(name: string, options: FootprintOptions) {
  const file = new URL(`../../content/kit/core/props/${name}.png`, import.meta.url);
  const { data, width, height } = PNG.sync.read(readFileSync(file));
  const alpha = (x: number, y: number) => data[(y * width + x) * 4 + 3]!;
  const points = footprint(width, height, alpha, options);
  expect(points.length).toBeGreaterThan(0);
  for (const [x, y] of points) {
    expect(alpha(x, y)).toBeGreaterThanOrEqual(128);
    for (let below = y + 1; below < height; below++) expect(alpha(x, below)).toBeLessThan(128);
  }
  return new Map(points);
}

describe('seat footprint on the kit drawings', () => {
  it('follows the oak roots and leaves out the crown', () => {
    const points = sample('tree_oak', { rest: 'rooted' });
    expect([points.get(44), points.get(52), points.get(84)]).toEqual([110, 116, 108]);
    expect(points.has(36)).toBe(false);
    expect(points.has(92)).toBe(false);
  });

  it('follows the rounded foot of the mossy rock', () => {
    const points = sample('rock_mossy', { rest: 'round' });
    expect([points.get(8), points.get(20), points.get(52)]).toEqual([56, 63, 59]);
    expect(points.has(0)).toBe(false);
  });

  it('keeps the fence posts apart and ignores the rail', () => {
    const points = sample('fence', { supports: [[0, 15], [47, 63]] });
    expect([points.get(8), points.get(56)]).toEqual([59, 62]);
    expect(points.has(32)).toBe(false);
  });

  it('keeps staggered stall legs and ignores the counter and canopy', () => {
    const points = sample('market_stall', { supports: [[7, 16], [57, 68], [108, 116]] });
    expect([points.get(12), points.get(60), points.get(112)]).toEqual([138, 190, 146]);
    expect(points.has(30)).toBe(false);
    expect(points.has(90)).toBe(false);
    expect(points.has(120)).toBe(false);
  });

  it('follows the lying branches and respects gaps in the authored foot line', () => {
    const points = sample('fallen_branches', { rest: 'lying' });
    expect([points.get(4), points.get(12), points.get(28)]).toEqual([30, 31, 24]);
    expect(points.has(0)).toBe(false);
    const authored = sample('fallen_branches', {
      rest: 'lying', footLine: [[[4, 30], [12, 31]], [[24, 30], [28, 24]]],
    });
    expect([authored.get(12), authored.get(28)]).toEqual([31, 24]);
    expect(authored.has(16)).toBe(false);
  });

  it('varies the depth of a buried foot without cutting a straight edge', () => {
    const points = [...sample('rock_mossy', { rest: 'round' })];
    const a = coveringDepths(points, 48, 314159);
    expect(coveringDepths(points, 48, 314159)).toEqual(a);
    expect(coveringDepths(points, 48, 314160)).not.toEqual(a);
    expect(Math.min(...a)).toBeGreaterThanOrEqual(4);
    expect(Math.max(...a)).toBeLessThanOrEqual(8);
    const flatFoot = Array.from({ length: 34 }, (_, x) => [x, 28] as const);
    const joint = coveringDepths(flatFoot, 28, 314159);
    for (let x = 5; x < joint.length; x++) {
      expect(new Set(joint.slice(x - 5, x + 1)).size).toBeGreaterThan(1);
    }
  });
});

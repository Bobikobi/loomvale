import { expect, test } from 'vitest';
import { FALL_HIT, FALL_REST, fallPose } from '../src/tree-fall';

const every = (from: number, to: number) => Array.from({ length: Math.floor((to - from) / 16) + 1 }, (_, i) => fallPose(from + i * 16));

test('a felled tree cracks, holds, cracks again and drops faster and faster', () => {
  expect(fallPose(0).lean).toBe(0);
  const held = every(90, 270).map((p) => p.lean);
  expect(Math.max(...held) - Math.min(...held)).toBeLessThan(1);
  const drop = [800, 950, 1080, 1190, 1290, FALL_HIT].map((t, i, all) => (i ? (fallPose(t).lean - fallPose(all[i - 1]!).lean) / (t - all[i - 1]!) : 0)).slice(1);
  expect(drop).toEqual([...drop].sort((a, b) => a - b));
  // no frame jumps: at sixty drawings a second the lean never moves more than 4 degrees at once
  const all = every(0, FALL_REST + 100);
  for (let i = 1; i < all.length; i++) expect(Math.abs(all[i]!.lean - all[i - 1]!.lean)).toBeLessThan(4);
});

test('the crown is pressed in where it lands, and the shade closes up under the tree', () => {
  expect(fallPose(0)).toMatchObject({ wide: 1, tall: 1, shade: 0, over: 1 });
  const lies = fallPose(FALL_REST);
  expect(lies.wide).toBeCloseTo(0.82, 2);
  expect(lies.over).toBeLessThan(0.02);
  expect(lies.shade).toBeGreaterThan(0.35);
  expect(Math.min(...every(FALL_HIT, FALL_REST).map((p) => p.wide))).toBeLessThan(lies.wide);
  const all = every(0, FALL_REST + 100);
  for (let i = 1; i < all.length; i++) expect(Math.abs(all[i]!.wide - all[i - 1]!.wide)).toBeLessThan(0.05);
});

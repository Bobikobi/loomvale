import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { arrowSpot, topRow } from '../src/target-arrow.js';

describe('the target arrow and the figure', () => {
  const feet = { x: 100, y: 200 };
  const spot = (at: { x: number; y: number }) => arrowSpot(at, feet, 16);

  test('a target right below the figure: the arrow would lie across the body, so it sits over the head, 2 art px clear', () => {
    expect(spot({ x: 100, y: 198 })).toEqual({ x: 100, y: 183.5 });
    expect(spot({ x: 103, y: 190 })).toEqual({ x: 100, y: 183.5 });
  });
  test('beside, above the head or under the feet it stays where the target puts it', () => {
    for (const at of [{ x: 116, y: 198 }, { x: 100, y: 183 }, { x: 100, y: 208 }]) expect(spot(at)).toEqual(at);
  });
  test('the head is the first row of the frame that holds anything', () => {
    const rgba = new Uint8Array(3 * 4 * 4);
    rgba[(2 * 3 + 1) * 4 + 3] = 255;
    expect(topRow(rgba, 3, 4)).toBe(2);
    expect(topRow(new Uint8Array(3 * 4 * 4), 3, 4)).toBe(4);
  });
  test('the scene places the arrow by this rule', () => {
    expect(readFileSync(new URL('../src/scenes/world.ts', import.meta.url), 'utf8')).toContain('arrowSpot(');
  });
});

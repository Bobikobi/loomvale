import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { arrowSpot, inkRows } from '../src/target-arrow.js';

describe('the target arrow and the figure', () => {
  // the sprite's own y is 200: the hair is above it and the soles are 3 below, as the sheets draw it
  const figure = { x: 100, head: 187, soles: 203 };
  const spot = (at: { x: number; y: number }) => arrowSpot(at, figure);
  const overHead = { x: 100, y: 186.5 };

  test('a target right below the figure: the arrow would lie across the body, so it sits over the head, 2 art px clear', () => {
    expect(spot({ x: 100, y: 198 })).toEqual(overHead);
    expect(spot({ x: 103, y: 193 })).toEqual(overHead);
  });
  test('a low target, the arrow only on the shins and feet below the sprite\'s own y: over the head as well', () => {
    expect(spot({ x: 100, y: 209 })).toEqual(overHead);
  });
  test('beside, above the head or under the soles it stays where the target puts it', () => {
    for (const at of [{ x: 116, y: 198 }, { x: 100, y: 186 }, { x: 100, y: 211 }]) expect(spot(at)).toEqual(at);
  });
  test('the hair and the soles are the first and last rows of the frame that hold anything', () => {
    const rgba = new Uint8Array(3 * 5 * 4);
    rgba[(1 * 3 + 1) * 4 + 3] = 255;
    rgba[(3 * 3 + 2) * 4 + 3] = 255;
    expect(inkRows(rgba, 3, 5)).toEqual([1, 4]);
    expect(inkRows(new Uint8Array(3 * 5 * 4), 3, 5)).toEqual([5, 5]);
  });
  test('the scene places the arrow by this rule', () => {
    expect(readFileSync(new URL('../src/scenes/world.ts', import.meta.url), 'utf8')).toContain('arrowSpot(');
  });
});

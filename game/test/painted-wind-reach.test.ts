import { describe, expect, test } from 'vitest';

import { REACH_MARGIN, inReach, leanBoxOf } from '../src/painted-wind.js';

/** Issue #1310: the wind is worked out only for a leaning piece near the camera's view. */
const view = { x: 100, y: 50, right: 100 + 120, bottom: 50 + 67.5 };

describe('the wind reaches only what is near the view', () => {
  test('a box is the sprite from its foot, a lean px wider on each side', () => {
    // 20 x 40 sheet px at 4 to a world px, lean 2: 6 wide in all (3 each side of the foot), 10 high, foot at (50, 30)
    expect(leanBoxOf(50, 30, 20, 40, 2, 4)).toEqual([50 - 3, 30 - 10, 50 + 3, 30]);
  });

  test('inside the view, on its edge and inside the margin count; beyond the margin does not', () => {
    const at = (x: number, y: number): ReturnType<typeof leanBoxOf> => leanBoxOf(x, y, 16, 16, 1, 4);
    expect(inReach(at(150, 100), view)).toBe(true);
    expect(inReach(at(100 - REACH_MARGIN - 1.5, 100), view)).toBe(true);
    expect(inReach(at(100 - REACH_MARGIN - 4, 100), view)).toBe(false);
    expect(inReach(at(220 + REACH_MARGIN + 4, 100), view)).toBe(false);
    expect(inReach(at(150, 50 - REACH_MARGIN - 2), view)).toBe(false);
    expect(inReach(at(150, 117.5 + REACH_MARGIN + 6), view)).toBe(false);
  });

  test('a piece whose crown reaches into the view from below the margin counts', () => {
    // a tall tree standing 40 world px under the view, its top 25 px above its foot: reaches 15 under the edge, inside the margin
    expect(inReach(leanBoxOf(150, 117.5 + 40, 80, 100, 3, 4), view)).toBe(true);
  });
});

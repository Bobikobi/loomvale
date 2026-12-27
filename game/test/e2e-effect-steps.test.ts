import { describe, expect, test } from 'vitest';

import { stepFault, type Look } from '../e2e/effect-steps';

const COUNT = 8;
const MS = 40;
/** an effect looked at every `every` ms from `from` on, as the scene's clock steps it; `late` when each look comes before that page frame's step */
const played = (every: number, from = 0, late = false): Look[] => {
  const looks: Look[] = [];
  for (let age = from; age < COUNT * MS; age += every) looks.push({ age, frame: Math.floor((late ? Math.max(0, age - every) : age) / MS) });
  return looks;
};

describe('the frames of a playing effect, held to its age', () => {
  test('pass at any pace, wherever the looking begins', () => {
    for (const every of [4, 16, 40, 90, 130, 300]) for (const from of [0, 125, 300]) for (const late of [false, true]) {
      if (late && from) continue;
      expect(stepFault(played(every, from, late), COUNT, MS)).toBe('');
    }
    // the red run of #2176: looked at from the fourth frame on, over eight page frames
    expect(stepFault([3, 3, 4, 4, 5, 5, 6, 7].map((frame, i) => ({ frame, age: 125 + i * 23 })), COUNT, MS)).toBe('');
  });

  test('a frame out of order fails, on a fast page and on a slow one', () => {
    for (const every of [16, 90]) {
      const looks = played(every);
      const swapped = looks.map((l, i) => (i === 1 ? { ...l, frame: looks[2]!.frame } : i === 2 ? { ...l, frame: looks[1]!.frame } : l));
      const last = looks.map((l, i) => (i === looks.length - 1 ? { ...l, frame: 0 } : l));
      if (every === 90) expect(stepFault(swapped, COUNT, MS)).not.toBe('');
      expect(stepFault(last, COUNT, MS)).toMatch(/^frame 0 came after/);
    }
  });

  test('a sprite that stands still, runs ahead or shows no frame of its own fails', () => {
    expect(stepFault(played(16).map((l) => ({ ...l, frame: 0 })), COUNT, MS)).toMatch(/was due/);
    expect(stepFault(played(16).map((l) => ({ ...l, frame: Math.min(COUNT - 1, l.frame + 1) })), COUNT, MS)).toMatch(/is due/);
    expect(stepFault([{ frame: 9, age: 400 }], COUNT, MS)).toMatch(/not one of/);
    expect(stepFault([{ frame: Number.NaN, age: 0 }], COUNT, MS)).toMatch(/not one of/);
    expect(stepFault([], COUNT, MS)).toBe('it was never seen');
  });
});

import { describe, expect, test } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { COPY_BEAT_MS, CopyCounts, SOON, meets, nextCopy, type Sides, type Waits } from '../src/tree-copies';
import { seatsOnEarth } from '../src/tree-seat-core';

const T = 16;
const at = (id: string, x: number, y: number): Waits => ({ id, x, y, box: { l: x - 16, t: y - 40, r: x + 16, b: y } });
const VIEW: Sides = { l: 0, t: 0, r: 160, b: 90 };
const line = (standing: Waits[], stumps: Waits[] = [], more: { beat?: boolean; felling?: string } = {}) =>
  nextCopy({ standing, stumps, view: VIEW, x: 80, y: 45, beat: false, ...more });

describe('the line of copies', () => {
  const near = at('near', 300, 45);
  const far = at('far', 900, 45);

  test('between beats nothing is made for a tree that is far off', () => {
    expect(line([near, far], [near])).toBeUndefined();
  });

  test('on the beat the nearest standing tree goes first, and every standing tree before a stump', () => {
    expect(line([far, near], [at('under', 80, 60)], { beat: true })).toEqual({ of: near, stump: false, need: false });
    expect(line([], [far, near], { beat: true })).toEqual({ of: near, stump: true, need: false });
  });

  test('a tree about to come into view goes ahead of the line, without waiting for the beat', () => {
    const soon = at('soon', VIEW.r + SOON, 45);
    expect(line([near, soon], [], { felling: 'near' })).toEqual({ of: soon, stump: false, need: false });
  });

  test('a tree on the screen without its copy goes first and is counted as needed', () => {
    const seen = at('seen', 20, 60);
    expect(line([at('soon', VIEW.r + 20, 45), seen], [], { beat: true })).toEqual({ of: seen, stump: false, need: true });
  });

  test('the stump of the tree under the axe is made at once, far ahead of its turn', () => {
    expect(line([far], [near, far], { felling: 'far' })).toEqual({ of: far, stump: true, need: false });
    expect(line([far], [near], { felling: 'far' })).toBeUndefined();
  });
});

test('the counts keep each reason apart, with its longest copy by name', () => {
  const c = new CopyCounts();
  c.add('beat', 'a', 3);
  c.add('beat', 'b', 7);
  c.add('beat', 'c', 5);
  c.add('load', 'd', 2);
  expect(c.beat).toEqual({ n: 3, ms: 15, longest: 7, of: 'b' });
  expect(c.load).toEqual({ n: 1, ms: 2, longest: 2, of: 'd' });
  expect(c.need.n).toBe(0);
});

test('at her run no oak of the valley comes into view without its copy, whichever way she goes from the wake', () => {
  const b = loadBundle();
  const oaks = Object.entries(b.instances)
    .filter(([, i]) => i.kind === 'resource' && seatsOnEarth(b.resources[i.source]!.sprite))
    .map(([id, i]): Waits => {
      const [x, y] = [(i.x + 0.5) * T, (i.y + 1) * T];
      return { id, x, y, box: { l: x - T, t: y - 3 * T, r: x + T, b: y } };
    });
  expect(oaks.length).toBeGreaterThan(10);
  // the desktop view at three device px an art px, 1920 x 1080, in world units
  const [hw, hh] = [80, 45];
  const { spawn } = b.map;
  const starts = [spawn, ...Object.values(b.pockets).map((p) => p.wake)];
  const step = (T / 182) * (1000 / 60);
  for (const s of starts) for (const to of oaks) {
    let [x, y] = [s.x * T, s.y * T];
    const view = (): Sides => ({ l: x - hw, t: y - hh, r: x + hw, b: y + hh });
    const standing = new Set(oaks.filter((o) => !meets(o.box, view())));
    const far = Math.hypot(to.x - x, to.y - y);
    const [dx, dy] = [((to.x - x) / far) * step, ((to.y - y) / far) * step];
    let since = 0;
    for (let walked = 0; walked < far; walked += step) {
      x += dx;
      y += dy;
      const beat = (since += 1000 / 60) >= COPY_BEAT_MS;
      if (beat) since = 0;
      const next = nextCopy({ standing, stumps: [], view: view(), x, y, beat });
      expect(next?.need ?? false, `from ${s.x},${s.y} to ${to.id}`).toBe(false);
      if (next) standing.delete(next.of);
    }
  }
});

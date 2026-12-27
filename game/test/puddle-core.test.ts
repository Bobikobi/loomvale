import { describe, expect, test } from 'vitest';
import { COLOUR_WIDE, DRY_MARGIN, GRASS, GROUND, MIRROR, NEAR, POOLED, PRINTS, PuddleRings, RINGS, ROUND, WIDE, WetSoles, groundHeights, groundHigh, mirrorBox, mirrorCuts, mirrored, noise2, openBeside, printAlpha, ringLife, shoreOpen, spotWater, waterDepth } from '../src/puddle-core';
import { NO_PUDDLE, PATCH_ART } from '../src/wet-view-core';

const JOINT = groundHigh(0.3, 0.45);
const SLAB = groundHigh(0.75, 0.6);
const under = (fill: number, high: number): boolean => waterDepth(fill, 100, 100, high) > POOLED;

describe('where the water lies', () => {
  test('a dark joint fills before a pale stone, and a full spot leaves the raised stone dry', () => {
    expect(JOINT).toBeLessThan(SLAB);
    expect(under(0.2, JOINT)).toBe(true);
    expect(under(0.2, SLAB)).toBe(false);
    const first = (high: number): number => Array.from({ length: 101 }, (_, i) => i / 100).find((f) => under(f, high)) ?? 2;
    expect(first(JOINT)).toBeLessThan(first(groundHigh(0.5, 0.5)));
    expect(first(groundHigh(0.5, 0.5))).toBeLessThan(first(SLAB));
  });

  test('a height stays within its bounds', () => {
    for (let a = 0; a <= 1; a += 0.1) for (let b = 0; b <= 1; b += 0.1) {
      expect(groundHigh(a, b)).toBeGreaterThanOrEqual(GROUND.sink);
      expect(groundHigh(a, b)).toBeLessThanOrEqual(GROUND.top + GROUND.rise);
    }
  });

  test('a patch read in one go has each point\'s own height, and past the picture\'s edge its last column answers', () => {
    const side = 8;
    const S = side + 2 * ROUND;
    const edge = S - 5;
    const rgba = Uint8ClampedArray.from({ length: S * S * 4 }, (_, i) => (Math.imul(i + 1, 2654435761) >>> 24) * (i % 4 === 1 ? 0.7 : 1));
    const ax = Int32Array.from({ length: S }, (_, i) => Math.min(edge, i));
    const ay = Int32Array.from({ length: S }, (_, i) => i);
    const got = groundHeights(rgba, side, ax, ay);
    const read = (list: readonly (readonly number[])[], i: number, j: number, c: number): number =>
      list.reduce((a, [x, y, w = 1 / list.length]) => a + (rgba[(ay[j + ROUND + y!]! * S + ax[i + ROUND + x!]!) * 4 + c]! / 255) * w, 0);
    let green = 0;
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      const near = [0, 1, 2].map((c) => read(NEAR, i, j, c));
      const wide = [0, 1, 2].map((c) => read(WIDE, i, j, c));
      const [r, g, b] = near.map((v, c) => v + (wide[c]! - v) * COLOUR_WIDE) as [number, number, number];
      const light = (v: number[]): number => 0.299 * v[0]! + 0.587 * v[1]! + 0.114 * v[2]!;
      const grass = g - r > -0.02 || 2 * g - r - b > 0.125;
      if (grass) green++;
      expect(got[j * side + i]).toBeCloseTo(grass ? GRASS : groundHigh(light(near), light(wide)), 5);
    }
    expect(green).toBeGreaterThan(0);
    expect(green).toBeLessThan(side * side);
  });

  test('the light close by is a whole mean, and one pale pixel in it is no stone', () => {
    expect(NEAR.reduce((a, [, , w]) => a + w, 0)).toBeCloseTo(1);
    expect(Math.max(...NEAR.map(([, , w]) => w))).toBeLessThan(0.06);
  });

  test('the spot reads its patches: full in the middle of full ones, none far from any', () => {
    expect(spotWater(() => 255, 500, 500)).toBeCloseTo(1);
    expect(spotWater((x) => (x > 100 ? 255 : 0), 500, 500)).toBe(0);
  });

  test('beside what takes no puddle no shore runs straight for more than 24 art px, were all the ground round it flooded, and none lies on it', () => {
    // no rain floods it all; what a full rain leaves is held to 16 on the painting itself (wet-shores.test.ts)
    const straightest = (open: (x: number, y: number) => number, [x0, y0, x1, y1]: readonly [number, number, number, number]): number => {
      const P = 40;
      const [w, h] = [x1 - x0 + 2 * P, y1 - y0 + 2 * P];
      // water half a full low spot deep, by the painted shader's own rule
      const wet = Uint8Array.from({ length: w * h }, (_, k) => {
        const o = open(x0 - P + (k % w) + 0.5, y0 - P + Math.floor(k / w) + 0.5);
        return 0.5 * o - (1 - o) > 0 ? 1 : 0;
      });
      let most = 0;
      const walk = (n: number, m: number, at: (i: number, j: number) => number): void => {
        for (let i = 1; i < n; i++) for (let j = 0, run = 0; j < m; j++) most = Math.max(most, (run = at(i, j) !== at(i - 1, j) ? run + 1 : 0));
      };
      walk(w, h, (i, j) => wet[j * w + i]!);
      walk(h, w, (i, j) => wet[i * w + j]!);
      return most;
    };
    for (const r of NO_PUDDLE['valley-v1']!) {
      expect(straightest((x, y) => openBeside([r], x, y), r)).toBeLessThanOrEqual(24);
      for (let x = r[0]; x <= r[2]; x += 3) for (let y = r[1]; y <= r[3]; y += 3) expect(openBeside([r], x, y)).toBeLessThan(0.2);
      // refused: the margin there was, a plain 8 px round the rectangle
      const plain = (x: number, y: number): number => {
        const t = Math.max(0, Math.min(1, (Math.max(r[0] - x, x - r[2], r[1] - y, y - r[3]) + 2) / 10));
        return t * t * (3 - 2 * t);
      };
      expect(straightest(plain, r)).toBeGreaterThan(24);
    }
  });

  test('the short way to the share beside what takes no puddle, which passes a far rectangle by, answers as the long one', () => {
    const rects = NO_PUDDLE['valley-v1']!;
    const long = (x: number, y: number): number => {
      const margin = (noise2(x / 9 + 7.3, y / 9 + 7.3) * 0.6 + noise2(x / 23 + 2.9, y / 23 + 2.9) * 0.4) * DRY_MARGIN;
      return rects.reduce((open, [x0, y0, x1, y1]) => {
        const [dx, dy] = [Math.max(x0 - x, x - x1), Math.max(y0 - y, y - y1)];
        const t = Math.max(0, Math.min(1, (Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - margin + 2) / 10));
        return open * (t * t * (3 - 2 * t));
      }, 1);
    };
    const wrong: string[] = [];
    let [far, near] = [0, 0];
    for (let y = 1.5; y < 1792; y += 5) {
      for (let x = 0.5; x < 2483; x += 5) {
        const want = long(x, y);
        if (openBeside(rects, x, y) !== want) wrong.push(`${x},${y}`);
        if (want === 1) far++;
        else near++;
      }
    }
    expect(wrong).toEqual([]);
    expect(far).toBeGreaterThan(1000);
    expect(near).toBeGreaterThan(1000);
  });

  test('a bank drains: nothing beside water, all of it far from it', () => {
    const alpha = new Uint8Array(100 * 100);
    for (let y = 0; y < 100; y++) for (let x = 0; x < 20; x++) alpha[y * 100 + x] = 255;
    const mask = { w: 100, h: 100, scale: 4, alpha };
    expect(shoreOpen(mask, 100, 200)).toBe(0);
    expect(shoreOpen(mask, 300, 200)).toBe(1);
    expect(shoreOpen(mask, 40, 200)).toBe(0);
  });
});

describe('what touches it', () => {
  test('a ring grows, weakens and goes; at most RINGS are laid, drops after the rings', () => {
    const r = new PuddleRings();
    r.add(10, 20, 11, 0);
    expect(r.lay(100)).toBe(1);
    const early = [...r.now.slice(0, 4)];
    r.lay(500);
    expect(r.now[2]).toBeGreaterThan(early[2]!);
    expect(r.now[3]).toBeLessThan(early[3]!);
    expect(r.lay(ringLife(11))).toBe(0);
    for (let i = 0; i < RINGS + 3; i++) r.add(i, 0, 5, 1000);
    expect(r.lay(1000, [1, 2, 3, 1])).toBe(RINGS);
  });

  test('a foot in water splashes; after it the soles print PRINTS.steps times, each fainter, and the prints go', () => {
    const soles = new WetSoles();
    const wet: number[] = [];
    const step = (x: number, t: number) => soles.step(x, 50, x, 64, t, (px) => px < 100, (px) => wet.push(px));
    for (let x = 0; x <= 600; x += 8) step(x, x);
    expect(wet).toHaveLength(3);
    expect(soles.prints).toHaveLength(PRINTS.steps);
    expect(soles.prints.map((p) => p.wet)).toEqual([...soles.prints.map((p) => p.wet)].sort((a, b) => b - a));
    expect(soles.prints[0]!.left).not.toBe(soles.prints[1]!.left);
    expect(printAlpha(soles.prints[0]!, 600 + PRINTS.life)).toBe(0);
    step(600, 600 + PRINTS.life);
    expect(soles.prints).toHaveLength(0);
  });

  test('a body set down elsewhere prints nothing on the way', () => {
    const soles = new WetSoles();
    let hit = 0;
    soles.step(0, 0, 10, 64, 0, () => true, () => hit++);
    soles.step(5000, 0, 5010, 64, 16, () => true, () => hit++);
    expect(hit).toBe(0);
  });
});

describe('the mirror', () => {
  const water = (x: number, y: number): number => (x >= 4 && x < 8 && y >= 4 && y < 6 ? 255 : 0);
  const view = { x: 0, y: 0, w: 20, h: 12 };

  test('its box covers the puddles in view, one texel an art px while it can; none without water', () => {
    expect(mirrorBox(() => 0, view)).toBeUndefined();
    expect(mirrorBox(water, view)).toEqual({ x: 3 * PATCH_ART, y: 3 * PATCH_ART, side: MIRROR, scale: 1 });
    expect(mirrorBox(() => 1, { x: 0, y: 0, w: 40, h: 10 })!.scale).toBeLessThan(1);
  });

  test('takes the pieces whose picture falls on the water, at most `max`, back to front', () => {
    const box = mirrorBox(water, view)!;
    const on = { x: 140, y: 20, w: 40, h: 110, foot: 128 };
    const nearer = { x: 150, y: 100, w: 40, h: 50, foot: 150 };
    const off = { x: 400, y: 20, w: 40, h: 110, foot: 128 };
    const below = { x: 140, y: 220, w: 40, h: 80, foot: 300 };
    expect(mirrored([nearer, off, below, on], box, water)).toEqual([on, nearer]);
    expect(mirrored([nearer, on], box, water, 1)).toHaveLength(1);
  });
});

describe('a piece cut by the rows it stands on', () => {
  test('one row needs no cut; each part hangs from its own row, and ground painted into the piece from none', () => {
    expect(mirrorCuts(10, 9, () => 8)).toBeUndefined();
    const cuts = mirrorCuts(16, 16, (x, y) => (x >= 8 && y >= 8 ? undefined : x < 8 ? 15 : 7))!;
    expect(cuts).toEqual([
      { x0: 0, y0: 0, x1: 8, y1: 16, ground: 15 },
      { x0: 8, y0: 0, x1: 16, y1: 8, ground: 7 },
    ]);
  });
});

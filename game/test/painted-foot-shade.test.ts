import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { sunAt, sunTableOf } from '../src/cast';
import { dayLit, dayWeight } from '../src/day-light';
import { isMassPiece } from '../src/painted-cover';
import { FOOT_POINTS, FootShade, Kept, SHADE_MINUTES, ShadeShare, pointInShade, type FootPiece } from '../src/painted-foot-shade';
import { litAt, lightRowsOf, shadeTint, shearOf } from '../src/painted-table';

type Solid = (j: number, row: number, col: number) => boolean;
const NIGHT_AND_DAY = Array.from({ length: 1440 }, (_, m) => m);
const rows = lightRowsOf({ id: 'valley-v1', hourset: 'river' });

/** The rule as it was before (every piece against every other), and the pairs it looked at. */
function everyPair(objs: readonly FootPiece[], l: { sq: number; sl: number }, mass: readonly boolean[], solid: Solid): { out: Uint8Array; pairs: number } {
  const out = new Uint8Array(objs.length);
  let pairs = 0;
  const boxes = objs.map((o) => {
    const sh = Math.max(1, Math.trunc(o.h * l.sq));
    return { sh, run: Math.trunc(sh * l.sl * 1.9), px: o.x0, py: o.fy - sh + 1 + Math.trunc(o.h * 0.03) };
  });
  objs.forEach((o, i) => {
    for (let j = 0; j < objs.length && !out[i]; j++) {
      pairs++;
      if (j === i || mass[j] || mass[i]) continue;
      const b = boxes[j]!;
      const q = objs[j]!;
      const yy = o.fy - b.py;
      const xx = o.fx - b.px;
      if (yy < 0 || yy >= b.sh || xx < 0 || xx >= q.w + b.run + 2) continue;
      const sx = Math.floor(xx + (b.run * yy) / b.sh - b.run);
      const sy = Math.floor((yy * q.h) / b.sh);
      if (sx < 0 || sx >= q.w || sy < 0 || sy >= q.h) continue;
      if (solid(j, sy, sx)) out[i] = 1;
    }
  });
  return { out, pairs };
}

/** The land's light at a minute, as applyLight takes it. */
const keys = rows.filter((r) => r.sunUp).map((r) => ({ at: `${String(Math.floor(r.minute / 60)).padStart(2, '0')}:${String(r.minute % 60).padStart(2, '0')}`, ...shearOf(r) }));
const table = sunTableOf({ alpha: 100, cap: 400, keys });
const lightAt = (m: number): ReturnType<typeof litAt> => dayLit(litAt(rows, m), sunAt(table, m), dayWeight(litAt(rows, m).elev));

/** Both rules at every minute of the day: the minutes whose tints differ, the feet ever shaded, and the pairs of each a minute. */
function wholeDay(objs: readonly FootPiece[], mass: readonly boolean[], solid: Solid): { differ: number[]; shaded: number; before: number; after: number } {
  const now = new FootShade(objs);
  const differ: number[] = [];
  let shaded = 0;
  let before = 0;
  let after = 0;
  for (const m of NIGHT_AND_DAY) {
    const l = lightAt(m);
    const was = everyPair(objs, l, mass, solid);
    const is = now.at(l, mass, solid);
    before += was.pairs;
    after += now.pairs;
    const tint = (s: number): string => shadeTint(l, 1 - s * l.al * 0.85).join();
    const [lit, dark] = [tint(0), tint(1)];
    for (let i = 0; i < objs.length; i++) {
      shaded += is[i]!;
      if ((was.out[i] ? dark : lit) !== (is[i] ? dark : lit) || was.out[i] !== is[i]) {
        differ.push(m);
        break;
      }
    }
  }
  return { differ, shaded, before: before / 1440, after: after / 1440 };
}

describe('a foot in another piece\'s shadow', () => {
  test('a made land: the same feet and tints as every pair tested, at all 1,440 minutes', () => {
    // a small fixed generator: pieces of many sizes crowded on a small land, a hole in each silhouette, a mass piece now and then, feet that share a column
    let seed = 7;
    const r = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
    const objs = Array.from({ length: 140 }, () => {
      const w = 4 + r(120);
      const h = 4 + r(160);
      const x0 = r(700) - 20;
      const y0 = r(400) - 20;
      return { x0, w, h, fx: x0 + (w >> 1), fy: y0 + h - r(4) };
    });
    const mass = objs.map((_, i) => i % 17 === 0);
    const got = wholeDay(objs, mass, (j, row, col) => (row * 5 + col * 3 + j) % 7 > 2);
    expect(got.differ).toEqual([]);
    expect(got.shaded).toBeGreaterThan(1000);
    expect(got.after).toBeLessThan(got.before / 2);
  }, 60_000);

  // the valley's own files are not in git: where they are on the disk, the rule is held on the land itself
  const land = new URL('../public/painted/valley-v1/', import.meta.url);
  test.skipIf(!existsSync(new URL('scene.json', land)))('the valley: the same feet and tints at all 1,440 minutes, on a tenth of the pairs', () => {
    const scene = JSON.parse(readFileSync(new URL('scene.json', land), 'utf8')) as {
      width: number; height: number; objects: (FootPiece & { masspart?: boolean })[];
      tiles: { units: { alpha: string; layers: { name: string; w: number }[] }[]; pieces: [number, number, number][] };
    };
    const sheets = scene.tiles.units.map((u) => ({ a: inflateSync(readFileSync(new URL(u.alpha, land))), w: u.layers.find((l) => l.name === 'objects')!.w }));
    const solid: Solid = (j, row, col) => {
      const [u, x, y] = scene.tiles.pieces[j]!;
      return sheets[u]!.a[(y + row) * sheets[u]!.w + x + col]! >= 128;
    };
    const got = wholeDay(scene.objects, scene.objects.map((o) => isMassPiece(o, scene as never)), solid);
    expect(got.differ).toEqual([]);
    expect(got.shaded).toBeGreaterThan(0);
    expect(got.after).toBeLessThan(got.before / 10);
  }, 120_000);

  test('no mass piece shades or is shaded', () => {
    const objs = [{ x0: 0, w: 40, h: 40, fx: 20, fy: 40 }, { x0: 0, w: 40, h: 40, fx: 21, fy: 39 }];
    const at = (mass: boolean[]): number[] => [...new FootShade(objs).at({ sq: 1, sl: 0 }, mass, () => true)];
    expect(at([false, false])).toEqual([1, 1]);
    expect(at([true, false])).toEqual([0, 0]);
    expect(at([false, true])).toEqual([0, 0]);
  });
});

describe('several points of a foot', () => {
  // a wall 40 wide whose shadow falls straight down over the row at 50, and a tree 60 wide whose foot stands at the wall's right end
  const objs: FootPiece[] = [{ x0: 0, w: 40, h: 40, fx: 20, fy: 60 }, { x0: 10, w: 60, h: 30, fx: 40, fy: 50 }];
  test('a foot half in shade is half dark, each point asked for itself', () => {
    const shade = new FootShade(objs, FOOT_POINTS.points);
    // the points of the tree lie at 22, 31, 40, 49 and 58: two are over the wall
    expect(shade.at({ sq: 1, sl: 0 }, [false, false], () => true)[1]).toBe(0b00011);
    expect(new FootShade(objs).at({ sq: 1, sl: 0 }, [false, false], () => true)[1]).toBe(0);
  });

  test('a point found in shade is not read again, nor a piece whose points all are', () => {
    const crowd: FootPiece[] = [...Array.from({ length: 6 }, () => ({ x0: 0, w: 200, h: 40, fx: 500, fy: 60 })), objs[1]!];
    const shade = new FootShade(crowd, FOOT_POINTS.points);
    expect(shade.at({ sq: 1, sl: 0 }, crowd.map(() => false), () => true)[6]).toBe(0b11111);
    expect(shade.reads).toBe(5);
  });
});

describe('the shade of the minutes round this one', () => {
  /** one piece whose five points are dark from minute `from` on */
  const make = (from: number) => {
    const asked: number[] = [];
    const foot = new FootShade([{ x0: 0, w: 10, h: 10, fx: 5, fy: 10 }], 5);
    const share = new ShadeShare(foot, 1, (m) => (asked.push(m), Uint8Array.of(m >= from && m < 1430 ? 31 : 0)));
    return { share, asked };
  };
  const settle = (share: ShadeShare): number => {
    let calls = 0;
    for (; share.waiting; calls++) share.next();
    return calls;
  };

  test('a jump of the clock shows its own minute at once and the mean when all are in, one a call', () => {
    const { share, asked } = make(1098);
    share.set(1100, 0);
    expect([share.shown[0], share.waiting, asked]).toEqual([1, SHADE_MINUTES - 1, [1100]]);
    const seen: number[] = [];
    while (share.waiting) { share.next(); seen.push(share.shown[0]!); }
    expect(seen).toHaveLength(8);
    expect(seen.slice(0, 7)).toEqual(Array(7).fill(1));
    // 1096 to 1104: seven of nine
    expect(seen[7]).toBeCloseTo(7 / 9, 6);
    expect(share.next()).toBe(false);
  });

  test('a new minute works out one, and the shade moves a ninth at the most; the ring holds what a fresh one would', () => {
    const { share, asked } = make(1098);
    share.set(1080, 0);
    settle(share);
    let was = share.shown[0]!;
    for (let m = 1081; m < 1120; m++) {
      const n = asked.length;
      share.set(m, 0);
      expect([asked.length - n, share.waiting]).toEqual([1, 0]);
      expect(Math.abs(share.shown[0]! - was)).toBeLessThan(1 / 9 + 1e-6);
      was = share.shown[0]!;
      const fresh = make(1098).share;
      fresh.set(m, 0);
      settle(fresh);
      expect(share.shown[0]).toBe(fresh.shown[0]);
    }
    expect(was).toBe(1);
  });

  test('over midnight no minute is lost', () => {
    const { share, asked } = make(0);
    share.set(1435, 0);
    settle(share);
    for (const m of [1436, 1437, 1438, 1439, 0, 1, 2]) {
      const n = asked.length;
      share.set(m, 0);
      expect([asked.length - n, share.waiting]).toEqual([1, 0]);
    }
    // 1438 to 6: the first two are light, the rest dark
    expect(share.shown[0]).toBeCloseTo(7 / 9, 6);
  });

  test('the same minute and pieces again work out nothing; other pieces void all and leave what is shown until the mean is in', () => {
    const { share, asked } = make(1098);
    share.set(1100, 0);
    settle(share);
    const n = asked.length;
    const shown = share.shown[0];
    share.set(1100, 0);
    expect([asked.length, share.waiting]).toEqual([n, 0]);
    share.set(1100, 1);
    expect([share.waiting, share.shown[0]]).toEqual([SHADE_MINUTES, shown]);
    expect([settle(share), share.shown[0]]).toEqual([SHADE_MINUTES, shown]);
  });

  test('pieces that arrive on the old round\'s last minute begin their own round at once', () => {
    const { share } = make(1098);
    share.set(1100, 0);
    while (share.waiting > 1) share.next();
    share.set(1100, 1);
    expect(share.waiting).toBe(SHADE_MINUTES);
    expect(settle(share)).toBe(SHADE_MINUTES);
  });

  test('a clock that runs over minutes, two to four a call, does not hold the shade still', () => {
    for (const step of [2, 3, 4]) {
      const { share, asked } = make(1098);
      share.set(1080, 0);
      settle(share);
      for (let m = 1080 + step; m <= 1120; m += step) {
        const n = asked.length;
        share.set(m, 0);
        expect(asked.length - n).toBe(1);
        if (m < 1094) expect(share.shown[0]).toBe(0);
        if (m > 1102 + step) expect(share.shown[0]).toBe(1);
      }
    }
  });

  test('a piece that arrives on every frame does not hold the shade back: the round under way is finished, then a new one begins', () => {
    // piece 0 is there from the start, piece 1 is read on frame 30 of 60
    let frame = 0;
    const foot = new FootShade([0, 20].map((x0) => ({ x0, w: 10, h: 10, fx: x0 + 5, fy: 10 })), 5);
    let made = 0;
    const share = new ShadeShare(foot, 2, () => (made++, Uint8Array.of(frame > 0 ? 31 : 0, frame >= 30 ? 31 : 0)));
    share.set(1100, 0);
    let first = 0;
    for (frame = 1; frame <= 60; frame++) {
      const n = made;
      share.set(1100, frame);
      expect(made - n).toBeLessThanOrEqual(1);
      if (!first && share.shown[0]! > 0.8) first = frame;
    }
    expect(first).toBe(8);
    expect(share.shown[1]).toBe(1);
    // the arrivals end: the last round is made with every piece as it stands
    share.set(1100, 60);
    let calls = 0;
    while (share.waiting) if (calls++, share.next()) share.set(1100, 60);
    expect(calls).toBeLessThanOrEqual(2 * SHADE_MINUTES);
    expect([share.waiting, ...share.shown]).toEqual([0, 1, 1]);
  });
});

describe('a kept value', () => {
  test('is made once for the same key, and again when any part of the key changes', () => {
    const kept = new Kept<number>();
    let made = 0;
    const get = (...key: unknown[]): number => kept.get(key, () => ++made);
    const table = {};
    expect([get(600, table, false), get(600, table, false)]).toEqual([1, 1]);
    expect(get(601, table, false)).toBe(2);
    expect(get(601, {}, false)).toBe(3);
    expect(get(601, table, true)).toBe(4);
    expect(get(601, table, true)).toBe(4);
  });
});

describe('one point of the ground (the morning haze\'s specks)', () => {
  const tree: FootPiece = { x0: 100, fx: 110, fy: 200, w: 20, h: 100 };
  const all: Solid = () => true;

  test('lies in the shade west of a tree in the morning and east of it in the afternoon, and not the other way round', () => {
    // the shadow's far end, for a tree 100 high whose left edge is at 100
    const [west, east] = [[27, 159], [167, 168]] as const;
    const at = (minute: number, [x, y]: readonly [number, number]): boolean => pointInShade([tree], lightAt(minute), [false], all, x, y);
    expect([at(7 * 60 + 30, west), at(7 * 60 + 30, east)]).toEqual([true, false]);
    expect([at(16 * 60, west), at(16 * 60, east)]).toEqual([false, true]);
  });

  test('is in the light where the silhouette is open, off the rows of the shadow, and beside the wood\'s mass', () => {
    const l = lightAt(10 * 60);
    expect(pointInShade([tree], l, [false], all, 110, 195)).toBe(true);
    expect(pointInShade([tree], l, [false], () => false, 110, 195)).toBe(false);
    expect(pointInShade([tree], l, [false], all, 110, 260)).toBe(false);
    expect(pointInShade([tree], l, [true], all, 110, 195)).toBe(false);
  });
});

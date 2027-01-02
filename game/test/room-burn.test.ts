import { describe, expect, test } from 'vitest';

import { type Burn, burning, candleAt, draughtAt, hearthAt, woodAt } from '../src/room-burn';

const FRAME = 1000 / 60;
const over = (secs: number, at: (b: Burn, ms: number) => Burn, from = 0): Burn[] => Array.from({ length: secs * 60 }, (_, i) => at(burning(), from + i * FRAME));
const spread = (a: readonly number[]): number => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(0.95 * (s.length - 1))]! - s[Math.floor(0.05 * (s.length - 1))]!;
};
const mean = (a: readonly number[]): number => a.reduce((x, y) => x + y, 0) / a.length;
const alike = (a: readonly number[], b: readonly number[]): number => {
  const [ma, mb] = [mean(a), mean(b)];
  const sum = (f: (i: number) => number): number => a.reduce((n, _, i) => n + f(i), 0);
  return sum((i) => (a[i]! - ma) * (b[i]! - mb)) / Math.sqrt(sum((i) => (a[i]! - ma) ** 2) * sum((i) => (b[i]! - mb) ** 2));
};
const hearth = (b: Burn, ms: number): Burn => hearthAt(b, ms, 1, true);

describe('the open fire', () => {
  const minute = over(60, hearth);

  test('breathes deep and slow, never over the full light, and no two frames jump', () => {
    const light = minute.map((b) => b.light);
    expect(Math.max(...light)).toBeLessThanOrEqual(1);
    expect(spread(light)).toBeGreaterThan(0.2);
    expect(Math.max(...light.slice(1).map((v, i) => Math.abs(v - light[i]!)))).toBeLessThan(0.03);
  });

  test('its light is the flame’s own: tall is bright', () => {
    expect(alike(minute.map((b) => b.light), minute.map((b) => b.tall))).toBeGreaterThan(0.9);
  });

  test('is no loop: no stretch of it comes again within the minute', () => {
    const tall = minute.map((b) => b.tall);
    const first = tall.slice(0, 480);
    for (let lag = 60; lag < tall.length - 480; lag += 6) expect(alike(first, tall.slice(lag, lag + 480)), `${lag} frames`).toBeLessThan(0.8);
  });

  test('sinks with its wood', () => {
    const [low, high] = [mean(over(20, (b, ms) => hearthAt(b, ms, 0.35, true)).map((b) => b.light)), mean(minute.map((b) => b.light))];
    expect(low).toBeLessThan(0.6 * high);
  });

  test('holds still without motion', () => {
    expect(hearthAt(burning(), 500, 1, false)).toEqual(hearthAt(burning(), 91_000, 1, false));
    expect(candleAt(burning(), 0, 500, false)).toEqual(candleAt(burning(), 1, 91_000, false));
  });
});

describe('a candle', () => {
  const both = [0, 1].map((i) => over(60, (b, ms) => candleAt(b, i, ms, true)));

  test('is alive in small all the time, trembles now and then, and has quiet stretches', () => {
    for (const c of both) {
      const light = c.map((b) => b.light);
      const seconds = Array.from({ length: 60 }, (_, s) => spread(light.slice(s * 60, s * 60 + 60)));
      // a tenth of the flame's own light is about 5% of the table's, which the hearth lights too
      expect(seconds.filter((v) => v < 0.1).length).toBeGreaterThan(20);
      expect(seconds.filter((v) => v > 0.15).length).toBeGreaterThan(5);
      expect(c.slice(1).filter((b, i) => b.tall === c[i]!.tall && b.lean === c[i]!.lean)).toHaveLength(0);
      expect(Math.min(...light)).toBeGreaterThan(0.5);
    }
  });

  test('never beats with the other', () => {
    expect(Math.abs(alike(both[0]!.map((b) => b.light), both[1]!.map((b) => b.light)))).toBeLessThan(0.35);
  });
});

test('the air of an opened door comes to each flame after its own way, once', () => {
  expect(draughtAt(0.1, 0)).toBe(0);
  expect(draughtAt(0.5, 0)).toBeGreaterThan(0.5);
  expect(draughtAt(0.5, 40)).toBe(0);
  expect(draughtAt(8, 0)).toBeLessThan(0.01);
});

test('the wood goes from row to row, and over midnight', () => {
  const rows = [[240, 0.35], [1200, 1], [1380, 1]] as const;
  expect([240, 720, 1200, 1300].map((m) => woodAt(rows, m))).toEqual([0.35, 0.675, 1, 1]);
  expect(woodAt(rows, 90)).toBeCloseTo(0.675, 5);
  for (let m = 0; m < 1440; m++) expect(Math.abs(woodAt(rows, m) - woodAt(rows, (m + 1) % 1440))).toBeLessThan(0.01);
});

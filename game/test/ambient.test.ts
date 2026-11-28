import { describe, expect, it } from 'vitest';
import { ambientOf } from '../src/ambient';
import { parseRich } from '../src/config';
import { richOf } from '../src/settings';

/** A phone's view in world units (about 20,000 u2, rain.ts: 140 drops at its density) over the 64 x 64 tile map of 16 units a tile. */
const VIEW_AREA = 20_000;
const MAP_AREA = 1024 * 1024;

describe('ambientOf', () => {
  it('gives each preset its level', () => {
    expect(ambientOf(richOf('high', false)).level).toBe('full');
    expect(ambientOf(richOf('medium', false)).level).toBe('lite');
    expect(ambientOf(richOf('low', false)).level).toBe('still');
    expect(ambientOf(richOf('high', true)).level).toBe('still');
    expect(ambientOf(richOf('medium', true)).level).toBe('still');
  });

  it('medium draws every kind of life at lower counts than high, none at zero', () => {
    const full = ambientOf(richOf('high', false));
    const lite = ambientOf(richOf('medium', false));
    for (const k of ['motes', 'flies', 'butterflies', 'leaves', 'dust'] as const) {
      expect(lite[k].cap, k).toBeGreaterThan(0);
      expect(lite[k].cap, k).toBeLessThan(full[k].cap);
      expect(lite[k].every, k).toBeGreaterThan(full[k].every);
    }
    for (const k of ['fireEmbers', 'fireSparks', 'fireSmoke', 'campEmbers', 'chimney', 'glints'] as const) {
      expect(lite[k], k).toBeGreaterThan(0);
      expect(lite[k], k).toBeLessThan(full[k]);
    }
    expect(lite.rain).toBeGreaterThan(0);
    expect(lite.rain).toBeLessThan(full.rain);
    expect(full.rain).toBe(1);
  });

  it("high keeps the counts the valley was tuned at", () => {
    const full = ambientOf(richOf('high', false));
    expect(full.motes).toEqual({ every: 400, cap: 14 });
    expect(full.flies).toEqual({ every: 600, cap: 8 });
    expect(full.butterflies).toEqual({ every: 900, cap: 6 });
    expect(full.leaves).toEqual({ every: 600, cap: 10 });
    expect(full.dust).toEqual({ every: 260, cap: 14 });
  });

  it('a still valley keeps the look of the old whole-map emitters in a view, for two particles each', () => {
    // the old path: every 70 ms (motes, life 4 to 7 s) and every 120 ms (flies, life 3 to 5 s) over the whole map, no cap
    const legacy = (every: number, life: number): number => (life / every) * (VIEW_AREA / MAP_AREA);
    const still = ambientOf(richOf('low', false));
    const steady = (r: { every: number; cap: number }, life: number): number => Math.min(r.cap, life / r.every);
    expect(steady(still.motes, 5500)).toBeCloseTo(legacy(70, 5500), 0);
    expect(Math.abs(steady(still.motes, 5500) / legacy(70, 5500) - 1)).toBeLessThan(0.25);
    expect(Math.abs(steady(still.flies, 4000) / legacy(120, 4000) - 1)).toBeLessThan(0.25);
    expect(still.motes.cap).toBe(2);
    expect(still.flies.cap).toBe(2);
  });
});

describe('parseRich names', () => {
  it('absent and all give every group, the high-only part included', () => {
    expect(parseRich(null)).toEqual({ detail: true, motion: true, motionFull: true, light: true });
    expect(parseRich('all')).toEqual({ detail: true, motion: true, motionFull: true, light: true });
  });
  it('motion names the medium set, full adds the high-only part and implies motion', () => {
    expect(parseRich('motion')).toEqual({ detail: false, motion: true, motionFull: false, light: false });
    expect(parseRich('full')).toEqual({ detail: false, motion: true, motionFull: true, light: false });
    expect(parseRich('detail,light')).toEqual({ detail: true, motion: false, motionFull: false, light: true });
    expect(parseRich('none')).toEqual({ detail: false, motion: false, motionFull: false, light: false });
  });
  it('reduced motion turns both off unless the query names motion or full', () => {
    expect(parseRich(null, true)).toEqual({ detail: true, motion: false, motionFull: false, light: true });
    expect(parseRich('motion', true).motion).toBe(true);
    expect(parseRich('full', true).motionFull).toBe(true);
  });
});

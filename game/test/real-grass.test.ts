import { describe, expect, it } from 'vitest';
import { realGrassIn, realHeight, realDensity, realPose, realFront, realShare, REAL_FRONTS, REAL_BEND } from '../src/real-grass';
import { CHUNK, TUFT_COVER, setRealGrass, shapes, spanOf, tuftOver } from '../src/painted-threads-core';
import { realChunk } from '../src/painted-grass-edge';
import { windTuning } from '../src/wind-field';
import { paintedQuery } from '../src/trial';

describe('real meadow', () => {
  it('grows on every page but the one that asks for the old grass', () => {
    for (const search of ['', '?grass', '?grass=1', '?grass=real', '?deepgrass=all']) {
      expect(realGrassIn(paintedQuery(search))).toBe(true);
    }
    expect(realGrassIn(paintedQuery('?grass=old'))).toBe(false);
  });

  it('sends two or three broad fronts of wind over a view, each long across it, with grass at rest between', () => {
    // a view is 12.6 figure heights wide and 14.2 of ground deep
    const row = (y: number): number[] => Array.from({ length: 126 }, (_, i) => realFront(i / 10, y));
    for (let y = 0; y < 14; y += 0.5) {
      const r = row(y);
      const fronts = r.filter((v, i) => v > 0.5 && (r[i - 1] ?? 0) <= 0.5).length;
      expect(fronts).toBeGreaterThanOrEqual(2);
      expect(fronts).toBeLessThanOrEqual(3);
      expect(r.filter((v) => v < 0.1).length / r.length).toBeGreaterThan(0.12);
    }
    // the line of a front, followed from the top of the view to its foot, is never broken and never leaps
    const crest = (0.5 * (REAL_FRONTS.still + REAL_FRONTS.fall + 1 - REAL_FRONTS.rise)) * REAL_FRONTS.apart;
    let x = Array.from({ length: 200 }, (_, i) => crest + i / 20).find((v) => realFront(v, 0) > 0.98)!;
    for (let y = 0; y < 14; y += 0.1) {
      const next = Array.from({ length: 21 }, (_, i) => x + (i - 10) / 20).reduce((a, b) => (realFront(b, y) > realFront(a, y) ? b : a));
      expect(realFront(next, y)).toBeGreaterThan(0.95);
      x = next;
    }
  });

  it('hands the meadow over from the fronts to the gale without a jump, and lifts a weak gale as far as a full one asks', () => {
    const leanAt = (strength: number): number => windTuning(strength, {} as Parameters<typeof windTuning>[1]).lean;
    // up to an everyday wind the fronts alone move it: the wind at its own place changes nothing
    for (const s of [0.4, 0.7, 1, 1.05]) expect(realShare(0.9, leanAt(s), 0.5, 0.3)).toBe(realShare(0, leanAt(s), 0.5, 0.3));
    // from a weak gale on it is the wind's own answer, lifted where the wind is thin
    for (const s of [1.8, 2, 2.5]) {
      expect(realShare(0.4, leanAt(s), 0, 0.5)).toBeCloseTo((0.7 + 0.225) * 1.3 * 0.4);
      expect(realShare(1.6, leanAt(s), 1, 0.5)).toBeCloseTo((0.7 + 0.225) * 1.6);
    }
    // a hundredth more wind never moves a blade by more than a twentieth of its reach
    for (const front of [0, 0.5, 1]) for (const local of [0, 0.3, 0.7, 1]) {
      const bend = (s: number): number => realShare(local * leanAt(s), leanAt(s), front, 0.5);
      for (let s = 0.4; s < 2.5; s += 0.01) expect(Math.abs(bend(s + 0.01) - bend(s))).toBeLessThan(0.05);
    }
    expect(REAL_BEND).toContain('mix(1.5000, 1.0, min(1.0, length(signal))) * signal');
  });

  it('keeps the approved height and density limits', () => {
    expect(realHeight(1, 40)).toBe(3.2);
    expect(realHeight(18, 40)).toBe(13.5);
    expect(realDensity(3)).toBeCloseTo(0.8);
    expect(realDensity(13.5)).toBe(0.34);
  });

  it('keeps roots off the path and recovers their height over 20 art pixels', () => {
    expect(realHeight(10, 0)).toBe(0);
    expect(realHeight(10, 1)).toBeCloseTo(5.2);
    expect(realHeight(10, 11)).toBeCloseTo(7.6);
    expect(realHeight(10, 21)).toBe(10);
  });

  it('keeps every tuft root off the path and plants', () => {
    const { w, h } = CHUNK;
    const patch = { x: 0, y: 0, w, h, data: new Uint8ClampedArray(w * h * 4) };
    const mask = (x: number): number => (255 << 16) | ((x < 24 ? 0 : x < 48 ? 1 : 21) << 8) | 160;
    setRealGrass(true);
    try {
      const threads = realChunk(0, 0, patch, mask, (x) => (x >= 42 && x < 48) || x === 60);
      let blades = 0;
      for (const t of threads) {
        const roots = shapes().list[t.shape]!.real!.roots;
        blades += roots.length;
        expect(roots.length).toBeLessThanOrEqual(4);
        for (const dx of roots) {
          expect(t.x + dx).toBeGreaterThanOrEqual(24);
          expect(t.x + dx >= 42 && t.x + dx < 48).toBe(false);
          expect(t.x + dx).not.toBe(60);
        }
        expect(t.h).toBeGreaterThanOrEqual(3);
        expect(t.h).toBeLessThanOrEqual(t.x < 48 ? 7 : 15);
      }
      expect(blades).toBeGreaterThan(threads.length);
    } finally {
      setRealGrass(false);
    }
  });

  it('grows close round a stone that lies in it, none on the stone and none over its upper half', () => {
    const { w, h } = CHUNK;
    const patch = { x: 0, y: 0, w, h, data: new Uint8ClampedArray(w * h * 4) };
    // a round stone 28 wide and 23 high in the middle of the meadow
    const [cx, cy, rx, ry] = [64, 48, 14, 11.5];
    const solid = (x: number, y: number): boolean => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1;
    const hits = (x0: number, y0: number, x1: number, y1: number, upper = false): boolean => {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (solid(x, y) && y < cy + ry - 2 * ry * (upper ? TUFT_COVER : 0.15)) return true;
      return false;
    };
    setRealGrass(true);
    try {
      const all = realChunk(0, 0, patch, () => (255 << 16) | (21 << 8) | 160, () => false);
      const stay = all.filter((t) => !tuftOver(t, hits));
      const px = stay.flatMap((t) => shapes().list[t.shape]!.px.map((p) => [t.x + p.d, t.y - p.r] as const));
      expect(px.filter(([x, y]) => hits(x, y, x + 1, y + 1, true))).toEqual([]);
      // the ground within 6 px of the stone's sides and foot is as full as the open meadow: the fault was a bald ellipse 64 px wide
      const roots = (of: typeof all, near: (x: number, y: number) => boolean): number => of.reduce((n, t) => n + shapes().list[t.shape]!.real!.roots.filter((d) => near(t.x + d, t.y)).length, 0);
      const ring = (x: number, y: number): boolean => !solid(x, y) && ((x - cx) / (rx + 6)) ** 2 + ((y - cy) / (ry + 6)) ** 2 <= 1;
      const boxed = all.filter((t) => { const [l, r] = spanOf(t.shape); return !hits(t.x + l, t.y - t.h + 1, t.x + r, t.y + 1); });
      expect(roots(boxed, ring)).toBeLessThan(0.3 * roots(all, ring));
      expect(roots(stay, ring)).toBeGreaterThan(0.65 * roots(all, ring));
    } finally {
      setRealGrass(false);
    }
  });

  it('projects a bent blade with constant length in two dimensions', () => {
    const { x, y, high } = realPose(13, 0.6, 0.8);
    expect(Math.hypot(x, y, (high + y * 0.5) / 0.87)).toBeCloseTo(13 / 0.87);
    expect(high).toBeLessThan(realPose(13, 0.6, -0.8).high);
    expect(realPose(13, 0, 0).high).toBeCloseTo(13);
  });
});

import { describe, expect, it } from 'vitest';
import { TILE_ART_PX, WALK_PACE, walkerAt } from '../src/townwalk';

describe('townwalk (the recording trial)', () => {
  it('walks A to B and back at the person\'s own pace', () => {
    const w = WALK_PACE.wenna!;
    const tiles = w.paceArtPxS / TILE_ART_PX;
    expect(walkerAt(w, 1000, 6).x).toBeCloseTo(tiles, 6);
    const half = (6 / tiles) * 1000;
    expect(walkerAt(w, half - 1, 6).east).toBe(true);
    expect(walkerAt(w, half + 1, 6).east).toBe(false);
    expect(walkerAt(w, 2 * half, 6).x).toBeCloseTo(0, 3);
  });

  it('locks the pose to the ground walked and never asks more than 30 poses a second', () => {
    for (const p of Object.values(WALK_PACE)) {
      expect(p.paceArtPxS / p.stepArtPx).toBeLessThanOrEqual(30);
      const a = walkerAt(p, 0, 6);
      const b = walkerAt(p, ((p.stepArtPx / p.paceArtPxS) * 1000) + 1, 6);
      expect(a.frame).toBe(0);
      expect(b.frame).toBe(1);
      expect(walkerAt(p, 50000, 6).frame).toBeLessThan(p.poses);
    }
  });

  it('keeps every pace under the pace rule: 0.9 x the shortest step x 30 poses a second', () => {
    const shortest: Record<string, number> = { wenna: 4.56, ketil: 4.29, pell: 3.22, maru: 1.41 };
    for (const [k, p] of Object.entries(WALK_PACE)) expect(p.paceArtPxS).toBeLessThanOrEqual(0.9 * shortest[k]! * 30 + 0.05);
  });

  it('strolls at the measured cadence: 4.3 steps a second, a step being half the poses of the cut; Maru, old and on a staff, at 3', () => {
    for (const [k, p] of Object.entries(WALK_PACE)) expect(p.paceArtPxS / ((p.poses / 2) * p.stepArtPx)).toBeCloseTo(k === 'maru' ? 3 : 4.3, 1);
  });

  it('walks north along a stretch and starts again from its south end (the back view)', () => {
    const p = WALK_PACE.ketil!;
    const tiles = p.paceArtPxS / TILE_ART_PX;
    expect(walkerAt(p, 0, 6, true).y).toBeCloseTo(6, 6);
    expect(walkerAt(p, 1000, 6, true).y).toBeCloseTo(6 - tiles, 6);
    expect(walkerAt(p, (6 / tiles) * 1000 + 1, 6, true).y).toBeGreaterThan(5.9);
    expect(walkerAt(p, 1000, 6, true).east).toBe(false);
  });
});

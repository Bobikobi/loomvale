/** The see-through box reject (game/src/see-box.ts): it skips a piece only when no sampled point can fall in its frame, so the per-point count is the same with and without it. */
import { describe, expect, it } from 'vitest';
import { boxReaches, pointBox } from '../src/see-box';

/** The per-point test of stepSeeThrough, without the alpha read: how many points land in the frame. */
function inFrame(pts: [number, number][], left: number, top: number, w: number, h: number, art: number): number {
  let n = 0;
  for (const [px, py] of pts) {
    const lx = Math.floor((px - left) * art);
    const ly = Math.floor((py - top) * art);
    if (lx < 0 || ly < 0 || lx >= w || ly >= h) continue;
    n++;
  }
  return n;
}

/** A small deterministic generator, so a failure is the same every run. */
function rng(seed: number): () => number {
  let s = seed;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
}

describe('the see-through box reject', () => {
  it('never skips a piece that holds one of her points, over many random frames and bodies (art 3, points on the real spacing)', () => {
    const r = rng(7);
    let skipped = 0, held = 0;
    for (let k = 0; k < 20000; k++) {
      const art = 3;
      const sx = r() * 60, foot = r() * 60;
      const pts: [number, number][] = Array.from({ length: 40 }, (_, i) => [sx + (r() - 0.5) * 2, foot - (i / 40) * 5]);
      // frames of 24..400 px, corners all round, some on a point's own column or row
      const w = 24 + Math.floor(r() * 376), h = 24 + Math.floor(r() * 376);
      const left = r() < 0.2 ? pts[3]![0] - Math.floor(r() * 4) / art : sx - 20 + r() * 40;
      const top = r() < 0.2 ? pts[9]![1] - Math.floor(r() * 4) / art : foot - 20 + r() * 40;
      const n = inFrame(pts, left, top, w, h, art);
      const reaches = boxReaches(pointBox(pts), left, top, w, h, art);
      if (n > 0) expect(reaches).toBe(true);
      if (!reaches) skipped++;
      else held++;
    }
    expect(skipped).toBeGreaterThan(1000);
    expect(held).toBeGreaterThan(1000);
  });

  it('keeps a point exactly on a frame edge', () => {
    const pts: [number, number][] = [[10, 10]];
    expect(boxReaches(pointBox(pts), 10, 10, 3, 3, 3)).toBe(true);
    expect(boxReaches(pointBox(pts), 11, 10, 3, 3, 3)).toBe(false);
    expect(boxReaches(pointBox(pts), 9, 9, 3, 3, 3)).toBe(true);
    // the far edge is excluded: the frame 9..10 wide holds frame pixels 0..2, and a point at 10 is pixel 3
    expect(boxReaches(pointBox([[10, 10]]), 9 - 1e-3, 9 - 1e-3, 3, 3, 3)).toBe(false);
  });

  it('touches nothing for no points', () => {
    expect(boxReaches(pointBox([]), 0, 0, 100, 100, 3)).toBe(false);
  });
});

/**
 * A shadow plane is drawn in the squares its runs reach, not every square of its shadows' boxes (day shadows S1, track #1204): never a square the boxes would not draw, and every
 * pixel within the blur's reach of a run lies in a square drawn, so no painted pixel is left out (a proof run checks the canvas itself: CastLayer.counters.skipWrong).
 */
import { describe, expect, it, vi } from 'vitest';
import { shadowCells } from '../src/cast-layer';
import type { Shadow } from '../src/cast';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** a long slanted shadow, a run a row, as a low sun throws */
function slant(r: () => number): Shadow {
  const spans = [];
  const len = 5 + Math.floor(r() * 200);
  const dx = (r() - 0.5) * 6;
  const w = 1 + Math.floor(r() * 30);
  for (let y = 0; y < len; y++) spans.push({ x: Math.round(y * dx), y: -y, w });
  return { spans, minX: 0, maxX: 0, height: len, contact: [], base: -1 };
}

describe('shadowCells', () => {
  it('draws no square the boxes would not, and every pixel within the reach of a run lies in a square drawn', () => {
    const r = rng(11);
    for (let n = 0; n < 60; n++) {
      const cell = 32 * (1 + Math.floor(r() * 4));
      const cols = 8 + Math.floor(r() * 20);
      const rows = 8 + Math.floor(r() * 20);
      const m = Math.floor(r() * 30);
      const draws = Array.from({ length: 1 + Math.floor(r() * 6) }, () => ({ x: Math.floor(r() * cols * cell), y: Math.floor(r() * rows * cell), shadow: slant(r) }));
      const runs = shadowCells(draws, cell, cols, rows, m, true);
      const boxes = new Set(shadowCells(draws, cell, cols, rows, m, false));
      expect(new Set(runs).size).toBe(runs.length);
      for (const c of runs) expect(boxes.has(c)).toBe(true);
      const drawn = new Set(runs);
      for (const d of draws) {
        for (const sp of d.shadow.spans) {
          // the reach's corners and edges around the run: inside the plane they lie in a drawn square
          for (const px of [d.x + sp.x - m, d.x + sp.x, d.x + sp.x + sp.w - 1, d.x + sp.x + sp.w - 1 + m]) {
            for (const py of [d.y + sp.y - m, d.y + sp.y, d.y + sp.y + m]) {
              if (px < 0 || py < 0 || px >= cols * cell || py >= rows * cell) continue;
              expect(drawn.has(Math.floor(py / cell) * cols + Math.floor(px / cell))).toBe(true);
            }
          }
        }
      }
    }
  });

  it('holds every pixel of the reach of some runs, the flat plane (no blur, runs on the squares\' edges) and an empty shadow', () => {
    const r = rng(3);
    for (const m of [0, 1, 13]) {
      for (let n = 0; n < 20; n++) {
        const cell = 32;
        const cols = 10;
        const rows = 10;
        // runs starting and ending on the squares' edges
        const spans = Array.from({ length: 1 + Math.floor(r() * 5) }, (_, y) => ({ x: cell * Math.floor(r() * 4) - (r() < 0.5 ? 1 : 0), y: -y, w: cell * (1 + Math.floor(r() * 2)) + (r() < 0.5 ? 1 : 0) }));
        const draws = [{ x: cell * 3, y: cell * 6, shadow: { spans, minX: 0, maxX: 0, height: spans.length, contact: [], base: -1 } as Shadow }];
        const drawn = new Set(shadowCells(draws, cell, cols, rows, m, true));
        for (const sp of spans) {
          for (let py = draws[0]!.y + sp.y - m; py <= draws[0]!.y + sp.y + m; py++) {
            for (let px = draws[0]!.x + sp.x - m; px <= draws[0]!.x + sp.x + sp.w - 1 + m; px++) {
              if (px < 0 || py < 0 || px >= cols * cell || py >= rows * cell) continue;
              expect(drawn.has(Math.floor(py / cell) * cols + Math.floor(px / cell))).toBe(true);
            }
          }
        }
      }
    }
    // a shadow with no runs paints nothing and is drawn in no square
    const empty = { spans: [], minX: 0, maxX: 0, height: 0, contact: [], base: -1 } as Shadow;
    expect(shadowCells([{ x: 40, y: 40, shadow: empty }], 32, 4, 4, 5, true)).toEqual([]);
  });

  it('draws fewer squares than the boxes for long slanted shadows', () => {
    const r = rng(5);
    let a = 0;
    let b = 0;
    for (let n = 0; n < 40; n++) {
      const draws = [{ x: 600, y: 600, shadow: slant(r) }];
      a += shadowCells(draws, 128, 12, 12, 13, true).length;
      b += shadowCells(draws, 128, 12, 12, 13, false).length;
    }
    expect(a).toBeLessThan(b);
  });
});

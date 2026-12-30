import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { realFree, realGrassIn, realHeight, realDensity, realJoint, realPose, realShare, ringHeight, REAL_BEND, REAL_HOLE, REAL_MAX_HEIGHT, REAL_RING, REAL_SLOT } from '../src/real-grass';
import { CHUNK, TUFT_COVER, setRealGrass, type Thread, shapes, pickSheets, spanOf, threadEdge, tuftNear, tuftOver } from '../src/painted-threads-core';
import { realChunk } from '../src/painted-grass-edge';
import { windTuning } from '../src/wind-field';
import { paintedQuery } from '../src/trial';
import { REPO_ROOT } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';

describe('real meadow', () => {
  it('grows on every page but the one that asks for the old grass', () => {
    for (const search of ['', '?grass', '?grass=1', '?grass=real', '?deepgrass=all']) {
      expect(realGrassIn(paintedQuery(search))).toBe(true);
    }
    expect(realGrassIn(paintedQuery('?grass=old'))).toBe(false);
  });

  it('takes the fronts of an everyday wind nearly as they are, and lifts a weak gale as far as a full one asks', () => {
    const leanAt = (strength: number): number => windTuning(strength, {} as Parameters<typeof windTuning>[1]).lean;
    for (const s of [0.4, 0.7, 1, 1.05]) for (const wind of [0.04, 0.4, 0.72]) {
      expect(realShare(wind, leanAt(s), 0)).toBe(wind);
      expect(realShare(wind, leanAt(s), 1)).toBeCloseTo(0.88 * wind);
    }
    for (const s of [1.8, 2, 2.5]) {
      expect(realShare(0.4, leanAt(s), 0.5)).toBeCloseTo((0.7 + 0.225) * 1.3 * 0.4);
      expect(realShare(1.6, leanAt(s), 0.5)).toBeCloseTo((0.7 + 0.225) * 1.6);
    }
    expect(REAL_BEND).toContain('mix(1.5000, 1.0, min(1.0, strong))');
  });

  it('keeps the blades round her feet at mid-shin, and brings them back within a tile with no edge to see', () => {
    // she is 50 art px tall; the ragged cut on her legs goes one row over the blades
    expect((REAL_RING.low + 1) / 50).toBeLessThanOrEqual(0.12);
    expect(REAL_RING.far).toBe(54);
    for (const h of [3.2, 8, 13.5, REAL_MAX_HEIGHT]) {
      expect(ringHeight(h, 0, 0)).toBe(Math.min(h, REAL_RING.low));
      expect(ringHeight(h, 54, 0)).toBe(h);
      // a blade before her covers no more of her than one at her feet
      for (let y = 0; y < 40; y++) expect(ringHeight(h, 0, y) - y).toBeLessThanOrEqual(REAL_RING.low + 0.05);
      // a step of a whole art px changes no blade by half of one
      for (let x = 0; x < 90; x++) expect(Math.abs(ringHeight(h, x + 1, 0) - ringHeight(h, x, 0))).toBeLessThan(0.5);
    }
    // what a blade loses in height it leans aside, whole beside her and not at all where the ring ends
    expect(REAL_BEND).toContain('return 1.0000 * lost * way.x / max(length(way), 6.0000);');
    expect(REAL_BEND).toContain('smoothstep(14.0000, 54.0000, length(off * vec2(1.0, off.y < 0.0 ? 4.0000 : 2.0000)))');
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

  it('keeps a sheet for a large group of front threads when the group moves along the list', () => {
    // the camp walk: one group of 845 stood at place 7, then 8, then 9
    expect(pickSheets([256, 256, 1024, 256], [3, 1, 6, 845])).toEqual([1, 3, 0, 2]);
    expect(pickSheets([256, 1024, 256], [5, 845, 9])).toEqual([0, 1, 2]);
    // none large enough is left: one has to be made
    expect(pickSheets([256, 1024], [900, 845, 2])).toEqual([1, -1, 0]);
    expect(pickSheets([], [4])).toEqual([-1]);
  });

  it('passes over only the tufts that could not stand over a thing anyway', () => {
    setRealGrass(true);
    try {
      let over = 0;
      let passed = 0;
      const reals = shapes().list.map((s, k) => [s, k] as const).filter(([s]) => s.real);
      for (const press of [0, 3]) for (const [s, shape] of reals) for (let y = -8; y <= 60; y += 3) for (let x = -40; x <= 60; x += 3) {
        const box = { x: 0, y: 0, w: 17, h: 23 };
        const hits = (x0: number, y0: number, x1: number, y1: number): boolean => x1 + press > box.x && x0 - press < box.x + box.w && y1 + press > box.y && y0 - press < box.y + box.h;
        const t = { x, y, shape, h: s.dx.length };
        const near = tuftNear(t as Parameters<typeof tuftNear>[0], box, press + 1);
        if (tuftOver(t as Parameters<typeof tuftOver>[0], hits)) {
          over++;
          if (!near) throw new Error(`a tuft of shape ${shape} at ${x},${y} stands over the thing and was passed over`);
        } else if (!near) passed++;
      }
      expect(over).toBeGreaterThan(100);
      expect(passed).toBeGreaterThan(100);
    } finally {
      setRealGrass(false);
    }
  });

  it('cuts a creature beside the walker no higher than the low blades drawn there', () => {
    setRealGrass(true);
    try {
      const shape = shapes().list.findIndex((q) => q.real);
      const field: { x: number; y: number; h: number; shape: number }[] = [];
      for (let y = 190; y <= 212; y += 2) for (let x = 70; x <= 130; x += 3) field.push({ x, y, h: 13, shape });
      const body = { ax: 100, ay: 200, hw: 8 };
      const high = (ring?: { x: number; y: number }): number => body.ay - threadEdge(field, body, 20, [], ring)!.high;
      expect(high()).toBeGreaterThan(10);
      expect(high({ x: 100, y: 200 })).toBeLessThan(REAL_RING.low + 4); // the ragged tips are up to three rows
      expect(high({ x: 100 + 2 * REAL_RING.far, y: 200 })).toBe(high());
    } finally {
      setRealGrass(false);
    }
  });

  /** the valley's meadow as the game reads it, and every chunk grown on it with nothing standing there */
  const valley = () => {
    const dir = join(REPO_ROOT, 'game/public/real-grass/valley-v1');
    const units = readdirSync(dir).flatMap((f) => {
      const m = /^grass-(\d+)-(\d+)\.png$/.exec(f);
      return m ? [{ ux: Number(m[1]), uy: Number(m[2]), ...readPng(join(dir, f)) }] : [];
    });
    const w = Math.max(...units.map((u) => u.width));
    const h = Math.max(...units.map((u) => u.height));
    const root = (x: number, y: number): number => {
      const u = units.find((one) => one.ux === Math.floor(x / w) && one.uy === Math.floor(y / h));
      if (!u || x - u.ux * w >= u.width || y - u.uy * h >= u.height) return 0;
      const q = ((y - u.uy * h) * u.width + x - u.ux * w) * 4;
      return (u.data[q]! << 16) | (u.data[q + 1]! << 8) | u.data[q + 2]!;
    };
    const wide = units.reduce((most, u) => Math.max(most, u.ux * w + u.width), 0);
    const high = units.reduce((most, u) => Math.max(most, u.uy * h + u.height), 0);
    const data = new Uint8ClampedArray(CHUNK.w * CHUNK.h * 4);
    const chunks: Thread[][] = [];
    /** the px some blade is drawn on at rest */
    const cover = new Uint8Array(wide * high);
    setRealGrass(true);
    try {
      for (let j = 0; j < Math.ceil(high / CHUNK.h); j++) for (let i = 0; i < Math.ceil(wide / CHUNK.w); i++) {
        chunks.push(realChunk(i, j, { x: i * CHUNK.w, y: j * CHUNK.h, w: CHUNK.w, h: CHUNK.h, data }, root, () => false));
      }
      for (const t of chunks.flat()) for (const p of shapes().list[t.shape]!.px) {
        const [x, y] = [t.x + p.d, t.y - p.r];
        if (x >= 0 && x < wide && y >= 0) cover[y * wide + x] = 1;
      }
    } finally {
      setRealGrass(false);
    }
    return { root, wide, high, chunks, cover };
  };
  let grown: ReturnType<typeof valley> | undefined;

  it('grows no chunk of the valley past its slot, so no tuft goes missing', () => {
    const counts = (grown ??= valley()).chunks.map((c) => c.length);
    expect(counts.length).toBe(380);
    // the masks were read: the open meadow is full
    expect(Math.max(...counts)).toBeGreaterThan(900);
    expect(Math.max(...counts)).toBeLessThanOrEqual(REAL_SLOT);
  });

  it('leaves no square of the meadow four px wide without a blade over it, a chunk\'s edge included', () => {
    const { root, wide, high, cover } = (grown ??= valley());
    const holes: string[] = [];
    let above = new Uint16Array(wide + 1);
    for (let y = 0; y < high; y++) {
      const side = new Uint16Array(wide + 1);
      for (let x = 0; x < wide; x++) {
        if (cover[y * wide + x] || !((root(x, y) >>> 8) & 255)) continue;
        side[x + 1] = 1 + Math.min(side[x]!, above[x]!, above[x + 1]!);
        if (side[x + 1]! >= REAL_HOLE) holes.push(`${x},${y}`);
      }
      above = side;
    }
    expect(holes).toEqual([]);
  });

  it('projects a bent blade with constant length in two dimensions', () => {
    for (const wind of [0.1, 0.4, 0.72, 1.2, 2]) for (const h of [3.2, 6, 9, 13]) {
      const { x, y, high, joint, half } = realPose(h, 0.6 * wind, 0.8 * wind);
      // the lower half and the upper one, each as long as it stood
      expect(Math.hypot(joint * x, joint * y, (half + joint * y * 0.5) / 0.87)).toBeCloseTo(h / 0.87 / 2);
      expect(Math.hypot((1 - joint) * x, (1 - joint) * y, (high - half + (1 - joint) * y * 0.5) / 0.87)).toBeCloseTo(h / 0.87 / 2);
    }
    expect(realPose(13, 0.6, 0.8).high).toBeLessThan(realPose(13, 0.6, -0.8).high);
    expect(realPose(13, 0, 0).high).toBeCloseTo(13);
  });

  it('bends from the tip: the lower half stands in an everyday wind and leans with the whole blade only in a gale', () => {
    // at the height of an everyday front the half height goes a tenth of the tip's way; a straight blade's goes half of it
    expect(realJoint(0.3)).toBeCloseTo(0.0625);
    expect(realJoint(0.72)).toBeLessThan(0.11);
    expect(realJoint(1.7)).toBeCloseTo(0.5);
    for (let w = 0; w < 2; w += 0.05) expect(realJoint(w + 0.05)).toBeGreaterThanOrEqual(realJoint(w));
    // on the tallest grass the front still carries the tip some four art px, its lower half not one
    const { x, joint } = realPose(13, 0.72, 0);
    expect(x).toBeGreaterThan(4);
    expect(joint * x).toBeLessThan(0.5);
  });

  it('holds short grass stiff: the shorter a blade, the less of the wind it takes', () => {
    const way = (h: number, wind: number): number => realPose(h, wind, 0).x;
    for (const wind of [0.72, 1.6]) for (let h = 3; h < 13; h++) expect(way(h + 1, wind)).toBeGreaterThan(way(h, wind));
    // the shortest never go half an art px, in a gale either, and the tall ones bend as they did
    expect(way(3.2, 2)).toBeLessThan(0.5);
    expect(way(4, 0.72)).toBeLessThan(0.25);
    expect(realFree(9)).toBe(1);
    expect(REAL_BEND).toContain('mix(0.0400, 1.0, smoothstep(3.0000, 9.0000, h))');
  });
});

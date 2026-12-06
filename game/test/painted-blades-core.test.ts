import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  LEAN,
  SHIFT,
  SHORT_CELL,
  TALL_CELL,
  blocks,
  cellSpec,
  combos,
  compose,
  fieldAt,
  lattice,
  layout,
  lean,
  poolsOf,
  sizeOfParts,
  type BladesData,
  type Spec,
} from '../src/painted-blades-core';

const data = JSON.parse(readFileSync(new URL('../painted/valley-v1.grass.json', import.meta.url), 'utf8')) as BladesData;
const pools = poolsOf(data.pieces);
const all = () => true;
const none = () => false;

function cells(kind: 'T' | 'S', w: number, h: number, meadow: (x: number, y: number) => boolean): Spec[] {
  const out: Spec[] = [];
  const cw = kind === 'T' ? TALL_CELL.w : SHORT_CELL.w;
  const ch = kind === 'T' ? TALL_CELL.h : SHORT_CELL.h;
  for (let cy = 0; cy < h / ch; cy++) for (let cx = 0; cx < w / cw; cx++) {
    const s = cellSpec(pools, kind, cx, cy, meadow);
    if (s) out.push(s);
  }
  return out;
}

describe('the pool and its lattice', () => {
  it('has tall sprouts and low ones, each piece inside the sheet', () => {
    expect(pools.tall.length).toBeGreaterThan(1000);
    expect(pools.short.length).toBeGreaterThan(100);
    for (const p of data.pieces) {
      expect(p.sx + p.w).toBeLessThanOrEqual(data.sheet.w);
      expect(p.sy + p.h).toBeLessThanOrEqual(data.sheet.h);
      expect(p.fy).toBeLessThanOrEqual(p.h);
    }
  });
  it('keeps one combination of sprouts at least 6 tiles from itself among the tall clumps and 3 among the tufts', () => {
    expect(pools.minTall).toBeGreaterThanOrEqual(6 * 64);
    expect(pools.minShort).toBeGreaterThanOrEqual(3 * 64);
  });
  it('lattice: the shortest vector of a small case is the one the search reports', () => {
    const { a, min } = lattice(7, 1, 1, 7);
    let m = 1e9;
    for (let dx = 0; dx <= 7; dx++) for (let dy = -7; dy <= 7; dy++) if ((dx || dy) && (((a * dx + dy) % 7) + 7) % 7 === 0) m = Math.min(m, Math.hypot(dx, dy));
    expect(min).toBeCloseTo(m, 5);
  });
  it('combos: every pair and triple once', () => {
    expect(combos([0, 1, 2, 3]).length).toBe(6 + 4);
  });
});

describe('placing', () => {
  it('is the same every time and gives nothing off the meadow', () => {
    expect(cells('T', 600, 400, all)).toEqual(cells('T', 600, 400, all));
    expect(cells('T', 600, 400, none)).toHaveLength(0);
    expect(cells('S', 600, 400, none)).toHaveLength(0);
  });
  it('tall clumps follow the field, tufts stand outside its patches', () => {
    for (const s of cells('T', 900, 600, all)) expect(fieldAt(s.ax, s.ay)).toBeGreaterThanOrEqual(0.51);
    for (const s of cells('S', 900, 600, all)) expect(fieldAt(s.ax, s.ay)).toBeLessThan(0.51);
  });
  it('has no twin: no combination of sprouts twice within 3 tiles, none among the tall within 6', () => {
    const W = data.sheet.w; // any frame will do, only the pool is read
    expect(W).toBeGreaterThan(0);
    const place = (kind: 'T' | 'S') => cells(kind, 2483, 1792, all);
    for (const [kind, reach] of [['T', 6 * 64], ['S', 3 * 64]] as const) {
      const list = place(kind);
      const key = (s: Spec) => s.parts.map((p) => p.p).sort((a, b) => a - b).join(',');
      const by = new Map<string, Spec[]>();
      for (const s of list) {
        const k = key(s);
        by.set(k, [...(by.get(k) ?? []), s]);
      }
      let pairs = 0;
      for (const l of by.values()) for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (Math.hypot(l[i]!.ax - l[j]!.ax, l[i]!.ay - l[j]!.ay) < reach - 16) pairs++; // 16 px: the hash's jitter
      expect({ kind, pairs, n: list.length }).toEqual({ kind, pairs: 0, n: list.length });
    }
  });
  it('a clump is taller than a tuft', () => {
    const h = (s: Spec) => sizeOfParts(pools.pieces, s.parts).h;
    const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
    expect(med(cells('T', 900, 600, all).map(h))).toBeGreaterThan(med(cells('S', 900, 600, all).map(h)) + 6);
  });
});

describe('the clump and its lean frames', () => {
  const sheet = { w: data.sheet.w, h: data.sheet.h, data: new Uint8ClampedArray(data.sheet.w * data.sheet.h * 4) };
  for (const p of data.pieces) for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const o = ((p.sy + y) * sheet.w + p.sx + x) * 4; sheet.data[o] = 90; sheet.data[o + 1] = 160; sheet.data[o + 2] = 30; sheet.data[o + 3] = 255; }
  const spec = cells('T', 900, 600, all)[3]!;
  const img = compose(sheet, pools.pieces, spec.parts);
  it('stands on its foot: the last row has px and the frame is as tall as the tallest sprout', () => {
    const last = Array.from({ length: img.w }, (_, x) => img.data[((img.h - 1) * img.w + x) * 4 + 3]).filter(Boolean).length;
    expect(last).toBeGreaterThan(0);
    expect(img.h).toBeGreaterThanOrEqual(Math.max(...spec.parts.map((q) => pools.pieces[q.p]!.h)) - 1);
  });
  it('the rest frame is the composed one; the foot row never moves; the top moves at most LEAN x 2 px', () => {
    const rest = lean(img, 0);
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) expect(rest.data[(y * rest.w + x + SHIFT) * 4 + 3]).toBe(img.data[(y * img.w + x) * 4 + 3]);
    const bent = lean(img, LEAN);
    const row = (r: { w: number; data: Uint8ClampedArray }, y: number) => Array.from({ length: r.w }, (_, x) => r.data[(y * r.w + x) * 4 + 3]).join('');
    expect(row(bent, img.h - 1)).toBe(row(rest, img.h - 1));
    const left = (r: { w: number; data: Uint8ClampedArray }, y: number) => Array.from({ length: r.w }, (_, x) => r.data[(y * r.w + x) * 4 + 3]).findIndex((v) => v);
    expect(Math.abs(left(bent, 0) - left(rest, 0))).toBeLessThanOrEqual(LEAN * 2);
  });
  it('layout never mirrors: a part keeps its own pixels (the pieces carry no flip)', () => {
    expect(Object.keys(layout(pools.pieces, pools.tall[0]!, 1)[0]!)).toEqual(['p', 'dx', 'dy']);
  });
});

describe('what a blade keeps off', () => {
  const th = { ax: 100, ay: 100, hw: 6, h: 50, on: true };
  it('a clump in front that would hide more than a third of her is kept off, a low one is not', () => {
    expect(blocks(th, { ax: 100, ay: 106, bw: 8, gh: 40 })).toBe(true);
    expect(blocks(th, { ax: 100, ay: 100, bw: 8, gh: 10 })).toBe(false);
  });
  it('a blade behind her or to a side is never in the way; on a bare foot nothing in front stays', () => {
    expect(blocks(th, { ax: 100, ay: 90, bw: 8, gh: 40 })).toBe(false);
    expect(blocks(th, { ax: 140, ay: 106, bw: 8, gh: 40 })).toBe(false);
    expect(blocks({ ...th, on: false }, { ax: 100, ay: 101, bw: 8, gh: 4 })).toBe(true);
  });
});

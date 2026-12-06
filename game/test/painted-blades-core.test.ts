import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  LEAN,
  NC,
  NE,
  ORIGIN,
  SHIFT,
  SHORT_CELL,
  TALL_CELL,
  blocks,
  cellSpec,
  fieldAt,
  lean,
  pieceRgba,
  poolsOf,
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

describe('the drawings', () => {
  it('are three clumps at two sizes and a tuft, each inside the sheet', () => {
    expect(data.format).toBe(2);
    expect(pools.tall[0]).toHaveLength(3);
    expect(pools.tall[1]).toHaveLength(3);
    expect(pools.short).toHaveLength(1);
    for (const p of data.pieces) {
      expect(p.sx + p.w).toBeLessThanOrEqual(data.sheet.w);
      expect(p.sy + p.h).toBeLessThanOrEqual(data.sheet.h);
    }
  });
  it('a patch\'s edge takes the smaller drawing of the same clump, a clump is taller than a tuft', () => {
    for (let i = 0; i < 3; i++) expect(data.pieces[pools.tall[1]![i]!]!.h).toBeLessThan(data.pieces[pools.tall[0]![i]!]!.h);
    const tuft = data.pieces[pools.short[0]!]!;
    for (const i of pools.tall[0]!) expect(data.pieces[i]!.h).toBeGreaterThan(tuft.h + 5);
  });
});

describe('placing', () => {
  it('is the same every time and gives nothing off the meadow', () => {
    expect(cells('T', 600, 400, all)).toEqual(cells('T', 600, 400, all));
    expect(cells('T', 600, 400, none)).toHaveLength(0);
    expect(cells('S', 600, 400, none)).toHaveLength(0);
  });
  it('tall clumps follow the field, tufts stand outside its patches', () => {
    for (const s of cells('T', 900, 600, all)) expect(fieldAt(s.ax + ORIGIN, s.ay + ORIGIN)).toBeGreaterThanOrEqual(NE);
    for (const s of cells('S', 900, 600, all)) expect(fieldAt(s.ax + ORIGIN, s.ay + ORIGIN)).toBeLessThan(NE);
  });
  it('a clump on the patch edge is the smaller drawing, one in the middle the full one', () => {
    for (const s of cells('T', 900, 600, all)) expect(data.pieces[s.piece]!.edge).toBe(fieldAt(s.ax + ORIGIN, s.ay + ORIGIN) < NC);
  });
  it('turns about half of them round, and uses every clump drawing', () => {
    const list = cells('T', 2483, 1792, all);
    const flipped = list.filter((s) => s.flip).length / list.length;
    expect(flipped).toBeGreaterThan(0.4);
    expect(flipped).toBeLessThan(0.6);
    expect(new Set(list.filter((s) => !s.edge).map((s) => s.piece)).size).toBe(3);
  });
  it('a foot needs the meadow on both sides: a one-px strip gives nothing', () => {
    const strip = (x: number, y: number) => Math.abs(x - 300) < 1 && y > 0;
    expect(cells('T', 600, 400, strip)).toHaveLength(0);
  });
});

describe('the lean frames', () => {
  const sheet = { w: data.sheet.w, h: data.sheet.h, data: new Uint8ClampedArray(data.sheet.w * data.sheet.h * 4) };
  for (const p of data.pieces) for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const o = ((p.sy + y) * sheet.w + p.sx + x) * 4; sheet.data[o] = 90; sheet.data[o + 1] = 160; sheet.data[o + 2] = 30; sheet.data[o + 3] = 255; }
  const img = pieceRgba(sheet, data.pieces[pools.tall[0]![0]!]!);
  it('a piece is cut whole: same size, hard alpha', () => {
    expect(img.w).toBe(data.pieces[pools.tall[0]![0]!]!.w);
    expect(Array.from({ length: img.w * img.h }, (_, i) => img.data[i * 4 + 3]).every((v) => v === 0 || v === 255)).toBe(true);
  });
  it('the rest frame is the piece itself; the foot row never moves; the top moves at most LEAN x 2 px', () => {
    const rest = lean(img, 0);
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) expect(rest.data[(y * rest.w + x + SHIFT) * 4 + 3]).toBe(img.data[(y * img.w + x) * 4 + 3]);
    const bent = lean(img, LEAN);
    const row = (r: { w: number; data: Uint8ClampedArray }, y: number) => Array.from({ length: r.w }, (_, x) => r.data[(y * r.w + x) * 4 + 3]).join('');
    expect(row(bent, img.h - 1)).toBe(row(rest, img.h - 1));
    const left = (r: { w: number; data: Uint8ClampedArray }, y: number) => Array.from({ length: r.w }, (_, x) => r.data[(y * r.w + x) * 4 + 3]).findIndex((v) => v);
    expect(Math.abs(left(bent, 0) - left(rest, 0))).toBeLessThanOrEqual(LEAN * 2);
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

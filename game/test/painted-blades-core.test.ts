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
  FOOT,
  blocks,
  cellSpec,
  clipFrame,
  fieldAt,
  footCrop,
  footSlot,
  footSlots,
  keepOut,
  lean,
  isWoodColour,
  capTip,
  hideShareOf,
  maskRows,
  isFoliageColour,
  occluderOf,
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

describe('dead wood among the painting\'s pieces', () => {
  it('a log\'s brown is wood; a stone, a bush, a pale sand and a dark brown are not', () => {
    expect(isWoodColour(124, 85, 42)).toBe(true); // the camp's logs
    expect(isWoodColour(113, 86, 39)).toBe(true);
    expect(isWoodColour(62, 117, 33)).toBe(false); // green
    expect(isWoodColour(120, 120, 120)).toBe(false); // grey stone
    expect(isWoodColour(200, 170, 120)).toBe(false); // pale sand
    expect(isWoodColour(60, 40, 20)).toBe(false); // too dark
    expect(isWoodColour(0, 0, 0)).toBe(false);
  });
});

describe('grass under what is placed', () => {
  const solidBox = (x: number, y: number, w: number, h: number) => occluderOf(x, y, w, h, () => true)!;
  it('the silhouette leaves its bottom 15 percent free for blades, rounded down', () => {
    const o = solidBox(10, 20, 4, 20);
    expect(o.m.slice(0, 17 * 4).every((v) => v === 1)).toBe(true);
    expect(o.m.slice(17 * 4).every((v) => v === 0)).toBe(true);
    expect(solidBox(0, 0, 3, 5).m.every((v) => v === 1)).toBe(true);
    expect(occluderOf(0, 0, 3, 3, () => false)).toBeNull();
  });
  it('a thing lying on the ground (a log) lets the grass up its own lower edge, column by column, up to the share the caller allows', () => {
    // a slanted bar: column i is solid from row i to row i + 9, so its bottom rises to the left
    const o = occluderOf(0, 0, 10, 20, (i, j) => j >= i && j <= i + 9, (_i, _bottom, span) => Math.min(6, Math.floor(span * 0.45)))!;
    const free = (i: number) => { let n = 0; for (let j = 0; j < 20; j++) if (j >= i && j <= i + 9 && !o.m[j * 10 + i]) n++; return n; };
    expect(free(0)).toBe(4); // 10 rows, 45 percent: 4 free from the column's own bottom
    expect(free(9)).toBe(4);
    expect(o.m[(0 + 9) * 10 + 0]).toBe(0); // column 0's bottom row (9) is free
    expect(o.m[(0 + 5) * 10 + 0]).toBe(1); // above the 4 free rows it stays a silhouette
    expect(o.m[(9 + 9) * 10 + 9]).toBe(0); // column 9's own bottom row (18) is free: the band follows the edge, not the sheet's last row
    const bar = occluderOf(0, 0, 4, 12, () => true, () => 99)!;
    expect(bar.m.every((v) => v === 0)).toBe(true); // a caller that allows everything frees everything
  });
  it('a thing that stands gets the band its caller computes from the lowest row, one band for the whole silhouette', () => {
    let seen: number[] = [];
    // a crown 15 rows deep over a 2 wide trunk that reaches row 29: the lowest row is 2 columns wide
    const solid = (i: number, j: number) => (i >= 2 && i <= 3 ? true : j < 15);
    const o = occluderOf(0, 0, 6, 30, solid, undefined, (l, r, bottom, span) => {
      seen = [l, r, bottom, span];
      return Math.min(9, span * 0.4);
    })!;
    expect(seen).toEqual([2, 3, 29, 30]);
    const free = (j: number) => o.m[j * 6 + 2] === 0;
    expect(free(29) && free(21)).toBe(true); // 9 rows from the foot: 21..29
    expect(o.m[20 * 6 + 2]).toBe(1);
    expect(o.m[14 * 6 + 0]).toBe(1); // the crown's column ends above the band: the grass does not reach it
    const flat = occluderOf(0, 0, 6, 30, solid)!; // no caller: the flat 15 percent (4 rows), in every column
    expect(flat.m[26 * 6 + 2]).toBe(0);
    expect(flat.m[25 * 6 + 2]).toBe(1);
    const none = occluderOf(0, 0, 6, 30, solid, undefined, () => 0)!;
    expect(none.m[29 * 6 + 2]).toBe(1); // bare ground: nothing is let through
  });
  it('a standing thing can be left to the flat band (a negative ask) or have a column left out (foliage at its base)', () => {
    const solid = (i: number, j: number) => (i >= 2 && i <= 3 ? true : j < 15);
    const flat = occluderOf(0, 0, 6, 30, solid, undefined, () => -1)!;
    expect(flat.m[26 * 6 + 2]).toBe(0); // the flat 15 percent, 4 rows
    expect(flat.m[25 * 6 + 2]).toBe(1);
    const some = occluderOf(0, 0, 6, 30, solid, undefined, () => 9, (i) => i !== 3)!;
    expect(some.m[29 * 6 + 2]).toBe(0); // the trunk column the caller allows
    expect(some.m[29 * 6 + 3]).toBe(1); // the column it does not stays a silhouette to its bottom
  });
  it('foliage is a green that leads red and blue; a trunk, a stone and a post are not', () => {
    expect(isFoliageColour(60, 140, 50)).toBe(true);
    expect(isFoliageColour(120, 80, 40)).toBe(false); // bark
    expect(isFoliageColour(150, 150, 140)).toBe(false); // stone
    expect(isFoliageColour(40, 40, 50)).toBe(false); // dark iron
  });
  const img = (w: number, h: number) => ({ w, h, data: new Uint8ClampedArray(w * h * 4).fill(255) });
  it('a blade loses the px inside the silhouette above the band and keeps the ones in the band or outside', () => {
    const o = solidBox(0, 0, 10, 20);
    const f = img(10, 8);
    const c = clipFrame(f, 0, 14, false, [o])!;
    const alpha = (y: number, x: number) => c.data[(y * 10 + x) * 4 + 3];
    expect(alpha(0, 5)).toBe(0); // y 14, above the band (rows 17 and down are free)
    expect(alpha(2, 5)).toBe(0); // y 16
    expect(alpha(3, 5)).toBe(255); // y 17, the foot band
    expect(f.data[3]).toBe(255); // the source stays whole
    expect(clipFrame(f, 40, 14, false, [o])).toBeNull();
    expect(clipFrame(f, 0, 17, false, [o])).toBeNull();
  });
  it('a turned round frame is read from the other side', () => {
    const o = occluderOf(0, 0, 4, 10, (i) => i < 2)!;
    const f = img(4, 1);
    const plain = clipFrame(f, 0, 0, false, [o])!;
    const flipped = clipFrame(f, 0, 0, true, [o])!;
    expect([...plain.data].filter((_, q) => q % 4 === 3)).toEqual([0, 0, 255, 255]);
    expect([...flipped.data].filter((_, q) => q % 4 === 3)).toEqual([255, 255, 0, 0]);
  });
  it('the plate\'s flower clumps are their own silhouette above the band, and the valley has them', () => {
    const e = keepOut([100, [[5, 7], [4, 8], null, [5, 5], [5, 6], [5, 6], [5, 6], [5, 6]]])!;
    expect([e.x, e.y, e.w, e.h]).toEqual([4, 100, 5, 8]);
    expect(e.m[0 * 5 + 1]).toBe(1); // row 0, x 5
    expect(e.m[0 * 5 + 0]).toBe(0); // x 4 is not on row 0
    expect(e.m[2 * 5 + 2]).toBe(0); // the empty row
    expect(e.m[7 * 5 + 1]).toBe(0); // the last row is the foot band
    expect(data.keep?.length).toBeGreaterThan(0);
    expect((data.keep ?? []).every((k) => keepOut(k) !== null)).toBe(true); // the file's own clumps read in this format
  });
});

describe('the grass mask on a sprite', () => {
  const tips = [10, 10, 12, 12, 20, Infinity, 14];
  it('gives each frame column the row the tip of its land column falls at, h where there is no tip', () => {
    // a 7 px frame drawn at 1 land px per frame px from land column 100 (x0 = 100), top at land row 0
    expect([...maskRows(tips, 100, 100, 1, 0, 1, 7, 30, false)]).toEqual([10, 10, 12, 12, 20, 30, 14]);
  });
  it('reads the columns mirrored when the sprite is flipped', () => {
    expect([...maskRows(tips, 100, 100, 1, 0, 1, 7, 30, true)]).toEqual([14, 30, 20, 12, 12, 10, 10]);
  });
  it('shifts the rows by the frame top and scales them by the row size', () => {
    expect([...maskRows([20], 0, 0, 1, 10, 2, 1, 30, false)]).toEqual([5]);
    // a tip above the frame's top is row 0
    expect([...maskRows([4], 0, 0, 1, 10, 1, 1, 30, false)]).toEqual([0]);
    // a tip below the frame's bottom hides nothing
    expect([...maskRows([60], 0, 0, 1, 10, 1, 1, 30, false)]).toEqual([30]);
  });
  it('brings a tip down to the cap, so the grass never hides more of the body than its share', () => {
    expect(capTip(5, 100, 40, 0.5)).toBe(80);
    expect(capTip(90, 100, 40, 0.5)).toBe(90);
    expect([...maskRows([5], 0, 0, 1, 0, 1, 1, 100, false, capTip(5, 100, 40, 0.5))]).toEqual([80]);
  });
  it('takes a smaller share for the small creatures than for the tall ones', () => {
    expect(hideShareOf('core/base-kit:creatures/hare_alert_left')).toBeLessThan(hideShareOf('core/base-kit:creatures/roe_alert_left'));
    expect(hideShareOf('core/base-kit:creatures/wolf_idle_left')).toBeGreaterThanOrEqual(hideShareOf('core/base-kit:creatures/sparrow_idle_left'));
  });
});

describe("the blades in front of a body's feet are the meadow's own, fixed in the world (owner 08.12: grass walked with the figure)", () => {
  const all = (): boolean => true;
  const at = (ax: number, ay: number, capH?: number) => new Map(footSlots(pools, { ax, ay, hw: 12 }, all, capH, 5, capH === undefined ? 0 : 3).map((s) => [`${s.cx}:${s.cy}`, s]));

  it('a body moved leaves every blade where it stood: same cell, same x, same y, same drawing', () => {
    for (const capH of [undefined, 10]) {
      const before = at(300, 400, capH);
      for (const [dx, dy] of [[1, 0], [4, 0], [0, 1], [0, 3], [9, 5], [16, 0], [64, 0], [0, 64]] as const) {
        for (const [key, s] of at(300 + dx, 400 + dy, capH)) {
          const home = footSlot(pools, s.cx, s.cy);
          expect([s.ax, s.ay, s.piece, s.flip]).toEqual([home.ax, home.ay, home.piece, home.flip]);
          const was = before.get(key);
          if (was) expect(was).toEqual(s);
        }
      }
      // a step of a few px keeps most of the grass it stood in: it passes through, it is not carried
      const kept = [...at(304, 400, capH).keys()].filter((k) => before.has(k));
      expect(kept.length).toBeGreaterThan(before.size / 2);
    }
  });

  it('stands in front of the feet across their width, and none where there is no meadow', () => {
    const body = { ax: 300, ay: 400, hw: 12 };
    const slots = footSlots(pools, body, all);
    for (const s of slots) {
      expect(s.ay).toBeGreaterThanOrEqual(body.ay);
      expect(s.ay).toBeLessThan(body.ay + FOOT.depth);
    }
    for (let x = body.ax - body.hw; x <= body.ax + body.hw; x++) expect(slots.some((s) => Math.abs(s.ax - x) <= pools.pieces[s.piece]!.w / 2)).toBe(true);
    expect(footSlots(pools, body, () => false)).toEqual([]);
  });

  it('a capped body takes the taller drawings from further in front, so their tops reach no higher than the cap and its drop', () => {
    for (const s of footSlots(pools, { ax: 300, ay: 400, hw: 6 }, all, 3, 1, 1)) {
      expect(s.ay - pools.pieces[s.piece]!.h).toBeGreaterThanOrEqual(400 - 3 - 1 - FOOT.depth - 1);
    }
  });

  it("shows a slot only over the body's lower box, so nothing appears on the open ground beside it", () => {
    const body = { ax: 100, ay: 200, hw: 10 };
    for (let fx = 70; fx <= 130; fx += 3) {
      const c = footCrop(body, fx, 203, 20, 18);
      if (!c) continue;
      expect(fx - 10 + c.x).toBeGreaterThanOrEqual(body.ax - body.hw - FOOT.margin);
      expect(fx - 10 + c.x + c.w).toBeLessThanOrEqual(body.ax + body.hw + FOOT.margin);
      expect(203 - 18 + c.y + c.h).toBeLessThanOrEqual(body.ay + 1);
    }
    expect(footCrop(body, 140, 203, 20, 18)).toBeUndefined();
    expect(footCrop(body, 100, 203, 20, 18, 195)!.y).toBe(10);
  });
});

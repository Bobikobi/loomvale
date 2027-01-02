import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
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
  footEdge,
  footSlot,
  pieceTops,
  satOf,
  anySet,
  flatBounds,
  tooth,
  keepOut,
  lean,
  isWoodColour,
  capTip,
  hasFaceLimit,
  hideShareOf,
  maskRows,
  isFoliageColour,
  occluderOf,
  pieceRgba,
  poolsOf,
  restFrame,
  type BladesData,
  type Spec,
  bladeShade,
  ShadeCopies,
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
  it('lets the grass reach a little further up a sparrow or a crow than a hare, over its feet and lower belly, and never as far as a roe', () => {
    for (const kind of ['sparrow', 'crow']) {
      const share = hideShareOf(`core/base-kit:creatures/${kind}_idle_front`);
      expect(share).toBeGreaterThan(hideShareOf('core/base-kit:creatures/hare_alert_left'));
      expect(share).toBeLessThan(hideShareOf('core/base-kit:creatures/roe_alert_left'));
    }
  });
  it('stops a wolf and a roe under the muzzle but does not read a round bird as all face', () => {
    expect(hasFaceLimit('core/base-kit:creatures/wolf_idle_front')).toBe(true);
    expect(hasFaceLimit('core/base-kit:creatures/roe_alert_front')).toBe(true);
    expect(hasFaceLimit('core/base-kit:creatures/hare_alert_front')).toBe(true);
    expect(hasFaceLimit('core/base-kit:creatures/sparrow_idle_front')).toBe(false);
    expect(hasFaceLimit('core/base-kit:creatures/crow_idle_front')).toBe(false);
  });
});

describe("the grass that hides a body is the meadow's own, fixed in the world (owner 08.12: grass walked with the figure)", () => {
  const all = (): boolean => true;
  // every drawing as a comb: a different height in each column, so the cut's shape shows which grass made it
  const tops = (piece: number): Int16Array => Int16Array.from({ length: pools.pieces[piece]!.w }, (_, x) => (x * 5 + piece) % 4);
  const line = (ax: number, ay: number, capH?: number): Map<number, number> => {
    const e = footEdge(pools, tops, { ax, ay, hw: 12 }, all, capH)!;
    return new Map([...e.tips].map((t, i) => [e.x0 + i, t] as const));
  };

  it('a slot is where it is, whatever stands there: its x, y, drawing and turn come from its cell alone', () => {
    for (let cx = 40; cx < 60; cx++) {
      const s = footSlot(pools, cx, 200);
      expect(footSlot(pools, cx, 200)).toEqual(s);
      expect(Math.abs(s.ax - cx * FOOT.w - 0)).toBeLessThanOrEqual(1);
      expect(s.ay - 200 * FOOT.h).toBeLessThan(FOOT.h);
    }
  });

  it('a body moved up to a tile sideways leaves the cut where it was in every world column both stand in', () => {
    for (const capH of [undefined, 9]) {
      const before = line(300, 400, capH);
      for (const dx of [1, 4, 9, 16, 33, 64]) {
        let shared = 0;
        for (const [x, t] of line(300 + dx, 400, capH)) {
          // the ends of a window have fewer neighbours to spread from, past anything a body of this width draws
          if (!before.has(x) || x - (300 + dx) < -24 || x - 300 > 24) continue;
          expect(t).toBe(before.get(x));
          shared++;
        }
        if (dx < 40) expect(shared).toBeGreaterThan(0);
      }
    }
  });

  it('a body walking up or down gains or loses no whole blade at once: the hidden height of a column changes a little at a time', () => {
    for (const ax of [300, 911, 2048]) {
      let was: Map<number, number> | undefined;
      for (let ay = 400; ay <= 440; ay += 0.5) {
        const now = new Map([...line(ax, ay)].filter(([x, t]) => Math.abs(x - ax) <= 12 && Number.isFinite(t)).map(([x, t]) => [x, ay - t] as const));
        if (was) for (const [x, h] of now) if (was.has(x)) expect(Math.abs(h - was.get(x)!)).toBeLessThanOrEqual(3);
        was = now;
      }
    }
  });

  it('a capped body is cut no higher than its cap, and never along a ruled line', () => {
    const e = footEdge(pools, tops, { ax: 300, ay: 400, hw: 14 }, all, 9)!;
    let run = 0;
    let longest = 0;
    e.tips.forEach((t, i) => {
      expect(t).toBeGreaterThanOrEqual(400 - 9);
      run = i && t === e.tips[i - 1] ? run + 1 : 1;
      longest = Math.max(longest, run);
    });
    expect(longest).toBeLessThan(10);
  });

  it('cuts nothing where there is no meadow', () => {
    expect(footEdge(pools, tops, { ax: 300, ay: 400, hw: 12 }, () => false)).toBeUndefined();
  });

  it('the teeth stay in their columns and only lower the cut', () => {
    for (let x = -30; x < 30; x++) {
      expect(tooth(x, 3)).toBeGreaterThanOrEqual(0);
      expect(tooth(x, 3)).toBeLessThanOrEqual(3);
      expect(tooth(x, 1)).toBeLessThanOrEqual(1);
    }
  });

  it("reads a drawing's tops column by column", () => {
    const p = pools.pieces[0]!;
    const sheet = { w: p.sx + p.w, h: p.sy + p.h, data: new Uint8ClampedArray((p.sx + p.w) * (p.sy + p.h) * 4) };
    sheet.data[((p.sy + 2) * sheet.w + p.sx + 1) * 4 + 3] = 255;
    const t = pieceTops(sheet, p);
    expect(t[1]).toBe(2);
    expect(t[0]).toBe(-1);
  });
});

describe('a blade in the shade', () => {
  it('takes the whole shade by day, as the sheet reads', () => {
    for (const al of [0.6, 0.75, 0.9]) {
      expect(bladeShade(255, al)).toBe(1);
      expect(bladeShade(0, al)).toBe(0);
    }
    expect(bladeShade(Math.round(255 * 0.375), 0.75)).toBeCloseTo(0.5, 2);
  });
  it('fades with the shadows and is gone after dark, although the walls keep their full alpha in the sheet', () => {
    expect(bladeShade(255, 0.3)).toBeCloseTo(0.5, 5);
    expect(bladeShade(255, 0)).toBe(0);
    let last = bladeShade(255, 0.6);
    for (let al = 0.59; al >= 0; al -= 0.01) {
      const v = bladeShade(255, al);
      expect(v).toBeLessThanOrEqual(last);
      expect(last - v).toBeLessThan(0.03);
      last = v;
    }
  });
});

describe("the grass's copies of the shadows", () => {
  it('reads every unit again after the sheets were drawn again, not only the first one asked', () => {
    const copies = new ShadeCopies<string>();
    let drawing = 'noon';
    const ask = (unit: string, drawn: number, now: number): string => copies.get(unit, drawn, now, () => `${unit} ${drawing}`);
    expect(ask('0,1', 1, 0)).toBe('0,1 noon');
    expect(ask('0,2', 1, 0)).toBe('0,2 noon');
    drawing = 'night';
    expect(ask('0,1', 2, 2000)).toBe('0,1 night');
    // the units take turns: one read a pass, the next one half a second later
    expect(ask('0,2', 2, 2000)).toBe('0,2 noon');
    expect(ask('0,2', 2, 2500)).toBe('0,2 night');
  });
  it('leaves no unit behind when the sheets are drawn again all the time', () => {
    const copies = new ShadeCopies<number>();
    const units = ['a', 'b', 'c', 'd', 'e'];
    const read = new Map<string, number>();
    for (let pass = 0; pass < 40; pass++) {
      const now = pass * 500;
      for (const u of units) copies.get(u, pass, now, () => (read.set(u, now), now));
      for (const u of units) expect(now - read.get(u)!).toBeLessThanOrEqual(3000);
    }
  });
  it('read off the thread: reads only the first copy, asks for one unit at a time, oldest first, once a second, and takes what comes', () => {
    const copies = new ShadeCopies<string>();
    const ask = (unit: string, now: number): string => copies.held(unit, 1, now, () => `${unit} first`);
    expect([ask('a', 0), ask('b', 100)]).toEqual(['a first', 'b first']);
    expect(copies.due(1, 5000)).toBeUndefined();
    expect(copies.due(2, 900)).toBeUndefined();
    // the longest waiting one first, and nothing else while it is on its way
    expect([copies.due(2, 2000), copies.due(2, 2000)]).toEqual(['a', undefined]);
    expect(copies.waiting()).toBe(true);
    expect(ask('a', 2500)).toBe('a first');
    copies.put('a', 'a second', 2);
    expect(ask('a', 2500)).toBe('a second');
    expect(copies.due(2, 2500)).toBe('b');
    copies.put('b', 'b second', 2);
    expect(copies.waiting()).toBe(false);
    // asked a moment ago: not again within the second, then again once the sheets are newer
    expect(copies.due(3, 2900)).toBeUndefined();
    expect(copies.due(3, 3100)).toBe('a');
    // no answer for five seconds: asked again
    expect(copies.due(3, 8000)).toBeUndefined();
    expect(copies.due(3, 8200)).toBeDefined();
    copies.drop('a');
    copies.drop('b');
    copies.put('b', 'late', 2);
    expect(ask('b', 4000)).toBe('b first');
  });
  it('after an hour behind a room every copy is old: the units in the view are asked for first, and the grass there is told before the rest are in', () => {
    const copies = new ShadeCopies<string>();
    const units = ['a', 'b', 'c', 'd', 'e', 'f'];
    units.forEach((u, k) => copies.held(u, 1, k, () => 'old'));
    // the two around the door are the ones read last, so by age alone they would come last
    const seen = (u: string) => u === 'e' || u === 'f';
    const order: string[] = [];
    let told = 0;
    for (let now = 60_000; order.length < units.length; now += 16) {
      const u = copies.due(2, now, seen, 0)!;
      order.push(u);
      copies.put(u, 'new', 2);
      if (!told && !copies.owed(2, seen)) told = order.length;
    }
    expect(order).toEqual(['e', 'f', 'a', 'b', 'c', 'd']);
    expect(told).toBe(2);
  });
  it('a unit in the view that is on its way is still owed; one outside it is not waited for', () => {
    const copies = new ShadeCopies<string>();
    for (const u of ['in', 'out']) copies.held(u, 1, 0, () => 'old');
    const seen = (u: string) => u === 'in';
    expect(copies.due(2, 5000, seen, 0)).toBe('in');
    expect(copies.owed(2, seen)).toBe(true);
    copies.put('in', 'new', 2);
    expect(copies.due(2, 5016, seen, 0)).toBe('out');
    expect([copies.owed(2, seen), copies.waiting()]).toEqual([false, true]);
  });
  it('just back from a room a unit drawn twice in the first frames is asked again at once, and is owed until its last drawing is in', () => {
    const copies = new ShadeCopies<string>();
    copies.held('in', 1, 0, () => 'old');
    const seen = () => true;
    expect(copies.due(2, 60_000, seen, 0)).toBe('in');
    copies.put('in', 'first', 2);
    // the second drawing comes 16 ms later: the usual second between two readings would hold the old hour's shade that long
    expect([copies.due(3, 60_016), copies.owed(3, seen)]).toEqual([undefined, true]);
    expect(copies.due(3, 60_016, seen, 0)).toBe('in');
    copies.put('in', 'second', 3);
    expect([copies.owed(3, seen), copies.peek('in')]).toEqual([false, 'second']);
  });
  it('outdoors no unit is asked whether it is in view', () => {
    const copies = new ShadeCopies<string>();
    copies.held('a', 1, 0, () => 'old');
    copies.held('b', 1, 1, () => 'old');
    expect(copies.due(2, 5000)).toBe('a');
  });
  it('keeps a copy for a second, and as long as the sheets are the same', () => {
    const copies = new ShadeCopies<number>();
    let reads = 0;
    const ask = (drawn: number, now: number): number => copies.get('0,1', drawn, now, () => ++reads);
    expect([ask(1, 0), ask(2, 400), ask(2, 1001), ask(2, 9000)]).toEqual([1, 1, 2, 2]);
  });
});

describe('restFrame', () => {
  it('reads a swaying piece at its unleaned frame whichever way it leans, so the sway does not change what the grass is cut around', () => {
    expect(['152:0', '152:2', '152:-1', '152:-2'].map(restFrame)).toEqual(['152:0', '152:0', '152:0', '152:0']);
    expect(['__BASE', 'oak-3'].map(restFrame)).toEqual([null, null]);
  });
});

describe('the mask table (satOf, anySet)', () => {
  it('answers whether a rectangle of the mask holds a set px, as a walk over it does', () => {
    const w = 7;
    const h = 5;
    const d = new Uint8Array(w * h);
    for (const [x, y] of [[2, 1], [6, 4], [0, 3]]) d[y! * w + x!] = 1;
    const m = { w, h, d };
    const t = satOf(m);
    expect(satOf(m)).toBe(t);
    for (let v0 = -2; v0 < h + 2; v0++) for (let v1 = v0; v1 < h + 2; v1++) for (let u0 = -2; u0 < w + 2; u0++) for (let u1 = u0; u1 < w + 2; u1++) {
      let any = false;
      for (let y = Math.max(0, v0); y <= Math.min(h - 1, v1); y++) for (let x = Math.max(0, u0); x <= Math.min(w - 1, u1); x++) if (d[y * w + x] === 1) any = true;
      expect(anySet(t, w, h, u0, v0, u1, v1)).toBe(any);
    }
  });
});

describe('flatBounds', () => {
  // the engine's own component, read from the package (its export map lists no file inside it)
  const require = createRequire(import.meta.url);
  const GetBounds = require(join(dirname(require.resolve('phaser/package.json')), 'src/gameobjects/components/GetBounds.js')) as object;
  // the engine's own getBounds, read off a stand-in with the engine's display size getters
  const engine = (a: { x: number; y: number; scaleX: number; scaleY: number; originX: number; originY: number; rotation: number; frame: { realWidth: number; realHeight: number } }): { x: number; y: number; width: number; height: number; right: number; bottom: number } => {
    const o = Object.assign(Object.create(null), a, GetBounds, {
      parentContainer: null,
      get displayWidth() { return Math.abs(a.scaleX * a.frame.realWidth); },
      get displayHeight() { return Math.abs(a.scaleY * a.frame.realHeight); },
    }) as { getBounds(r?: unknown): { x: number; y: number; width: number; height: number; right: number; bottom: number } };
    return o.getBounds();
  };
  it('writes the numbers the engine writes for a sprite that is not turned, to the last bit', () => {
    let seed = 7;
    const rnd = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const out = { x: 0, y: 0, width: 0, height: 0 };
    for (let n = 0; n < 500; n++) {
      const a = {
        x: rnd() * 900 - 100,
        y: rnd() * 700 - 100,
        scaleX: (rnd() < 0.3 ? -1 : 1) * (0.5 + rnd() * 2),
        scaleY: (rnd() < 0.3 ? -1 : 1) * (0.5 + rnd() * 2),
        originX: rnd() < 0.5 ? 0.5 : rnd(),
        originY: rnd() < 0.5 ? 1 : rnd(),
        rotation: 0,
        frame: { realWidth: 1 + Math.floor(rnd() * 200), realHeight: 1 + Math.floor(rnd() * 200) },
      };
      expect(flatBounds(a, out)).toBe(true);
      const e = engine(a);
      expect([out.x, out.y, out.width, out.height, out.x + out.width, out.y + out.height]).toEqual([e.x, e.y, e.width, e.height, e.right, e.bottom]);
    }
  });
  it('leaves a turned sprite and one in a container to the engine, and writes nothing for them', () => {
    const out = { x: 1, y: 2, width: 3, height: 4 };
    const a = { x: 10, y: 10, scaleX: 1, scaleY: 1, originX: 0.5, originY: 1, rotation: 0.3, frame: { realWidth: 8, realHeight: 8 } };
    expect(flatBounds(a, out)).toBe(false);
    expect(flatBounds({ ...a, rotation: 0, parentContainer: {} }, out)).toBe(false);
    expect(out).toEqual({ x: 1, y: 2, width: 3, height: 4 });
  });
});

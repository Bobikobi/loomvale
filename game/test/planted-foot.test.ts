/** The planted-foot mechanism's pure part (track #1309): plants read from a sheet's pixels, and the offset that keeps the planted sole on the ground. */
import { describe, expect, test } from 'vitest';

import { type FootCell, footCells, plantTrack, plantsOf } from '../src/planted-foot';

/** A synthetic in-place walk: 8 cells of 16 x 16, each foot a 2 x 3 block at x = 4 (left) or 11 (right) whose sole row is `soles[c]`. */
const SOLES: [number, number][] = [[15, 12], [15, 13], [12, 15], [12, 15], [15, 12], [15, 15], [13, 15], [12, 15]];
const opaque = (cell: number, x: number, y: number): boolean => {
  const [l, r] = SOLES[cell]!;
  return (x >= 4 && x < 6 && y > l - 3 && y <= l) || (x >= 11 && x < 13 && y > r - 3 && y <= r);
};

describe('the plants of a sheet are read from its pixels', () => {
  const cells = footCells(opaque, 8, 16, 16);

  test('which foot is down in each cell, and where its sole sits', () => {
    expect(cells.map((c) => c.down)).toEqual(['L', 'L', 'R', 'R', 'L', 'both', 'R', 'R']);
    expect(cells[0]!.L).toEqual([4.5, 15]);
    expect(cells[0]!.R[1]).toBe(12);
  });

  test('the plants are the runs of one foot down alone; both-down cells are the handover', () => {
    expect(plantsOf(cells)).toEqual([
      { foot: 'L', from: 0, to: 2 },
      { foot: 'R', from: 2, to: 4 },
      { foot: 'L', from: 4, to: 5 },
      { foot: 'R', from: 6, to: 8 },
    ]);
  });

  test('a run that wraps the sheet end is one plant', () => {
    const wrapped = footCells((c, x, y) => opaque((c + 1) % 8, x, y), 8, 16, 16);
    expect(plantsOf(wrapped).filter((p) => p.foot === 'R').length).toBeGreaterThan(0);
    expect(plantsOf(wrapped).some((p) => p.foot === "L" && p.to > 8)).toBe(true);
  });
});

/** The feet of two real sheets, read from their pixels (x the mean of the lowest three rows, y the lowest row; foot down within 1 px of that foot's lowest row). */
const table = (rows: [number, number, number, number][]): FootCell[] => {
  const lowL = Math.max(...rows.map((r) => r[1]));
  const lowR = Math.max(...rows.map((r) => r[3]));
  return rows.map(([lx, ly, rx, ry]) => {
    const l = ly >= lowL - 1;
    const r = ry >= lowR - 1;
    return { down: l && r ? 'both' : l ? 'L' : r ? 'R' : 'none', L: [lx, ly], R: [rx, ry] };
  });
};
/** today's `human_slow_walk_front`: 8 cells, 4.36 art px a cell */
const SLOW = table([[57, 117, 71.5, 110], [57, 117, 64, 116], [57, 111, 69.5, 117], [57.5, 110, 71, 117], [57, 117, 70.5, 110], [58, 117, 65, 117], [58, 113, 69, 117], [56.5, 110, 71.5, 117]]);
/** X5-B (the slow-step trial sheet): 10 cells, 9.846 art px a cell */
const X5B = table([[55, 116, 71, 115], [55, 116, 67.5, 112], [55, 115, 66.5, 111], [55, 115, 67.5, 112], [55, 115, 67.5, 113], [55, 115, 71, 116], [58.5, 112, 71, 116], [59.5, 111, 71, 115], [58.5, 112, 71, 115], [58, 112, 71, 115]]);
const SHEETS = [
  { name: 'slow_walk front', cells: SLOW, cellPx: 4.36, k: 0.7 },
  { name: 'X5-B', cells: X5B, cellPx: 9.846, k: 0.7 },
];
const DOWN: [number, number] = [0, 1];
const DIAG: [number, number] = [Math.SQRT1_2, Math.SQRT1_2];

/** Walks the drawn body over `cycles` cycles at 1/64 of a cell a frame and reports the largest drawn step (as a multiple of the walk's own) and each plant's slip (share of the walk). */
function walk(sheet: (typeof SHEETS)[number], cap: number, heading: [number, number] = DOWN) {
  const { cells, cellPx, k } = sheet;
  const n = cells.length;
  const plants = plantsOf(cells);
  const track = plantTrack(cells, plants, cellPx, heading, k, false, cap);
  const du = 1 / 8;
  let worst = 0;
  let prev = track.at(0);
  for (let u = du; u < 3 * n; u += du) {
    const o = track.at(u);
    const step = Math.hypot(cellPx * du * heading[0] + o[0] - prev[0], cellPx * du * heading[1] + o[1] - prev[1]) / (cellPx * du);
    worst = Math.max(worst, step);
    prev = o;
  }
  // the sole's place on the ground over a plant, against the body's travel
  const slips = plants.map((p) => {
    const foot = (v: number): [number, number] => {
      const x = Math.min(p.to - 0.5, Math.max(p.from + 0.5, v)) - 0.5;
      const i = Math.floor(x);
      const t = x - i;
      const a = cells[((i % n) + n) % n]![p.foot];
      const b = cells[(((i + 1) % n) + n) % n]![p.foot];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    };
    const ground = (v: number): [number, number] => {
      const o = track.at(v);
      const f = foot(v);
      return [v * cellPx * heading[0] + o[0] + k * f[0], v * cellPx * heading[1] + o[1] + k * f[1]];
    };
    const a = ground(p.from + 0.01);
    const b = ground(p.to - 0.01);
    return Math.hypot(b[0] - a[0], b[1] - a[1]) / ((p.to - p.from - 0.02) * cellPx);
  });
  return { worst, slips, anchor: track.anchor, track };
}

describe('the offset is a closed curve with no snap, held to the catch-up cap', () => {
  for (const sheet of SHEETS) {
    test(`${sheet.name}: periodic, zero in the contact pose, no step above the cap`, () => {
      const { track, worst } = walk(sheet, 2);
      const n = sheet.cells.length;
      for (const u of [0.3, 1.7, 3.1, 4.9]) {
        expect(track.at(u + n)[0]).toBeCloseTo(track.at(u)[0], 6);
        expect(track.at(u + n)[1]).toBeCloseTo(track.at(u)[1], 6);
      }
      const both = sheet.cells.findIndex((c) => c.down === 'both');
      expect(Math.abs(track.at(both + 0.5)[1])).toBeLessThan(0.5);
      expect(worst).toBeLessThanOrEqual(2 + 1e-6);
    });

    test(`${sheet.name}: a higher cap holds the foot more, a lower one less; the step follows the cap`, () => {
      const caps = [1, 2, 3, 5, 8].map((cap) => ({ cap, ...walk(sheet, cap) }));
      for (let i = 1; i < caps.length; i++) expect(caps[i]!.anchor).toBeGreaterThanOrEqual(caps[i - 1]!.anchor);
      for (const c of caps) expect(c.worst).toBeLessThanOrEqual(c.cap + 1e-6);
      expect(caps[0]!.anchor).toBe(0);
      expect(Math.max(...caps[4]!.slips)).toBeLessThan(0.1);
    });

    test(`${sheet.name}: a diagonal heading holds the same way`, () => {
      const { slips, worst } = walk(sheet, 8, DIAG);
      expect(Math.max(...slips)).toBeLessThan(0.1);
      expect(worst).toBeLessThanOrEqual(8 + 1e-6);
    });
  }

  test('the numbers of the trade, printed once for the report', () => {
    const rows: string[] = [];
    for (const sheet of SHEETS) {
      for (const cap of [1, 2, 3, 4, 5, 6]) {
        const w = walk(sheet, cap);
        rows.push(`${sheet.name} cap ${cap}: anchor ${w.anchor.toFixed(2)} worst plant slip ${(Math.max(...w.slips) * 100).toFixed(0)}% max step ${w.worst.toFixed(2)}x`);
      }
    }
    expect(rows.length).toBe(12);
    if (process.env.PLANT_TABLE) console.log(rows.join('\n'));
  });

  test('a sheet with no free cell is not held at all', () => {
    const none: FootCell[] = [0, 1, 2, 3].map((c) => ({ down: c % 2 ? 'L' : 'R', L: [4, 15], R: [11, 15] }));
    expect(plantTrack(none, plantsOf(none), 4, DOWN, 0.7, false).anchor).toBe(0);
    expect(plantTrack([], [], 4, DOWN, 0.7, false).at(3)).toEqual([0, 0]);
  });
});

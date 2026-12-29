import { describe, expect, it } from 'vitest';
import { CAMPFIRE_SPLIT } from '../src/effects';
import { FIRE_ANSWER_LOOK } from '../src/fire-answer';
import { bandRows, bendShifts, mirrorFlame, shapeColdFlame } from '../src/flame-bend';

const UNIT = 3.4;
const RISE = CAMPFIRE_SPLIT.row * UNIT;
const shifts = (lean: number, rise = RISE) => bendShifts([], CAMPFIRE_SPLIT.bands, lean, rise, UNIT, FIRE_ANSWER_LOOK.bendPower);

describe('the flame bends from its logs instead of turning on them', () => {
  it('bows the lowest opaque row with at most six art pixels level', () => {
    const raw = new Uint8ClampedArray(40 * 56 * 4).fill(255);
    const shaped = shapeColdFlame(raw, 40, 56, CAMPFIRE_SPLIT.row, 20);
    const edge = Array.from({ length: 40 }, (_, x) => {
      let y = 55;
      while (!shaped[(y * 40 + x) * 4 + 3]) y--;
      return y;
    });
    expect(edge[19]).toBe(39);
    expect(edge[0]).toBeLessThan(edge[19]! - 8);
    expect(edge[39]).toBeLessThan(edge[19]! - 8);
    expect(edge.join(',')).not.toBe([...edge].reverse().join(','));
    let level = 1;
    for (let x = 1; x < edge.length; x++) {
      level = edge[x] === edge[x - 1] ? level + 1 : 1;
      expect(level * 51 / 40).toBeLessThanOrEqual(6);
    }
    expect(raw.every((channel) => channel === 255)).toBe(true);
  });

  it('cuts the flame part into whole rows of level bands that tile it down to the seam', () => {
    const { row, seam, bands } = CAMPFIRE_SPLIT;
    expect(Number.isInteger(row / bands)).toBe(true);
    let at = 0;
    for (let i = 0; i < bands; i++) {
      const [from, to] = bandRows(CAMPFIRE_SPLIT, i);
      expect(from).toBe(at);
      at = to - (i === bands - 1 ? seam : 0);
    }
    expect(at).toBe(row);
  });

  it('never moves the band on the logs: its place at lean 0 and at the peak is the same, at any lean and any height', () => {
    const low = CAMPFIRE_SPLIT.bands - 1;
    for (const lean of [0, 0.1, FIRE_ANSWER_LOOK.flameLean, -FIRE_ANSWER_LOOK.flameLean]) for (const rise of [RISE * 0.6, RISE, RISE * 1.8]) expect(shifts(lean, rise)[low]).toBe(0);
    expect(shifts(0).every((shift) => shift === 0)).toBe(true);
  });

  it('shifts by whole flame pixels, further the higher the band, east for a lean to the east and mirrored to the west', () => {
    const east = shifts(FIRE_ANSWER_LOOK.flameLean);
    const west = shifts(-FIRE_ANSWER_LOOK.flameLean);
    for (let i = 0; i < east.length; i++) {
      expect(Math.abs(east[i]! / UNIT - Math.round(east[i]! / UNIT))).toBeLessThan(1e-9);
      expect(west[i]).toBe(-east[i]! + 0);
      if (i > 0) expect(Math.abs(east[i - 1]!)).toBeGreaterThanOrEqual(Math.abs(east[i]!));
    }
    expect(east[0]).toBeGreaterThan(0);
  });

  it('reaches as far where a tip usually stands as the old turn about the log line did: height x sin(lean), to within a flame pixel', () => {
    const lean = FIRE_ANSWER_LOOK.flameLean;
    const out = shifts(lean);
    // the band whose middle stands nearest 0.7 of the rise (a flame's usual tip)
    const i = out.findIndex((_, k) => Math.abs((CAMPFIRE_SPLIT.bands - k - 0.5) / CAMPFIRE_SPLIT.bands - 0.7) <= 0.5 / CAMPFIRE_SPLIT.bands);
    const d = ((CAMPFIRE_SPLIT.bands - i - 0.5) / CAMPFIRE_SPLIT.bands) * RISE;
    expect(Math.abs(out[i]! - d * Math.sin(lean))).toBeLessThanOrEqual(UNIT);
    // and the top band reaches a little further than the turn did at its own height
    expect(out[0]).toBeGreaterThanOrEqual(0.95 * RISE * Math.sin(lean) - UNIT);
  });

  it('bends, not leans: the body curves, with the lower half moving less than half of the tip', () => {
    const lean = shifts(FIRE_ANSWER_LOOK.flameLean);
    const half = lean[Math.floor(lean.length / 2)]!;
    expect(half).toBeLessThan(lean[0]! / 2);
  });
});

describe('the mirrored flame', () => {
  it('turns the flame about the middle of its fire and leaves the wood as drawn', () => {
    const [w, h, row, pivot] = [40, 56, CAMPFIRE_SPLIT.row, 20];
    const raw = new Uint8ClampedArray(w * h * 4).map((_, i) => (i * 7) % 251);
    const out = mirrorFlame(raw, w, h, row, pivot);
    const px = (a: Uint8ClampedArray, x: number, y: number) => [...a.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)];
    expect(px(out, pivot, 3)).toEqual(px(raw, pivot, 3));
    expect(px(out, 12, 9)).toEqual(px(raw, 28, 9));
    expect(px(out, 0, 9)).toEqual([0, 0, 0, 0]);
    expect([...out.subarray(row * w * 4)]).toEqual([...raw.subarray(row * w * 4)]);
  });
});

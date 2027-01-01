import { expect, test } from 'vitest';
import { FALL_HIT, FALL_REST, fallPiecePose, fallPieces, fallPose } from '../src/tree-fall';
import { breakWindows } from '../src/painted-fall';

const every = (from: number, to: number) => Array.from({ length: Math.floor((to - from) / 16) + 1 }, (_, i) => fallPose(from + i * 16));

test('a felled tree cracks, holds, cracks again and drops faster and faster', () => {
  expect(fallPose(0).lean).toBe(0);
  const held = every(90, 270).map((p) => p.lean);
  expect(Math.max(...held) - Math.min(...held)).toBeLessThan(1);
  const drop = [800, 950, 1080, 1190, 1290, FALL_HIT].map((t, i, all) => (i ? (fallPose(t).lean - fallPose(all[i - 1]!).lean) / (t - all[i - 1]!) : 0)).slice(1);
  expect(drop).toEqual([...drop].sort((a, b) => a - b));
  // no frame jumps: at sixty drawings a second the lean never moves more than 4 degrees at once
  const all = every(0, FALL_REST + 100);
  for (let i = 1; i < all.length; i++) expect(Math.abs(all[i]!.lean - all[i - 1]!.lean)).toBeLessThan(4);
});

test('the crown is pressed in where it lands, and the shade closes up under the tree', () => {
  expect(fallPose(0)).toMatchObject({ wide: 1, tall: 1, shade: 0, over: 1 });
  const lies = fallPose(FALL_REST);
  expect(lies.wide).toBeCloseTo(0.82, 2);
  expect(lies.over).toBeLessThan(0.02);
  expect(lies.shade).toBeGreaterThan(0.35);
  expect(Math.min(...every(FALL_HIT, FALL_REST).map((p) => p.wide))).toBeLessThan(lies.wide);
  const all = every(0, FALL_REST + 100);
  for (let i = 1; i < all.length; i++) expect(Math.abs(all[i]!.wide - all[i - 1]!.wide)).toBeLessThan(0.05);
});

test('broken boughs start at the crown, stay above the ground and settle within 350 ms', () => {
  const pieces = fallPieces('oak-42');
  expect(pieces).toEqual(fallPieces('oak-42'));
  expect(pieces).not.toEqual(fallPieces('oak-43'));
  expect(pieces).toHaveLength(6);
  for (const piece of pieces) {
    expect(fallPiecePose(piece, FALL_HIT)).toEqual({ x: 0, lift: 0, angle: 0 });
    let touched = false;
    for (let ms = FALL_HIT + 1; ms <= FALL_HIT + 450; ms++) {
      const pose = fallPiecePose(piece, ms);
      expect(pose.lift).toBeGreaterThanOrEqual(0);
      expect(pose.lift).toBeLessThanOrEqual(1 / 3);
      if (touched) expect(pose).toEqual(fallPiecePose(piece, ms - 1));
      touched ||= pose.lift === 0;
    }
    const rest = fallPiecePose(piece, FALL_HIT + 350);
    expect(rest.lift).toBe(0);
    expect(rest).toEqual(fallPiecePose(piece, FALL_HIT + 900));
    expect(Math.abs(rest.angle)).toBeGreaterThan(0);
  }
});

test('the windows take four leafy edges and two short lengths off the original silhouette', () => {
  const w = 120;
  const h = 150;
  const alpha = Uint8Array.from({ length: w * h }, (_, i) => {
    const x = i % w;
    const y = Math.floor(i / w);
    const leafy = ((x - 60) / 53) ** 2 + ((y - 44) / 41) ** 2 < 1 + 0.08 * Math.cos(x + y);
    return leafy || (y > 65 && x >= 55 && x <= 64) ? 255 : 0;
  });
  const split = 84;
  const shapes = [
    { x0: -60, y0: -150, w, h: split, alpha: alpha.subarray(0, split * w) },
    { x0: -60, y0: -150 + split, w, h: h - split, alpha: alpha.subarray(split * w) },
  ];
  const windows = breakWindows(shapes);
  expect(windows).toEqual(breakWindows(shapes));
  expect(windows.map((p) => p.bare)).toEqual([false, false, false, false, true, true]);
  for (const { part, x, y, width, height, bare } of windows) {
    expect(part).toBe(bare ? 1 : 0);
    const shape = shapes[part]!;
    expect(x + width).toBeLessThanOrEqual(shape.w);
    expect(y + height).toBeLessThanOrEqual(shape.h);
    let opaque = 0;
    let edge = false;
    for (let row = y; row < y + height; row++) {
      for (let col = x; col < x + width; col++) {
        if (shape.alpha[row * w + col]! < 128) continue;
        opaque++;
        edge ||= (col > x && shape.alpha[row * w + col - 1]! === 0)
          || (col + 1 < x + width && shape.alpha[row * w + col + 1]! === 0);
      }
    }
    expect(opaque / (width * height)).toBeGreaterThanOrEqual(0.35);
    expect(edge).toBe(true);
  }
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';

import { CONTENT_DIR } from '../src/load.js';
import { readPng } from '../src/pngcache.js';
import { KNOWN_FAILING, REAR_FRAMES_MIN, reachFault, reachOf } from '../src/side-reach-check.js';

const W = 40;
const H = 64;

/**
 * A left-facing figure per frame: a 6 px wide body from row 4 to row 59 (H = 56), and two feet in the lowest rows at the
 * given x (the hip is the body's x, 20). Each frame is [front foot x, rear foot x].
 */
function sheet(frames: [number, number][]): PNG {
  const png = new PNG({ width: W * frames.length, height: H });
  frames.forEach(([front, rear], f) => {
    const put = (x: number, y: number) => png.data.set([200, 150, 120, 255], (y * png.width + f * W + x) * 4);
    for (let y = 4; y <= 59; y++) for (let x = 17; x <= 22; x++) put(x, y);
    for (let y = 54; y <= 59; y++) for (const fx of [front, rear]) for (let x = fx - 1; x <= fx + 1; x++) put(x, y);
  });
  return png;
}

describe('side-reach-check', () => {
  test('a sheet whose feet all reach ahead of the hip fails (the new woman jog: 0.33 ahead, 0.16 behind)', () => {
    // body 56 rows: 0.33 = 18.5 px ahead of the hip, 0.16 = 9 px behind it
    const r = reachOf(sheet(Array.from({ length: 6 }, () => [1, 29] as [number, number])), W, H, 6);
    expect(r.meanAhead).toBeGreaterThan(0.3);
    expect(r.meanBehind).toBeLessThan(0.2);
    expect(reachFault(r)).toMatch(/ahead of the hip/);
  });

  test('a stride with the rear foot pushing off passes (the shipped human jog: 0.16 ahead, 0.22 behind)', () => {
    const r = reachOf(sheet([[11, 33], [12, 32], [14, 31], [11, 33]]), W, H, 4);
    expect(r.meanBehind).toBeGreaterThanOrEqual(r.meanAhead);
    expect(r.rearFrames).toBeGreaterThanOrEqual(REAR_FRAMES_MIN);
    expect(reachFault(r)).toBeNull();
  });

  test('balanced feet with no rear foot far behind fail on the push-off count', () => {
    const r = reachOf(sheet(Array.from({ length: 4 }, () => [14, 26] as [number, number])), W, H, 4);
    expect(r.rearFrames).toBe(0);
    expect(reachFault(r)).toMatch(/push off/);
  });

  test('wrapped sheets are read by rows', () => {
    const one = sheet([[11, 33], [12, 32]]);
    const wrapped = new PNG({ width: W * 1, height: H * 2 });
    one.bitblt(wrapped, 0, 0, W, H, 0, 0);
    one.bitblt(wrapped, W, 0, W, H, 0, H);
    expect(reachOf(wrapped, W, H, 2, 1).frames).toEqual(reachOf(one, W, H, 2).frames);
  });

  test('every shipped left gait sheet clears the bar except those listed as known failing', () => {
    const kit = (
      JSON.parse(readFileSync(join(CONTENT_DIR, 'kit', 'core', 'kit.json'), 'utf8')) as {
        kit: { sprites: Record<string, { file: string; w: number; h: number; frames?: number; cols?: number }> };
      }
    ).kit;
    const names = Object.keys(kit.sprites).filter((n) => /^chars\/[a-z]+_(walk|slow_walk|jog|run|reed-walker)_left$/.test(n));
    expect(names.length).toBeGreaterThanOrEqual(6);
    for (const name of names) {
      const s = kit.sprites[name]!;
      const fault = reachFault(reachOf(readPng(join(CONTENT_DIR, 'kit', 'core', s.file)), s.w, s.h, s.frames ?? 1, s.cols));
      if (KNOWN_FAILING[name] !== undefined) expect(fault, `${name} is listed as failing but now passes: take it off the list`).not.toBeNull();
      else expect(fault, name).toBeNull();
    }
  });
});

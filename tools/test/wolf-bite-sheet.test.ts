import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';

import { REPO_ROOT } from '../src/load.js';

/**
 * The wolf's leap bite (DECISIONS 2026-11-22): 13 frames on a 160 x 128 canvas, the stand 56 px in from the left, and the clip's
 * `root_dx` says how far the wolf has moved by its last frame. The world draws the stand at that shift when the clip ends, so the
 * sheet must hold what the data says: the first frame is the idle's stand shifted by the offset, and the last is the stand shifted
 * by the offset plus the root motion, with the wolf's paws on the ground line of both.
 */
const dir = join(REPO_ROOT, 'content', 'kit', 'core', 'creatures');
const read = (name: string): PNG => PNG.sync.read(readFileSync(join(dir, name)));
const box = (png: PNG, x0: number, w: number): { x0: number; x1: number; y1: number } => {
  let a = Infinity;
  let b = -1;
  let low = -1;
  for (let y = 0; y < png.height; y++) {
    for (let x = x0; x < x0 + w; x++) {
      if (png.data[(y * png.width + x) * 4 + 3]! > 0) {
        a = Math.min(a, x - x0);
        b = Math.max(b, x - x0);
        low = Math.max(low, y);
      }
    }
  }
  return { x0: a, x1: b, y1: low };
};

describe('the wolf bite sheet holds what its numbers say', () => {
  const bite = read('wolf_bite_left.png');
  const idle = read('wolf_idle_left.png');

  test('13 frames of 160 x 128', () => {
    expect([bite.width, bite.height]).toEqual([13 * 160, 128]);
  });

  test('the first frame is the idle\'s stand 56 px in, and the last is that stand moved by the root motion (-24)', () => {
    const stand = box(idle, 0, 128);
    const first = box(bite, 0, 160);
    const last = box(bite, 12 * 160, 160);
    // the nose and the paws are the stand's to the pixel; the tail tip is drawn a pixel or two differently from frame to frame
    expect(first.x0).toBe(stand.x0 + 56);
    expect(Math.abs(first.x1 - (stand.x1 + 56))).toBeLessThanOrEqual(2);
    expect(first.y1).toBe(stand.y1);
    expect(last.x0).toBe(stand.x0 + 56 - 24);
    expect(Math.abs(last.x1 - (stand.x1 + 56 - 24))).toBeLessThanOrEqual(2);
    expect(last.y1).toBe(stand.y1);
  });

  test('no frame is cut by the canvas edge', () => {
    for (let f = 0; f < 13; f++) {
      const b = box(bite, f * 160, 160);
      expect(b.x0, `frame ${f} left edge`).toBeGreaterThan(0);
      expect(b.x1, `frame ${f} right edge`).toBeLessThan(159);
    }
  });
});

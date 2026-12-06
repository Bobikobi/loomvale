/**
 * The silhouette points of the figure for the see-through (`game/src/painted-silhouette.ts`). The old read used the block's middle, `SEE_SAMPLE / 2` = 1.5, as a
 * pixel index: `(base + 1.5) * 4 + 3` is a whole number, but it lands on the GREEN channel of the pixel two along (`4 * (base + 2) + 1`), so a point
 * needed green in a pixel a fraction off, and an opaque pixel with no green (a dark outline) was missed.
 */
import { describe, expect, it } from 'vitest';
import { silhouettePoints } from '../src/painted-silhouette';

/** An RGBA sheet of `w` x `h`, opaque where `on(x, y)`, as a canvas's getImageData gives it (a Uint8ClampedArray). */
function sheet(w: number, h: number, on: (x: number, y: number) => boolean): Uint8ClampedArray {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y)) px[(y * w + x) * 4 + 3] = 255;
  return px;
}

describe('the figure\'s silhouette points', () => {
  it('the old index (base + 1.5) * 4 + 3 is the green channel of the pixel two along, not an alpha', () => {
    expect((10 + 1.5) * 4 + 3).toBe(4 * (10 + 2) + 1);
    // an opaque black pixel: alpha 255, green 0
    const px = sheet(6, 1, (x) => x === 1);
    expect(px[(0 + 1.5) * 4 + 3]).toBe(0);
    expect(silhouettePoints(px, 6, { x: 0, y: 0, w: 6, h: 1 }, 3, 1)).toEqual([[1.5 - 3, 0]]);
  });

  it('finds points on a body that is opaque, one per block of three art pixels from the lowest row up', () => {
    // a frame 9 wide and 12 tall at (2, 3) in a 20 x 20 sheet, opaque everywhere in its columns 3..5 and rows 0..10
    const px = sheet(20, 20, (x, y) => x >= 2 + 3 && x <= 2 + 5 && y >= 3 && y <= 3 + 10);
    const pts = silhouettePoints(px, 20, { x: 2, y: 3, w: 9, h: 12 }, 3, 1);
    // the lowest opaque row is 10; rows 10, 7, 4, 1 up from it; the middles of the blocks 3..5 is 4.5 -> pixel 4 (opaque)
    expect(pts).toEqual([[4.5 - 4.5, 0], [0, 3], [0, 6], [0, 9]]);
  });

  it('reads the pixel under the block\'s middle: a mark one pixel off the middle is not a point', () => {
    const px = sheet(9, 3, (x, y) => y === 0 && x === 1);
    expect(silhouettePoints(px, 9, { x: 0, y: 0, w: 9, h: 3 }, 3, 1)).toEqual([[1.5 - 4.5, 0]]);
    expect(silhouettePoints(sheet(9, 3, (x, y) => y === 0 && x === 0), 9, { x: 0, y: 0, w: 9, h: 3 }, 3, 1)).toEqual([]);
  });

  it('scales across and up, and an empty frame has no points', () => {
    const px = sheet(6, 6, () => true);
    const pts = silhouettePoints(px, 6, { x: 0, y: 0, w: 6, h: 6 }, 3, 2);
    expect(pts.length).toBe(4);
    expect(pts[0]).toEqual([(1.5 - 3) * 2, 0]);
    expect(silhouettePoints(sheet(6, 6, () => false), 6, { x: 0, y: 0, w: 6, h: 6 }, 3, 2)).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { solidOfRgba } from '../src/cast';
import { OPAQUE_ALPHA, opaqueBoxOf, unionRect } from '../src/opaque-box';
import { alphaOfRgba, solidOfAlpha } from '../src/sheet-alpha';

/** A sheet's alpha `w` x `h`, transparent, with the given pixels set to the given alpha. */
function sheet(w: number, h: number, dots: [number, number, number][]): Uint8Array {
  const px = new Uint8Array(w * h);
  for (const [x, y, a] of dots) px[y * w + x] = a;
  return px;
}

describe('opaqueBoxOf', () => {
  it('boxes the opaque pixels of a cell in the cell own px, right and bottom exclusive', () => {
    // two 4x4 cells side by side; the right cell has pixels at (1,1) and (2,3)
    const px = sheet(8, 4, [[5, 1, 255], [6, 3, 255]]);
    expect(opaqueBoxOf(px, 8, 4, 0, 4, 4)).toEqual([1, 1, 3, 4]);
  });

  it('never reads past its cell: the next cell of the sheet does not widen the box', () => {
    const px = sheet(8, 4, [[1, 1, 255], [4, 0, 255], [7, 3, 255]]);
    expect(opaqueBoxOf(px, 8, 0, 0, 4, 4)).toEqual([1, 1, 2, 2]);
  });

  it('gives [0, 0, 0, 0] for an empty cell', () => {
    const px = sheet(8, 4, [[6, 2, 255]]);
    expect(opaqueBoxOf(px, 8, 0, 0, 4, 4)).toEqual([0, 0, 0, 0]);
  });

  it('counts a pixel as opaque from the threshold up, as the per-frame read did', () => {
    const px = sheet(4, 4, [[0, 0, OPAQUE_ALPHA - 1], [2, 2, OPAQUE_ALPHA]]);
    expect(opaqueBoxOf(px, 4, 0, 0, 4, 4)).toEqual([2, 2, 3, 3]);
  });

  it('reads a cell of a lower row with the sheet stride', () => {
    // a 2x2 grid of 3x3 cells; the bottom-left cell has one pixel at its (2,0)
    const px = sheet(6, 6, [[2, 3, 200]]);
    expect(opaqueBoxOf(px, 6, 0, 3, 3, 3)).toEqual([2, 0, 3, 1]);
  });

  it('matches the old whole-frame read on a frame drawn alone', () => {
    // the old read drew one frame into its own canvas: the same array with stride = the frame width and the cell at 0,0
    const dots: [number, number, number][] = [[3, 5, 90], [9, 2, 255], [6, 11, 12]];
    const alone = sheet(12, 12, dots);
    const inSheet = sheet(36, 12, dots.map(([x, y, a]) => [x + 12, y, a] as [number, number, number]));
    expect(opaqueBoxOf(inSheet, 36, 12, 0, 12, 12)).toEqual(opaqueBoxOf(alone, 12, 0, 0, 12, 12));
  });
});

describe('unionRect', () => {
  it('holds every cell and nothing more', () => {
    expect(unionRect([{ x: 128, y: 0, w: 128, h: 128 }, { x: 384, y: 128, w: 128, h: 128 }])).toEqual({ x: 128, y: 0, w: 384, h: 256 });
  });

  it('is undefined for no cells', () => {
    expect(unionRect([])).toBeUndefined();
  });
});

describe('sheet alpha', () => {
  it('keeps the alpha byte of each RGBA pixel', () => {
    expect([...alphaOfRgba([9, 9, 9, 0, 9, 9, 9, 7, 9, 9, 9, 128, 9, 9, 9, 255], 4)]).toEqual([0, 7, 128, 255]);
  });

  it('gives the shadow pass the same solid bits it read from RGBA before', () => {
    const rgba = [0, 0, 0, 127, 0, 0, 0, 128, 0, 0, 0, 255, 0, 0, 0, 0];
    expect([...solidOfAlpha(alphaOfRgba(rgba, 4))]).toEqual([...solidOfRgba(rgba, 4)]);
  });
});

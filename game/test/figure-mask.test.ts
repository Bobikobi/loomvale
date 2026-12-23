import { describe, expect, test } from 'vitest';
import { layFigureMask, rowWith } from '../src/figure-mask';
import { GRADE_FS } from '../src/grade-shader';
import type { CasterCover } from '../src/pool-casters';

/** a 4 x 4 frame, all of it her body, its first texel's corner at world (10, 20), a texel half a unit */
const BODY = new Uint8Array(16).fill(255);
const lay = (covers: CasterCover[], flip = false, alpha: ArrayLike<number> = BODY): { rows: string[]; taken: number } => {
  const out = new Uint8Array(32).fill(7);
  const taken = layFigureMask(out, 8, alpha, 4, 0, 0, 4, 4, flip ? 12 : 10, 20, flip ? -0.5 : 0.5, 0.5, covers);
  return { taken, rows: [0, 1, 2, 3].map((j) => [...out.subarray(j * 8, j * 8 + 4)].map((v) => (v ? '#' : '.')).join('')) };
};
/** a cover over world (bx, by) of `bw` x `bh`, its picture given as rows */
const cover = (bx: number, by: number, bw: number, bh: number, pic: string[], more: { flipX?: boolean; step?: 4 } = {}): CasterCover => {
  const aw = pic[0]!.length;
  const flat = [...pic.join('')].map((c) => (c === '#' ? 255 : 0));
  return { view: { bx, by, bw, bh, cutX: 0, cutY: 0, cutW: aw, cutH: pic.length, flipX: more.flipX ?? false }, alpha: more.step ? flat.flatMap((a) => [255, 255, 255, a]) : flat, aw, ah: pic.length, ...(more.step ? { step: 4 as const } : {}) };
};

describe('her body less what stands in front of her', () => {
  test('nothing that covers her takes nothing', () => {
    expect(lay([cover(14, 20, 2, 2, ['##', '##'])])).toEqual({ taken: 0, rows: ['####', '####', '####', '####'] });
  });
  test('a trunk over her right side takes that side and no more, its own clear pixels nothing', () => {
    expect(lay([cover(11, 20, 1, 2, ['.#', '.#', '##', '##'])])).toEqual({ taken: 6, rows: ['###.', '###.', '##..', '##..'] });
  });
  test('flipped, the mask stays in her frame\'s own pixels: the same trunk takes the frame\'s other side', () => {
    expect(lay([cover(11, 20, 1, 2, ['.#', '.#', '##', '##'])], true).rows).toEqual(['.###', '.###', '..##', '..##']);
  });
  test('a flipped cover is read mirrored', () => {
    expect(lay([cover(11, 20, 1, 2, ['.#', '.#', '.#', '.#'], { flipX: true })]).rows).toEqual(['##.#', '##.#', '##.#', '##.#']);
  });
  test('a window of the painting (four bytes a pixel) is read by its alpha: thinned over her it takes nothing there', () => {
    expect(lay([cover(10, 21, 2, 1, ['##..', '####'], { step: 4 })]).rows).toEqual(['####', '####', '..##', '....']);
  });
  test('two covers over one texel count it once, and a clear texel of her frame is never hers', () => {
    const alpha = new Uint8Array(BODY);
    alpha[0] = 0;
    const c = cover(10, 20, 0.5, 2, ['#', '#', '#', '#']);
    expect(lay([c, c], false, alpha)).toEqual({ taken: 3, rows: ['.###', '.###', '.###', '.###'] });
  });
  test('the rows sent are the ones that hold her', () => {
    const px = new Uint8Array(32);
    px[9] = 1;
    px[19] = 1;
    expect([rowWith(px, 8, 4, 0, 1), rowWith(px, 8, 4, 3, -1), rowWith(new Uint8Array(32), 8, 4, 0, 1)]).toEqual([1, 2, -1]);
  });
  test('the pass takes the grass over her feet off her frame', () => {
    expect(GRADE_FS).toContain('body *= 1.0 - texture2D(uGrass, uGrassCut.xy + q * uGrassCut.zw).a;');
  });
});

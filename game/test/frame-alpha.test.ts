import { afterEach, describe, expect, it, vi } from 'vitest';

import type * as Phaser from 'phaser';

import { FrameAlpha } from '../src/normal-maps';

describe('a frame\'s alpha for the covers', () => {
  afterEach(() => vi.unstubAllGlobals());

  // a 6 x 4 sheet whose alpha is its pixel's index, two frames of 3 x 4 side by side
  const W = 6;
  const H = 4;
  const sheet = { alpha: Uint8Array.from({ length: W * H }, (_, i) => i), aw: W, ah: H };
  const image = { width: W, height: H };
  const frameAt = (cutX: number, key = 'kit:chars/a') => {
    const source = { image };
    return { name: String(cutX), cutX, cutY: 0, cutWidth: 3, cutHeight: H, source, texture: { key, source: [source] } } as unknown as Phaser.Textures.Frame;
  };

  it('cuts a frame from the sheet\'s alpha already read, with no canvas', () => {
    const asked: string[] = [];
    const alphas = new FrameAlpha((k) => (asked.push(k), sheet));
    const got = alphas.of(frameAt(3))!;
    expect(asked).toEqual(['kit:chars/a']);
    expect([got.w, got.h]).toEqual([3, H]);
    expect([...got.alpha]).toEqual([3, 4, 5, 9, 10, 11, 15, 16, 17, 21, 22, 23]);
  });

  it('reads the picture as before where the sheet\'s alpha is not read yet or is of another size', () => {
    vi.stubGlobal('HTMLImageElement', class {});
    vi.stubGlobal('HTMLCanvasElement', class {});
    vi.stubGlobal('ImageBitmap', class {});
    // the picture here is no image the page can read, so the old road gives none: what matters is that the sheet's alpha was not cut
    expect(new FrameAlpha(() => undefined).of(frameAt(0))).toBeUndefined();
    expect(new FrameAlpha(() => ({ ...sheet, aw: W * 2 })).of(frameAt(0))).toBeUndefined();
  });
});

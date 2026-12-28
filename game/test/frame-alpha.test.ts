import { afterEach, describe, expect, it, vi } from 'vitest';

import type * as Phaser from 'phaser';

import { FrameAlpha } from '../src/normal-maps';
import { alphaKnown, keepAlpha } from '../src/sheet-alpha';

describe('a frame\'s alpha for the covers', () => {
  afterEach(() => vi.unstubAllGlobals());

  // a 6 x 4 sheet whose alpha is its pixel's index, two frames of 3 x 4 side by side
  const W = 6;
  const H = 4;
  const sheet = { alpha: Uint8Array.from({ length: W * H }, (_, i) => i), aw: W, ah: H };
  const frameAt = (cutX: number, key = 'kit:chars/a', image = { width: W, height: H }) => {
    const source = { image };
    return { name: String(cutX), cutX, cutY: 0, cutWidth: 3, cutHeight: H, source, texture: { key, source: [source] } } as unknown as Phaser.Textures.Frame;
  };

  class Bitmap {
    width = W;
    height = H;
    drawnWidth = W;
  }

  class Canvas extends Bitmap {
    getContext() {}
  }

  /** the stand-ins have only what the reader asks for */
  const asImage = (b: Bitmap) => b as unknown as CanvasImageSource;

  const pixels = (image: Bitmap, cutX: number, cutY: number, w: number, h: number) =>
    Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => {
      if (i % 4 !== 3) return 0;
      const x = cutX + (i >> 2) % w;
      const y = cutY + Math.floor((i >> 2) / w);
      return x < image.drawnWidth && y < image.height ? y * image.width + x : 0;
    });

  function stubRead() {
    let rgba: Uint8ClampedArray;
    const read = vi.fn(() => ({ data: rgba }));
    // a page's image is no ImageBitmap, so its stand-in may not come from Bitmap
    vi.stubGlobal('HTMLImageElement', class { width = W; height = H; drawnWidth = W; });
    vi.stubGlobal('HTMLCanvasElement', Canvas);
    vi.stubGlobal('ImageBitmap', Bitmap);
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({
          drawImage: (image: Bitmap, x: number, y: number, w: number, h: number) => { rgba = pixels(image, x, y, w, h); },
          getImageData: read,
        }),
      }),
    });
    return read;
  }

  function stubWorker() {
    const worker = { onmessage: (_event: { data: typeof whole }) => {}, postMessage: vi.fn(), terminate: vi.fn() };
    const bitmap = { close: vi.fn() };
    const snapshot = vi.fn(async () => bitmap);
    vi.stubGlobal('Worker', vi.fn(function () { return worker; }));
    vi.stubGlobal('OffscreenCanvas', class {});
    vi.stubGlobal('createImageBitmap', snapshot);
    return { worker, snapshot, bitmap };
  }

  const whole = { w: W, h: H, alpha: sheet.alpha };
  const near = (frame: Phaser.Textures.Frame) => ({ o: { frame, visible: true, active: true } });
  const manager = (frame: Phaser.Textures.Frame) => ({
    exists: vi.fn(() => true),
    get: vi.fn(() => frame.texture),
  });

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

  it('cuts the shared alpha at the last row and column with the same bytes as a frame read', () => {
    const read = stubRead();
    const source = new Bitmap();
    const frame = frameAt(3, 'shared', source);
    frame.cutY = 2;
    frame.cutHeight = 2;
    const alone = new FrameAlpha().of(frame);
    keepAlpha(asImage(source), whole);
    const normals = vi.fn(() => ({ ...sheet, alpha: new Uint8Array(W * H) }));
    expect(new FrameAlpha(normals).of(frame)).toEqual(alone);
    expect(alone?.alpha).toEqual(Uint8Array.of(15, 16, 17, 21, 22, 23));
    expect(normals).not.toHaveBeenCalled();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('uses the frame read when the cut extends beyond the shared sheet', () => {
    const read = stubRead();
    const source = new Bitmap();
    keepAlpha(asImage(source), whole);
    const counts = { readNow: 0, plainImages: 0 };
    const alpha = new FrameAlpha(undefined, counts).of(frameAt(4, 'outside', source));
    expect(alpha?.alpha).toEqual(Uint8Array.of(4, 5, 0, 10, 11, 0, 16, 17, 0, 22, 23, 0));
    expect(read).toHaveBeenCalledTimes(1);
    expect(counts.readNow).toBe(1);
  });

  it.each([Bitmap, Canvas])('asks once for two things with a %s sheet and cuts its answer', async (Source) => {
    const read = stubRead();
    const { worker, snapshot, bitmap } = stubWorker();
    const source = new Source();
    const frame = frameAt(3, 'ahead', source);
    const textures = manager(frame);
    const alphas = new FrameAlpha();
    const list = [near(frame), near(frame)];
    alphas.askNear(list, textures);
    alphas.askNear(list, textures);
    await Promise.resolve();
    expect(snapshot).toHaveBeenCalledExactlyOnceWith(source);
    expect(worker.postMessage).toHaveBeenCalledExactlyOnceWith(bitmap, [bitmap]);
    worker.onmessage({ data: whole });
    expect(alphaKnown(asImage(source))).toBe(Source === Bitmap);
    expect(alphas.of(frame)?.alpha).toEqual(Uint8Array.of(3, 4, 5, 9, 10, 11, 15, 16, 17, 21, 22, 23));
    expect(read).not.toHaveBeenCalled();
  });

  it('leaves a CanvasTexture on the frame read for panes drawn later', async () => {
    const read = stubRead();
    const { worker, snapshot } = stubWorker();
    const source = new Canvas();
    source.drawnWidth = 3;
    const first = frameAt(0, 'painted:window:storm', source);
    Object.assign(first.texture, { getContext: () => source.getContext() });
    const textures = manager(first);
    const alphas = new FrameAlpha();
    alphas.askNear([near(first)], textures);
    await Promise.resolve();
    expect(snapshot).not.toHaveBeenCalled();
    expect(worker.postMessage).not.toHaveBeenCalled();

    source.drawnWidth = W;
    const late = Object.assign(frameAt(3, first.texture.key, source), { texture: first.texture, source: first.source });
    alphas.askNear([near(late)], textures);
    await Promise.resolve();
    expect(snapshot).not.toHaveBeenCalled();
    expect(worker.postMessage).not.toHaveBeenCalled();
    expect(alphas.of(late)?.alpha).toEqual(Uint8Array.of(3, 4, 5, 9, 10, 11, 15, 16, 17, 21, 22, 23));
    expect(read).toHaveBeenCalledTimes(1);
  });

  it.each(['removed', 'replaced'])('discards the answer when the texture is %s', async (change) => {
    const read = stubRead();
    const { worker } = stubWorker();
    const source = new Bitmap();
    const frame = frameAt(3, 'removed', source);
    const textures = manager(frame);
    const alphas = new FrameAlpha();
    alphas.askNear([near(frame)], textures);
    await Promise.resolve();
    if (change === 'removed') textures.exists.mockReturnValue(false);
    else textures.get.mockReturnValue(frameAt(3, 'removed').texture);
    worker.onmessage({ data: whole });
    expect(alphaKnown(asImage(source))).toBe(false);
    alphas.of(frame);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('takes the newest waiting sheet first and leaves hidden things alone', async () => {
    stubRead();
    const { worker, snapshot } = stubWorker();
    const older = frameAt(3, 'older', new Bitmap());
    const first = frameAt(3, 'first', new Bitmap());
    const newest = frameAt(3, 'newest', new Bitmap());
    const hidden = frameAt(3, 'hidden', new Bitmap());
    const frames = [older, first, newest, hidden];
    const textures = { exists: () => true, get: (key: string) => frames.find((f) => f.texture.key === key)!.texture };
    const alphas = new FrameAlpha();
    const hiddenThing = near(hidden);
    hiddenThing.o.visible = false;
    alphas.askNear([near(older), near(first)], textures);
    await Promise.resolve();
    alphas.askNear([near(newest), hiddenThing], textures);
    expect(snapshot.mock.calls).toEqual([[first.source.image]]);
    worker.onmessage({ data: whole });
    await Promise.resolve();
    worker.onmessage({ data: whole });
    await Promise.resolve();
    worker.onmessage({ data: whole });
    expect(snapshot.mock.calls).toEqual([[first.source.image], [newest.source.image], [older.source.image]]);
  });

  it('reads immediately while a worker answer is pending', async () => {
    const read = stubRead();
    const { worker } = stubWorker();
    const frame = frameAt(3, 'waiting', new Bitmap());
    const counts = { readNow: 0, plainImages: 0 };
    const alphas = new FrameAlpha(undefined, counts);
    alphas.askNear([near(frame)], manager(frame));
    await Promise.resolve();
    const result = alphas.of(frame);
    expect(result?.alpha).toEqual(Uint8Array.of(3, 4, 5, 9, 10, 11, 15, 16, 17, 21, 22, 23));
    expect(read).toHaveBeenCalledTimes(1);
    expect(counts.readNow).toBe(1);
    worker.onmessage({ data: whole });
    expect(alphas.of(frame)).toBe(result);
  });

  it('reads as before without a worker', () => {
    const read = stubRead();
    vi.stubGlobal('Worker', undefined);
    const frame = frameAt(3, 'no-worker', new Bitmap());
    const counts = { readNow: 0, plainImages: 0 };
    const alphas = new FrameAlpha(undefined, counts);
    alphas.askNear([near(frame)], manager(frame));
    const result = alphas.of(frame);
    expect(result?.alpha).toEqual(Uint8Array.of(3, 4, 5, 9, 10, 11, 15, 16, 17, 21, 22, 23));
    expect(alphas.of(frame)).toBe(result);
    expect(read).toHaveBeenCalledTimes(1);
    expect(counts).toEqual({ readNow: 1, plainImages: 0 });
  });

  it('leaves plain images on the frame read and counts them', () => {
    const read = stubRead();
    const { snapshot } = stubWorker();
    const frame = frameAt(3, 'plain', new HTMLImageElement());
    const counts = { readNow: 0, plainImages: 0 };
    const alphas = new FrameAlpha(undefined, counts);
    alphas.askNear([near(frame)], manager(frame));
    alphas.of(frame);
    expect(snapshot).not.toHaveBeenCalled();
    expect(read).toHaveBeenCalledTimes(1);
    expect(counts).toEqual({ readNow: 1, plainImages: 1 });
  });
});

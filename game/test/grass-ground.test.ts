import { afterEach, expect, test, vi } from 'vitest';
import { discardGrassGround, prepareGrassGround, type GrassGroundInput, type GrassGroundReply, type GrassGroundRequest, type GrassStage } from '../src/grass-ground';

class Picture {
  close = vi.fn();

  constructor(public width: number, public height: number, public pixels: number[]) {}
}

// One number per pixel. Transparent patch pixels are zero.
class Canvas extends Picture {
  getContext() {
    this.pixels = Array.from({ length: this.width * this.height }, () => 0);
    const ctx = {
      canvas: this,
      globalCompositeOperation: 'source-over',
      drawImage: (source: Picture) => {
        this.pixels = this.pixels.map((pixel, i) => {
          const from = source.pixels[i % this.width + Math.floor(i / this.width) * source.width] ?? 0;
          return ctx.globalCompositeOperation === 'destination-over' ? pixel || from : from;
        });
      },
      fillRect: () => {
        this.pixels = this.pixels.map((pixel) => pixel ? 128 : 0);
      },
      getImageData: () => ({ width: this.width, data: Uint8ClampedArray.from(this.pixels.flatMap((p) => [p, p, p, p ? 255 : 0])) }),
    };
    return ctx;
  }
}

function fixture() {
  vi.stubGlobal('OffscreenCanvas', Canvas);
  vi.stubGlobal('document', { createElement: () => new Canvas(0, 0, []) });
  vi.stubGlobal('createImageBitmap', async (source: Picture, _x = 0, _y = 0, w = source.width, h = source.height, o?: ImageBitmapOptions) =>
    new Picture(w, h, Array.from({ length: w * h }, (_, i) => {
      const row = Math.floor(i / w);
      return source.pixels[(o?.imageOrientation === 'flipY' ? h - 1 - row : row) * source.width + i % w]!;
    })));
  return {
    base: new Picture(3, 2, [1, 2, 90, 3, 4, 91]),
    patch: new Picture(3, 2, [0, 8, 0, 7, 0, 0]),
    mask: new Picture(3, 2, [0, 12, 0, 18, 0, 0]),
    w: 2, h: 2, normal: false, readMask: true, bands: false,
  } as unknown as GrassGroundInput;
}

async function workerGround(input: GrassGroundInput) {
  return new Promise<{ reply: GrassGroundReply; transfer: Transferable[] }>((resolve, reject) => {
    const worker = {
      onmessage: (_event: MessageEvent<GrassGroundRequest>) => undefined as void,
      postMessage: (reply: GrassGroundReply, options?: StructuredSerializeOptions) => resolve({ reply, transfer: options?.transfer ?? [] }),
    };
    vi.resetModules();
    vi.stubGlobal('self', worker);
    void import('../src/grass-bake-worker').then(() => {
      worker.onmessage(new MessageEvent('message', { data: { groundPicture: input } }));
    }, reject);
  });
}

afterEach(() => vi.unstubAllGlobals());

test.each([false, true])('worker and main-thread pictures preserve the trimmed bytes (relief: %s)', async (normal) => {
  const input = { ...fixture(), normal };
  const { reply, transfer } = await workerGround(input);
  const worker = reply.picture!;
  expect(transfer).toEqual([...worker, worker.mask!.data.buffer]);
  discardGrassGround(worker);
  for (const bitmap of worker) expect((bitmap as unknown as Picture).close).toHaveBeenCalledOnce();
  const main = await prepareGrassGround(input, false, async (work) => work());
  const expected = normal ? [1, 128, 128, 4] : [1, 8, 7, 4];
  for (const pair of [worker, main]) {
    expect(pair.map((bitmap) => (bitmap as unknown as Picture).pixels)).toEqual([[...expected.slice(2), ...expected.slice(0, 2)], expected]);
    expect(pair.mask?.width).toBe(3);
    expect([...pair.mask!.data]).toEqual([0, 0, 0, 0, 12, 12, 12, 255, 0, 0, 0, 0, 18, 18, 18, 255, 0, 0, 0, 0, 0, 0, 0, 0]);
  }
});

test('a missing worker context can fall back with separate slices for composite, both bitmap starts and mask', async () => {
  const input = fixture();
  vi.stubGlobal('OffscreenCanvas', class { getContext() { return null; } });
  expect(await workerGround(input)).toEqual({ reply: { picture: null }, transfer: [] });
  const steps: (() => void)[] = [];
  const slice: GrassStage = (work) => new Promise((resolve) => steps.push(() => { void Promise.resolve(work()).then(resolve); }));
  const main = prepareGrassGround(input, false, slice);
  for (let frame = 0; frame < 4; frame++) {
    await vi.waitFor(() => expect(steps).toHaveLength(1));
    steps.shift()!();
  }
  expect((await main).mask?.width).toBe(3);
});

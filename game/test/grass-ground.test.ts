import { afterEach, expect, test, vi } from 'vitest';
import { awaitGrassGround, discardGrassGround, prepareGrassGround, type GrassGroundInput, type GrassGroundReply, type GrassGroundRequest, type GrassStage } from '../src/grass-ground';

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
      putImageData: (image: ImageData) => {
        this.pixels = Array.from({ length: this.width * this.height }, (_, i) => image.data[i * 4]!);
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
  return new Promise<{ reply: Extract<GrassGroundReply, { picture: unknown }>; transfer: Transferable[] }>((resolve, reject) => {
    const worker = {
      onmessage: (_event: MessageEvent<GrassGroundRequest>) => undefined as void,
      postMessage: (reply: GrassGroundReply, options?: StructuredSerializeOptions) => {
        if ('picture' in reply) resolve({ reply, transfer: options?.transfer ?? [] });
      },
    };
    vi.resetModules();
    vi.stubGlobal('self', worker);
    void import('../src/grass-bake-worker').then(() => {
      worker.onmessage(new MessageEvent('message', { data: { request: 1, groundPicture: input } }));
    }, reject);
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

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
  expect(await workerGround(input)).toEqual({ reply: { request: 1, picture: null }, transfer: [] });
  const steps: (() => void)[] = [];
  const slice: GrassStage = (work) => new Promise((resolve) => steps.push(() => { void Promise.resolve(work()).then(resolve); }));
  const main = prepareGrassGround(input, false, slice);
  for (let frame = 0; frame < 4; frame++) {
    await vi.waitFor(() => expect(steps).toHaveLength(1));
    steps.shift()!();
  }
  expect((await main).mask?.width).toBe(3);
});

test.each(['failed', 'late'] as const)('a queued ground job starts after a %s picture and the worker retires both units', async (outcome) => {
  const input = fixture();
  const first = { key: 'first', ground: 'first', x: 0, y: 0, w: 2, h: 2 };
  const second = { ...first, key: 'second', ground: 'second', x: 2 };
  let release: (() => void) | undefined;
  const decode = globalThis.createImageBitmap;
  vi.stubGlobal('createImageBitmap', async (...args: Parameters<typeof createImageBitmap>) => {
    if (args[0] === input.base) {
      await new Promise<void>((resolve) => { release = resolve; });
      if (outcome === 'failed') throw new Error('missing ground');
    }
    return Reflect.apply(decode, globalThis, args) as Promise<ImageBitmap>;
  });
  const worker = { onmessage: (_event: MessageEvent) => undefined as void, postMessage: vi.fn() };
  vi.resetModules();
  vi.stubGlobal('self', worker);
  const { SeatBake } = await import('../src/painted-seat-bake');
  const finished = vi.spyOn(SeatBake.prototype, 'finishUnit');
  await import('../src/grass-bake-worker');
  const send = (data: unknown) => worker.onmessage(new MessageEvent('message', { data }));
  send({ seatLand: { units: [first, second], sources: [], heather: [] } });
  send({ request: 1, groundPicture: { ...input, patch: undefined, seatUnit: first.key } });
  send({ request: 2, groundPicture: { ...input, base: input.patch!, patch: undefined, seatUnit: second.key } });
  await vi.waitFor(() => expect(release).toBeDefined());
  const queued = worker.postMessage.mock.calls.map(([reply]) => reply);
  if (outcome === 'late') send({ seatSkip: first.key });
  release!();
  await vi.waitFor(() => {
    expect(worker.postMessage.mock.calls.some(([reply]) => Array.isArray(reply.picture))).toBe(true);
    expect(finished.mock.calls).toEqual(expect.arrayContaining([[first.key], [second.key]]));
  });
  expect(queued).toEqual([{ request: 1, started: expect.any(Number) }]);
  const replies = worker.postMessage.mock.calls.map(([reply]) => reply);
  expect(replies).toEqual(expect.arrayContaining([
    { request: 2, started: expect.any(Number) }, { request: 2, picture: expect.any(Array) },
  ]));
  expect(replies.filter((reply) => reply.request === 1 && 'picture' in reply))
    .toEqual(outcome === 'failed' ? [{ request: 1, picture: null }] : []);
});


test('the ground deadline starts when the worker picks up the request', () => {
  vi.useFakeTimers();
  vi.stubGlobal('performance', { timeOrigin: 1_000_000, now: () => Date.now() });
  const done = vi.fn();
  const reply = awaitGrassGround(1, 20_000, done);
  vi.advanceTimersByTime(60_000);
  expect(done).not.toHaveBeenCalled();
  reply.receive({ request: 1, started: performance.timeOrigin + performance.now() - 1_000 });
  vi.advanceTimersByTime(18_999);
  expect(done).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(done).toHaveBeenCalledExactlyOnceWith(null);
});

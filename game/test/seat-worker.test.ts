/** The worker that lays the land's seats, with its real handler: what a ground waits for, and what a repair that fails does. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { SeatBake, type SeatReply, type SeatSource, type SeatUnit } from '../src/painted-seat-bake';

const unit: SeatUnit = { key: 'ground', ground: 'bare', x: 0, y: 0, w: 80, h: 60 };
const rock: SeatSource = { id: 'rock', kind: 'rock', rest: 'round', art: 'rock', sx: 0, sy: 0, x: 10, y: 20, w: 8, h: 8, movable: true };
const axe: SeatSource = { ...rock, id: 'axe', art: 'axe', x: 50 };

/** A picture in memory that stands for a file, a canvas and a bitmap. */
class Picture {
  close = vi.fn();
  data: Uint8ClampedArray;

  constructor(readonly width: number, readonly height: number, data?: Uint8ClampedArray) {
    this.data = data ?? new Uint8ClampedArray(width * height * 4);
  }

  getContext() {
    return {
      canvas: this,
      drawImage: (from: Picture) => { this.data = new Uint8ClampedArray(from.data); },
      putImageData: (from: ImageData) => { this.data = new Uint8ClampedArray(from.data); },
      getImageData: () => new ImageData(new Uint8ClampedArray(this.data), this.width, this.height),
    };
  }
}
const grey = (w: number, h: number) => new Picture(w, h, new Uint8ClampedArray(w * h * 4).fill(180));

type Reply = SeatReply | { request: number; picture: Picture[] | null };

async function openWorker(fetchBare: () => Promise<Picture>) {
  const replies: Reply[] = [];
  const worker = { onmessage: (_event: MessageEvent) => undefined as void, postMessage: (reply: Reply) => { replies.push(reply); } };
  const fetch = vi.fn(async (_url: string) => {
    const picture = await fetchBare();
    return { ok: true, blob: async () => picture };
  });
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('self', worker);
  vi.resetModules();
  await import('../src/grass-bake-worker');
  const send = (data: unknown) => worker.onmessage(new MessageEvent('message', { data }));
  const box = (await new SeatBake({ units: [unit], sources: [], heather: [] }, { read: async () => grey(8, 8) as unknown as ImageData, plate: async () => grey(80, 60) as unknown as ImageData }).bounds(rock))!;
  send({ seatLand: { units: [unit], sources: [rock], heather: [], built: { rock: box } } });
  for (const art of ['rock', 'axe']) send({ seatArt: { art, bitmap: grey(8, 8) } });
  const ground = () => send({ request: 1, groundPicture: { base: grey(80, 60), w: 80, h: 60, normal: false, readMask: false, bands: false, seatUnit: 'ground', seated: true } });
  const stands = () => replies.some((reply) => 'picture' in reply && !!reply.picture);
  const patches = () => replies.flatMap((reply) => 'seatPatch' in reply ? [reply.seatPatch] : []);
  const failed = () => replies.flatMap((reply) => 'seatFailed' in reply ? [reply.seatFailed] : []);
  return { fetch, send, ground, stands, patches, failed };
}

beforeEach(() => {
  vi.stubGlobal('ImageData', class {
    constructor(readonly data: Uint8ClampedArray | number, readonly width: number, readonly height: number) {
      if (typeof data === 'number') {
        this.height = width;
        this.width = data;
        this.data = new Uint8ClampedArray(data * width * 4);
      }
    }
  });
  vi.stubGlobal('OffscreenCanvas', Picture);
  vi.stubGlobal('createImageBitmap', async (from: Picture) => new Picture(from.width, from.height, new Uint8ClampedArray(from.data)));
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('a thing that came before the first ground is laid after that ground stands', async () => {
  let release: ((picture: Picture) => void) | undefined;
  const { fetch, send, ground, stands, patches } = await openWorker(() => new Promise((resolve) => { release = resolve; }));
  send({ seatChange: { id: 'axe', off: false, source: axe } });
  ground();
  await vi.waitFor(() => expect(release).toBeDefined());
  expect(stands(), 'the ground is up while the plain one is still on its way').toBe(true);
  expect(patches()).toEqual([]);
  release!(grey(80, 60));
  await vi.waitFor(() => expect(patches()).toHaveLength(1));
  expect(patches()[0]).toMatchObject({ unit: 'ground', drop: 0 });
  expect((patches()[0]!.bitmap as unknown as Picture).data.some((v, i) => i % 4 < 3 && v < 180), 'with its shade').toBe(true);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('a patch says how many times its ground was let go', async () => {
  const { send, ground, stands, patches } = await openWorker(async () => grey(80, 60));
  ground();
  await vi.waitFor(() => expect(stands()).toBe(true));
  send({ seatDrop: 'ground' });
  ground();
  send({ seatChange: { id: 'rock', off: true } });
  await vi.waitFor(() => expect(patches()).toHaveLength(1));
  expect(patches()[0]!.drop).toBe(1);
});

test.each([1, Infinity])('a repair whose reading fails %s time(s) is tried once more, and then the ground goes plain', async (times) => {
  let left = times;
  const { fetch, send, ground, stands, patches, failed } = await openWorker(async () => {
    if (left-- > 0) throw new Error('the line dropped');
    return grey(80, 60);
  });
  ground();
  await vi.waitFor(() => expect(stands()).toBe(true));
  send({ seatChange: { id: 'rock', off: true } });
  await vi.waitFor(() => expect(patches().length + failed().length).toBe(1));
  expect(failed()).toEqual(times === 1 ? [] : ['ground']);
  expect(fetch).toHaveBeenCalledTimes(2);
  // a ground that went plain takes no more seats
  send({ seatChange: { id: 'rock', off: false } });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(patches()).toHaveLength(times === 1 ? 2 : 0);
});

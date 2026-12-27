/**
 * The halos' pictures (src/halo-pictures.ts, src/lain.ts): a start's tool's halo is made from its silhouette at the land's load and is byte for byte the one read off its
 * drawn picture; a dropped thing's is asked of a worker when it is listed, near or not, and laid when it is back, one a frame.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('phaser', () => ({ Textures: { FilterMode: { NEAREST: 1 } }, BlendModes: { MULTIPLY: 1 } }));
const { app } = await import('../src/app');
const { HALO_PX, haloKey } = await import('../src/halo-pictures');
const { HALO_ROOM, haloOfRgba, haloOfSolid } = await import('../src/halo-picture');
const { layLain } = await import('../src/lain');

type Pixels = { width: number; height: number; px: Uint8ClampedArray };

/** a canvas that draws a picture's cut to a size by its nearest texel, as the browser does with smoothing off */
function canvas(): Pixels & { getContext(): object } {
  const c = {
    width: 0,
    height: 0,
    px: new Uint8ClampedArray(0),
    getContext: () => {
      c.px = new Uint8ClampedArray(c.width * c.height * 4);
      return {
        drawImage: (img: Pixels, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) => {
          for (let y = 0; y < dh; y++) {
            for (let x = 0; x < dw; x++) {
              const from = ((sy + Math.floor(((y + 0.5) * sh) / dh)) * img.width + sx + Math.floor(((x + 0.5) * sw) / dw)) * 4;
              for (let i = 0; i < 4; i++) c.px[((dy + y) * c.width + dx + x) * 4 + i] = img.px[from + i]!;
            }
          }
        },
        getImageData: () => ({ data: c.px.slice() }),
        putImageData: (d: { data: Uint8ClampedArray }) => c.px.set(d.data),
      };
    },
  };
  return c;
}

/** a scene that keeps its textures and its images */
function stand() {
  const kept = new Map<string, { key: string; image: Pixels }>();
  const frameOf = (key: string) => {
    const { image } = kept.get(key)!;
    return { name: '__BASE', source: { image }, cutX: 0, cutY: 0, cutWidth: image.width, cutHeight: image.height };
  };
  const textures = {
    exists: (key: string) => kept.has(key),
    get: (key: string) => ({ get: () => frameOf(key) }),
    addCanvas: (key: string, image: Pixels) => {
      kept.set(key, { key, image });
      return { setFilter: () => undefined };
    },
    remove: (key: string) => kept.delete(key),
  };
  const image = (x: number, y: number, key: string) => {
    const data = new Map<string, unknown>();
    const gone: (() => void)[] = [];
    const o = {
      x, y, depth: 0, alpha: 1, rotation: 0, scaleX: 1, visible: true, texture: { key }, frame: frameOf(key),
      get displayWidth() { return o.frame.cutWidth * o.scaleX; },
      get displayHeight() { return o.frame.cutHeight * o.scaleX; },
      setDepth: (d: number) => ((o.depth = d), o), setAlpha: (a: number) => ((o.alpha = a), o), setScale: (s: number) => ((o.scaleX = s), o),
      setData: (k: string, v: unknown) => (data.set(k, v), o), getData: (k: string) => data.get(k),
      setBlendMode: () => o, setTint: () => o, setPosition: () => o, setRotation: () => o,
      once: (_: string, f: () => void) => (gone.push(f), o), destroy: () => gone.forEach((f) => f()),
    };
    return o;
  };
  return { kept, scene: { textures, add: { image } } as never };
}

/** an axe-like picture: a haft and a head, on nothing */
const drawing = (w: number, h: number): Pixels => {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.abs(x - w / 2) < 2 || (y < h / 3 && x > w / 4)) px.set([120, 80, 40, y % 7 === 0 ? 127 : 255], (y * w + x) * 4);
  return { width: w, height: h, px };
};
const haloAt = (kept: ReturnType<typeof stand>['kept']): string[] => [...kept.keys()].filter((k) => k.startsWith('halo:'));

beforeEach(() => {
  vi.stubGlobal('document', { createElement: canvas, documentElement: {} });
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '#ffffff' }));
  vi.stubGlobal('ImageData', class { constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {} });
});
afterEach(() => {
  vi.unstubAllGlobals();
  app.painted = undefined as never;
  app.bundle = undefined as never;
});

describe('a start tool', () => {
  test('wears its halo from the load on, the very bytes its drawn picture gives', () => {
    for (const name of ['axe', 'walking-staff', 'trowel']) {
      const ref = `core/base-kit:items/${name}`;
      const { kept, scene } = stand();
      kept.set(ref, { key: ref, image: drawing(33, 58) });
      app.painted = {} as never;
      app.bundle = { sprites: { [ref]: { w: 33, h: 58, density: 4 } } } as never;
      const { find } = layLain(scene, 10, 10, ref, 1)!;
      const { key, w, h } = haloKey(find);
      expect(haloAt(kept)).toEqual([key]);
      const thing = kept.get(`lain:${ref}`)!.image;
      expect([w, h]).toEqual([thing.width, thing.height]);
      const read = haloOfRgba(thing.px, w, h);
      const laid = kept.get(key)!.image;
      expect([laid.width, laid.height]).toEqual([w + 2 * HALO_ROOM, h + 2 * HALO_ROOM]);
      expect(Buffer.compare(Buffer.from(laid.px), Buffer.from(read.px))).toBe(0);
      expect(read.px.some((v, k) => k % 4 === 3 && v === 255)).toBe(true);
    }
  });
});

describe('a dropped thing', () => {
  const her = { x: 5.5, y: 5.5 };
  const sky = { night: 0, mist: false, levelAt: () => 0, now: 0 };

  /** a worker that answers when told to, and the asks it has */
  function hire(): { asks: { key: string; w: number; h: number }[]; answer(): void; fail(): void } {
    const asks: { key: string; w: number; h: number; bitmap: Pixels }[] = [];
    let me: { onmessage?: (e: object) => void; onerror?: () => void } = {};
    vi.stubGlobal('OffscreenCanvas', class {});
    vi.stubGlobal('createImageBitmap', async (img: Pixels) => img);
    vi.stubGlobal('Worker', class {
      constructor() { me = this as never; }
      postMessage(a: (typeof asks)[number]) { asks.push(a); }
      terminate() {}
    });
    return {
      asks,
      answer: () => {
        for (const { key, w, h, bitmap } of asks.splice(0)) {
          const c = canvas();
          [c.width, c.height] = [w, h];
          (c.getContext() as { drawImage(...a: unknown[]): void }).drawImage(bitmap, 0, 0, bitmap.width, bitmap.height, 0, 0, w, h);
          me.onmessage!({ data: { key, picture: haloOfRgba(c.px, w, h) } });
        }
      },
      fail: () => me.onerror!(),
    };
  }
  const turn = () => new Promise((ok) => setTimeout(ok, 0));

  async function fresh() {
    vi.resetModules();
    return import('../src/ground-halo');
  }

  function drops(n: number, tiles: number) {
    const s = stand();
    const add = (s.scene as { add: { image(x: number, y: number, key: string): never } }).add;
    const things = Array.from({ length: n }, (_, k) => {
      s.kept.set(`item${k}`, { key: `item${k}`, image: drawing(16, 16 + k) });
      const image = add.image((her.x + tiles) * 16, her.y * 16, `item${k}`) as { setScale(s: number): void };
      image.setScale(0.35);
      return { image: image as never, passing: true };
    });
    return { ...s, things };
  }

  test('is asked for far from her, one a frame, and laid one a frame when back; the frame she comes near makes nothing', async () => {
    const maker = hire();
    const { GroundHalos: Halos } = await fresh();
    const { kept, scene, things } = drops(3, 9);
    const halos = new Halos(scene);
    const run = (n: number, at = her) => { for (let i = 0; i < n; i++) halos.frame(things, at, sky); };
    run(30);
    await turn();
    expect(maker.asks).toHaveLength(0);
    for (const n of [1, 2, 3, 3]) {
      run(1);
      await turn();
      expect(maker.asks).toHaveLength(n);
    }
    maker.answer();
    for (const n of [1, 2, 3]) {
      run(1);
      expect(haloAt(kept)).toHaveLength(n);
    }
    const [asked, laid] = [vi.fn(), vi.spyOn((scene as { textures: { addCanvas(): void } }).textures, 'addCanvas')];
    vi.stubGlobal('createImageBitmap', asked);
    run(5, { x: her.x + 9, y: her.y });
    expect([asked.mock.calls.length, laid.mock.calls.length]).toEqual([0, 0]);
  });

  test('its picture goes with the last that wears it, also when the worker answers after that', async () => {
    const maker = hire();
    const { GroundHalos: Halos } = await fresh();
    const { kept, scene, things } = drops(2, 1);
    const halos = new Halos(scene);
    for (let i = 0; i < 32; i++) halos.frame(things, her, sky);
    await turn();
    (things[0]!.image as { destroy(): void }).destroy();
    maker.answer();
    for (let i = 0; i < 3; i++) halos.frame(things.slice(1), her, sky);
    expect(haloAt(kept)).toHaveLength(1);
    (things[1]!.image as { destroy(): void }).destroy();
    expect(haloAt(kept)).toHaveLength(0);
  });

  test('a worker that is lost, or none at all, leaves the same picture made here', async () => {
    const maker = hire();
    const { GroundHalos: Halos } = await fresh();
    const a = drops(1, 1);
    const halos = new Halos(a.scene);
    for (let i = 0; i < 31; i++) halos.frame(a.things, her, sky);
    await turn();
    maker.fail();
    halos.frame(a.things, her, sky);
    const [key] = haloAt(a.kept);
    vi.stubGlobal('Worker', undefined);
    const b = drops(1, 1);
    const { GroundHalos: Alone } = await fresh();
    const none = new Alone(b.scene);
    for (let i = 0; i < 32; i++) none.frame(b.things, her, sky);
    expect(haloAt(b.kept)).toEqual([key]);
    expect(Buffer.compare(Buffer.from(a.kept.get(key!)!.image.px), Buffer.from(b.kept.get(key!)!.image.px))).toBe(0);
  });
});

test('the halo is the band of the silhouette, a texel a screen px, with room for it on every side', () => {
  const one = haloOfSolid(Uint8Array.of(1), 1, 1);
  expect([one.w, one.h, HALO_PX]).toEqual([1 + 2 * HALO_ROOM, 1 + 2 * HALO_ROOM, 12]);
  const alpha = (x: number, y: number) => one.px[(y * one.w + x) * 4 + 3];
  expect([alpha(HALO_ROOM, HALO_ROOM), alpha(HALO_ROOM + 1, HALO_ROOM), alpha(0, HALO_ROOM)]).toEqual([0, 255, 0]);
});

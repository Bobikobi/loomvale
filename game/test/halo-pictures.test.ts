/**
 * The halos' pictures (src/halo-pictures.ts, src/halo-away.ts, src/halo-worker.ts): made by a worker, asked for when a thing is listed, near or not, and laid when back; a frame sends one
 * or lays one. They are byte for byte the halos the owner picked on 27.12, which the page's own canvas scaled.
 */
import { readPng } from '../../tools/src/pngcache';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('phaser', () => ({ Textures: { FilterMode: { NEAREST: 1 } }, BlendModes: { MULTIPLY: 1 } }));
// the worker's own file, asked in the page's place
vi.stubGlobal('self', {});
const { makeAway } = await import('../src/halo-worker');
const { HALO_PX } = await import('../src/halo-pictures');
const { HALO_ROOM, haloOfSolid, solidOf } = await import('../src/halo-picture');
type AwayAsk = Parameters<typeof makeAway>[0];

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
        drawImage: (img: Pixels, sx = 0, sy = 0, sw = img.width, sh = img.height, dx = 0, dy = 0, dw = sw, dh = sh) => {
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
});

/** a hash of a picture's alpha bytes */
const fnv = (px: ArrayLike<number>): string => {
  let h = 0x811c9dc5;
  for (let k = 3; k < px.length; k += 4) h = Math.imul(h ^ px[k]!, 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
};

describe('the look', () => {
  test("every item's halo is the one the game's page baked on 27.12 (item, its picture, its halo at 70 x 70 screen px)", () => {
    const baked = 'axe:9aa0572a:efff518f bandage:9fc7a854:5de43dd7 bellberry:da114590:f4b95060 bellberry-broth:6bef159f:bc4086e6 berry:39a12e4f:97729900 berry-mash:45a85f9b:fd257222 branch:c7336d79:345812e1 dyed-cord:69a292da:bd8ce5d2 first-aid-kit:9183294c:70992152 fishing-rod:2614112c:dfe77d89 flint-trowel:4f438a3e:37999db6 frame-pack:0605920d:0a867a63 grilled-fish:b0bd61f8:661600b0 hammerstone:76b53356:6536131f hare-hide:08ed530b:cb16c482 herb:93896207:9f073017 herb-pouch:0964612c:99f32903 herb-stew:56029f34:cae28371 herb-tea:7b903ee3:0f9d66bd knapped-pick:34ccd923:98990050 log:628f2e67:0f1aac99 long-bone:7125fef6:62824a2b lucky-charm:957e5a46:52b5b8a8 maru-key:7d7c37fe:3083c23e moonreed:3bfe135e:93884351 mushroom:446b2260:9503cc71 mushroom-skewer:0ef90f6b:1414de6f old-coin:6d0d22da:21692e2a pottery-shard:cbd5783b:dba0a15a raw-meat:6d989911:c020c9cf reed:50317492:4f2ac3d4 reed-cord:41e9cdc8:521e0bf3 reed-hat:28f0f01c:7526dbea reed-sandals:82be46a8:2240ed71 remnant-amulet:562c7cff:79b17831 river-fish:b68d44d0:96990519 roe-leather-leggings:0c028748:030af1a2 roe-sinew:2081ba0b:1f30f117 rust-pick:11600a05:126ad559 satchel:9af8d3ea:1c45b030 snare:38f4c082:ba1d3e25 stew-scrap:58b62ae0:dcc7935d stone:c603ed4e:de9fc19e stone-blade:022efa91:ac9d9742 stone-flakes:c2340c67:28eee02f stone-idol:9daa2e7f:eaaca45c stone-trowel:bf159aa7:5b926462 sunleaf:c45fdbe6:2ee9f4ba tanned-leather:6e5b7a81:bf03b058 trowel:de02efd9:94f31d36 walking-staff:580c3694:48262f47 whole-bowl:832b480f:8d20986a wolf-fang:9a9135b2:e852895b work-hammer:e1cb7b8a:6c550a95 woven-mat:7178372d:9cccc56e woven-reed-coat:8cbd57d5:ea5df86c'.split(' ').map((s) => s.split(':') as [string, string, string]);
    expect(baked).toHaveLength(56);
    const [off, same]: [string[], string[]] = [[], []];
    for (const [name, picture, halo] of baked) {
      const { data, width, height } = readPng(new URL(`../../content/kit/core/items/${name}.png`, import.meta.url).pathname);
      // drawn anew since: its halo is another
      if (fnv(data) !== picture) continue;
      (fnv(haloOfSolid(solidOf(data, width, height, 70, 70), 70, 70).px) === halo ? same : off).push(name);
    }
    expect(off).toEqual([]);
    expect(same.length).toBeGreaterThan(0);
  });

  test('a texel on the line between two pixels takes the later one', () => {
    // two pixels over three texels: the middle one's middle is the line between them
    expect([...solidOf([0, 0, 0, 0, 0, 0, 0, 255], 2, 1, 3, 1)]).toEqual([0, 1, 1]);
  });
});

describe('a dropped thing', () => {
  const her = { x: 5.5, y: 5.5 };
  const sky = { night: 0, mist: false, levelAt: () => 0, now: 0 };

  /** a worker that answers when told to, by its own code, and the asks it has */
  function hire(): { asks: AwayAsk[]; sent: () => number; answer(): void; fail(): void } {
    const asks: AwayAsk[] = [];
    let sent = 0;
    let me: { onmessage?: (e: object) => void; onerror?: () => void } = {};
    vi.stubGlobal('OffscreenCanvas', class { constructor(width: number, height: number) { return Object.assign(canvas(), { width, height }); } });
    vi.stubGlobal('createImageBitmap', async (img: Pixels, ...cut: number[]) => ({ ...img, cut, close: () => undefined }));
    vi.stubGlobal('Worker', class {
      constructor() { me = this as never; }
      postMessage(a: AwayAsk) { sent++; asks.push(a); }
      terminate() {}
    });
    return { asks, sent: () => sent, answer: () => { for (const a of asks.splice(0)) me.onmessage!({ data: makeAway(a) }); }, fail: () => me.onerror!() };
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

  test('is asked for far from her and laid when back, a frame doing one or the other and resting after a hand-over; the frame she comes near makes nothing', async () => {
    const maker = hire();
    const { GroundHalos: Halos } = await fresh();
    const { kept, scene, things } = drops(3, 9);
    const halos = new Halos(scene);
    const run = async (at = her): Promise<[sent: number, laid: number]> => {
      halos.frame(things, at, sky);
      await turn();
      return [maker.sent(), haloAt(kept).length];
    };
    for (let i = 0; i < 30; i++) expect(await run()).toEqual([0, 0]);
    // the first frame lists them, the next sends one; no second while one is out
    expect([await run(), await run(), await run()]).toEqual([[0, 0], [1, 0], [1, 0]]);
    const course: [number, number][] = [];
    for (let i = 0; i < 8; i++) {
      maker.answer();
      course.push(await run());
    }
    expect(course).toEqual([[1, 1], [2, 1], [2, 1], [2, 2], [3, 2], [3, 2], [3, 3], [3, 3]]);
    const laid = vi.spyOn((scene as { textures: { addCanvas(): void } }).textures, 'addCanvas');
    for (let i = 0; i < 5; i++) await run({ x: her.x + 9, y: her.y });
    expect([maker.sent(), laid.mock.calls.length]).toEqual([3, 0]);
  });

  test('a frame that sends or lays asks nothing about what hides a thing', async () => {
    const maker = hire();
    const { GroundHalos: Halos } = await fresh();
    const { kept, scene, things } = drops(4, 1);
    const halos = new Halos(scene);
    let now = 0;
    for (let i = 0; i < 60; i++) {
      const before = [maker.sent(), haloAt(kept).length];
      let asked = 0;
      halos.frame(things, her, { ...sky, now: (now += 100), cover: () => void asked++ });
      await turn();
      if (maker.sent() !== before[0] || haloAt(kept).length !== before[1]) expect(asked).toBe(0);
      expect(asked).toBeLessThan(2);
      maker.answer();
    }
    expect(haloAt(kept)).toHaveLength(4);
  });

  test('the frame after a picture was handed over between two frames asks, lays and sends nothing', async () => {
    const maker = hire();
    const { GroundHalos: Halos } = await fresh();
    const { kept, scene, things } = drops(4, 1);
    const halos = new Halos(scene);
    let now = 0;
    let after = 0;
    let handed = false;
    for (let i = 0; i < 80; i++) {
      const before = [maker.sent(), haloAt(kept).length];
      let asked = 0;
      halos.frame(things, her, { ...sky, now: (now += 1000), cover: () => void asked++ });
      const did = [maker.sent() - before[0]!, haloAt(kept).length - before[1]!, asked];
      if (handed) expect(did).toEqual([0, 0, 0]);
      after += handed ? 1 : 0;
      await turn();
      handed = maker.sent() > before[0]!;
      // the answer may be back before the next frame
      maker.answer();
    }
    expect([after, haloAt(kept).length]).toEqual([4, 4]);
  });

  test("a start's tool hands its silhouette over and reads no picture", async () => {
    const maker = hire();
    const { GroundHalos: Halos } = await fresh();
    const { keepSilhouette } = await import('../src/halo-pictures');
    const { kept, scene, things } = drops(1, 1);
    const { px } = kept.get('item0')!.image;
    const [w, h] = [67, 67].map((n) => Math.round(((16 * 0.35) * HALO_PX * n) / 67)) as [number, number];
    const solid = solidOf(px, 16, 16, w, h);
    keepSilhouette('item0', solid, w, h);
    const halos = new Halos(scene);
    for (let i = 0; i < 32; i++) halos.frame(things, her, sky);
    expect(maker.asks).toEqual([{ id: 1, job: 'halo', solid, w, h }]);
    maker.answer();
    halos.frame(things, her, sky);
    expect(Buffer.compare(Buffer.from(kept.get(haloAt(kept)[0]!)!.image.px), Buffer.from(haloOfSolid(solid, w, h).px))).toBe(0);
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
    for (let i = 0; i < 6; i++) {
      halos.frame(things.slice(1), her, sky);
      await turn();
      maker.answer();
    }
    expect(haloAt(kept)).toHaveLength(1);
    (things[1]!.image as { destroy(): void }).destroy();
    expect(haloAt(kept)).toHaveLength(0);
  });

  test('a worker that is lost, or none at all, leaves the same picture made here', async () => {
    const maker = hire();
    const { GroundHalos: Halos } = await fresh();
    const a = drops(1, 1);
    const halos = new Halos(a.scene);
    for (let i = 0; i < 32; i++) halos.frame(a.things, her, sky);
    await turn();
    maker.fail();
    // the first rests after the hand-over
    for (let i = 0; i < 2; i++) halos.frame(a.things, her, sky);
    const [key] = haloAt(a.kept);
    vi.stubGlobal('Worker', undefined);
    const b = drops(1, 1);
    const { GroundHalos: Alone } = await fresh();
    const none = new Alone(b.scene);
    for (let i = 0; i < 34; i++) none.frame(b.things, her, sky);
    expect(haloAt(b.kept)).toEqual([key]);
    expect(Buffer.compare(Buffer.from(a.kept.get(key!)!.image.px), Buffer.from(b.kept.get(key!)!.image.px))).toBe(0);
  });
});

describe('the mask of a body nobody has read', () => {
  test('is read by the worker, once, and is the one a read here gives', async () => {
    const image = drawing(12, 9);
    const asks: AwayAsk[] = [];
    let me: { onmessage?: (e: object) => void } = {};
    vi.stubGlobal('OffscreenCanvas', class { constructor(width: number, height: number) { return Object.assign(canvas(), { width, height }); } });
    vi.stubGlobal('createImageBitmap', async (img: Pixels) => ({ ...img, close: () => undefined }));
    vi.stubGlobal('Worker', class { constructor() { me = this as never; } postMessage(a: AwayAsk) { asks.push(a); } });
    vi.resetModules();
    const { FrameMasks } = await import('../src/frame-masks');
    const { sendNext } = await import('../src/halo-away');
    const source = { image };
    const frame = { name: 'f', cutX: 0, cutY: 0, cutWidth: 12, cutHeight: 9, source, texture: { key: 'wolf', source: [source] } } as never;
    const masks = new FrameMasks();
    expect([masks.soon(frame), masks.soon(frame), sendNext(), sendNext()]).toEqual([undefined, undefined, true, false]);
    await new Promise((ok) => setTimeout(ok, 0));
    expect(asks).toHaveLength(1);
    me.onmessage!({ data: makeAway(asks[0]!) });
    expect(masks.soon(frame)).toEqual(new FrameMasks().of(frame));
    expect(masks.soon(frame)!.d).toContain(1);
  });
});

test('the halo is the band of the silhouette, a texel a screen px, with room for it on every side', () => {
  const one = haloOfSolid(Uint8Array.of(1), 1, 1);
  expect([one.w, one.h, HALO_PX]).toEqual([1 + 2 * HALO_ROOM, 1 + 2 * HALO_ROOM, 12]);
  const alpha = (x: number, y: number) => one.px[(y * one.w + x) * 4 + 3];
  expect([alpha(HALO_ROOM, HALO_ROOM), alpha(HALO_ROOM + 1, HALO_ROOM), alpha(0, HALO_ROOM)]).toEqual([0, 255, 0]);
});

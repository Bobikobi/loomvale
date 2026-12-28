/**
 * A lit speck asks the painted page whether something nearer covers it, and that ask walks every standing piece: asked for every speck in every
 * frame it was the night's whole cost of the air (track #1307, 2.7 of 2.9 ms at the camp). The land is asked at the corners of a small lattice and
 * the answers kept, art px by art px only where they disagree; a body over the point is asked about again whenever it moves.
 */
import { describe, expect, test, vi } from 'vitest';

/** the frame's rule as the specks read it: 1 drawing px to a canvas px, or the D frame's more (view.ts) */
const frame = vi.hoisted(() => ({ scale: 1 }));
vi.mock('../src/view', async (real) => ({ ...(await real<typeof import('../src/view')>()), frameNow: () => frame }));

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const { PaintedAir, COVER_LATTICE_ART_PX, COVER_KEPT_FRAMES, BODY_KEPT_MS } = await import('../src/painted-air');
const { GLINT, SPECK_PX } = await import('../src/air-core');
const { BUTTERFLY } = await import('../src/butterflies');
const { PaintedButterflies } = await import('../src/painted-butterflies');
const { PaintedMount } = await import('../src/painted');
const { MARK_DEPTH } = await import('../src/painted-rain');
const { AIR_PREFIX } = await import('../src/idle-air');

function fakeImage(frame = -1) {
  const img = {
    depth: 0,
    visible: true,
    setTint: () => img,
    setFrame: (f: number) => ((img.frame = f), img),
    setFlipX: () => img,
    frame,
    width: 24,
    scaleX: 1,
    x: 0,
    y: 0,
    setPosition: (x: number, y: number) => ((img.x = x), (img.y = y), img),
    setScale: (sx: number, _sy?: number) => ((img.scaleX = sx), img),
    alpha: 1,
    setAlpha: (a: number) => ((img.alpha = a), img),
    setDepth: (d: number) => ((img.depth = d), img),
    setBlendMode: () => img,
    destroy: () => undefined,
    setVisible: (v: boolean) => ((img.visible = v), img),
  };
  return img;
}

/** a body's sprite as the lookup reads it: 16 x 16 world px, its foot's middle at (x, y) */
const body = (x: number, y: number) => ({ x, y, originX: 0.5, originY: 1, displayWidth: 16, displayHeight: 16, depth: 70, alpha: 1, active: true, visible: true, flipX: false, texture: { key: 'body' }, frame: { name: 0, data: {} } });

/** the air over a scene with `list` standing in it; no ambient speck is lit by day, so every ask is the test's source's */
function air(covered: (x: number, y: number) => boolean, list: unknown[] = []) {
  const images: ReturnType<typeof fakeImage>[] = [];
  const scene = {
    time: { now: 0 },
    cameras: { main: { zoom: 12, worldView: { x: 0, y: 0, width: 160, height: 90, right: 160, bottom: 90 } } },
    children: { list },
    textures: { exists: () => true },
    events: { emit: () => true },
    add: {
      image: (_x: number, _y: number, _key: string, frame?: number) => {
        const img = fakeImage(frame);
        images.push(img);
        return img;
      },
    },
  };
  return { air: new PaintedAir(scene as never, covered), images, scene };
}

/** a glint's own look (lit, so it asks), with the flight set by the test */
const speck = (vx: number) => ({ ...GLINT, life: [1_000_000, 1_000_000] as const, vx: [vx, vx] as const, vy: [0, 0] as const, spread: [0, 0] as const, alpha: [1, 1] });

/** `frames` steps of the game at 60 a second (or at `fps`) */
function run({ air: a, scene }: ReturnType<typeof air>, spec: ReturnType<typeof speck>, frames: number, cap = 1, fps = 60): void {
  for (let n = 0; n < frames; n++) {
    scene.time.now += 1000 / fps;
    a.step({
      time: scene.time.now,
      view: scene.cameras.main.worldView,
      night: false,
      darkness: 1,
      // one birth a frame until the cap is full, all at one point
      sources: [{ key: 's', spec, rate: { every: 0, cap }, x: 50.1, y: 50.1, ground: 60, emitting: true }],
    });
  }
}

/** the source's image, taken after the first frame: the day's motes add theirs behind it later */
const speckImage = (a: ReturnType<typeof air>) => a.images.at(-1)!;

describe('what covers a lit speck', () => {
  test('is asked of the four lattice corners around it, once while the land under them is kept', () => {
    const covered = vi.fn(() => false);
    const a = air(covered);
    run(a, speck(0), COVER_KEPT_FRAMES * 3);
    expect(covered.mock.calls.length).toBe(4 * 3);
  });

  test('is the same four asks for all the specks between those corners over one ground row', () => {
    const covered = vi.fn(() => false);
    const a = air(covered);
    run(a, speck(0), 30, 8);
    expect(covered.mock.calls.length).toBe(4);
  });

  test('is asked far less than once an art px of a speck crossing clear land', () => {
    const covered = vi.fn(() => false);
    const a = air(covered);
    // 1 art px a frame, 40 art px in all
    run(a, speck(15), 40);
    expect(covered.mock.calls.length).toBeLessThanOrEqual(2 * (40 / COVER_LATTICE_ART_PX + 2));
  });

  test('is asked art px by art px where the corners disagree, so a speck goes behind a cover at its edge', () => {
    // 1 art px a frame (15 world px a second), and a cover from world x 55 on
    const covered = vi.fn((x: number) => x >= 55);
    const a = air(covered);
    const spec = speck(15);
    run(a, spec, 1);
    const mine = speckImage(a);
    const shown = [mine.visible];
    for (let n = 1; n < 40; n++) {
      run(a, spec, 1);
      shown.push(mine.visible);
    }
    // born at 50.1, a quarter of a world px a frame: it reaches 55 in the 21st frame
    expect(shown.indexOf(false)).toBe(20);
    expect(shown.slice(20).every((v) => !v)).toBe(true);
  });

  test('is asked again when a body steps over a still speck, and again when it has gone', () => {
    const walker = body(200, 55);
    const covered = vi.fn(() => Math.abs(walker.x - 50) < 8);
    const a = air(covered, [walker]);
    const spec = speck(0);
    // long enough for the list to be made with the walker in view
    walker.x = 80;
    run(a, spec, 1);
    const mine = speckImage(a);
    run(a, spec, 4);
    expect([mine.visible, covered.mock.calls.length]).toEqual([true, 4]);
    walker.x = 50;
    run(a, spec, 1);
    expect([mine.visible, covered.mock.calls.length]).toEqual([false, 5]);
    walker.x = 80;
    run(a, spec, 1);
    expect([mine.visible, covered.mock.calls.length]).toEqual([true, 5]);
  });

  test('keeps an answer with a body over the point for half a second of the clock, at 30 frames a second as at 60', () => {
    const asks = (fps: number): number => {
      const covered = vi.fn(() => false);
      const a = air(covered, [body(50, 55)]);
      // 3 s of the game with the body standing over the speck's point
      run(a, speck(0), fps * 3, 1, fps);
      return covered.mock.calls.length;
    };
    const sixty = asks(60);
    // asked afresh about every BODY_KEPT_MS: about 6 times in 3 s, however many frames a second
    expect(sixty).toBeGreaterThanOrEqual(Math.floor(3000 / BODY_KEPT_MS));
    expect(sixty).toBeLessThanOrEqual(Math.ceil(3000 / BODY_KEPT_MS) + 1);
    expect(asks(30)).toBe(sixty);
  });

  test('passes over a sprite whose frame is gone with its texture, which throws when asked its size', () => {
    const gone = {
      ...body(50, 55),
      frame: { name: 0, data: null },
      get displayWidth(): number {
        throw new TypeError("Cannot read properties of null (reading 'sourceSize')");
      },
    };
    const covered = vi.fn(() => false);
    const a = air(covered, [gone]);
    run(a, speck(0), 40);
    expect(covered.mock.calls.length).toBe(4);
  });
});

describe('the bodies: leaves over the grove, butterflies over the meadow by day', () => {
  const zone = (count: number) => ({ count, pick: () => [40.3, 30.7] as const });
  /** `ms` of the game at 60 a second with these zones; returns the images made */
  function fly(zones: { meadow: ReturnType<typeof zone>; grove: ReturnType<typeof zone> }, night: boolean, ms: number, wet = 0) {
    const covered = vi.fn(() => false);
    const a = air(covered);
    for (let t = 0; t < ms; t += 1000 / 60) {
      a.scene.time.now = t;
      a.air.step({ time: t, view: a.scene.cameras.main.worldView, night, darkness: night ? 1 : 0, sources: [], zones, wet });
    }
    return { ...a, covered };
  }
  const shown = (a: ReturnType<typeof fly>) => a.images.filter((i) => i.visible && i.frame >= 0);

  test('are born over their zone by day, drawn on the art grid, and never ask what covers them', () => {
    const a = fly({ meadow: zone(5), grove: zone(5) }, false, 4000);
    expect(shown(a).length).toBeGreaterThan(0);
    expect(a.covered).not.toHaveBeenCalled();
  });

  test('move free of the art grid: a body\'s place is not rounded to a whole art px (the owner, 15.12)', () => {
    const a = fly({ meadow: zone(5), grove: zone(5) }, false, 4000);
    const off = shown(a).filter((i) => Math.abs(i.x * 4 - Math.round(i.x * 4)) > 0.05 || Math.abs(i.y * 4 - Math.round(i.y * 4)) > 0.05);
    expect(off.length).toBeGreaterThan(0);
  });

  const SHADOW = BUTTERFLY.kinds * 4;
  const meadow = { meadow: zone(5), grove: zone(0) };
  const shadows = (a: ReturnType<typeof fly>) => shown(a).filter((i) => i.frame === SHADOW);
  const insects = (a: ReturnType<typeof fly>) => shown(a).filter((i) => i.frame < SHADOW);

  test.each([[0, 1, 2], [3, 4, 5], [6, 7, 8]])('draws the three flight cells %i, %i and %i for one kind', (closed, half, open) => {
    const { scene, images } = air(() => false);
    const flight = new PaintedButterflies(scene as never, { every: 900, cap: 1 }, () => (closed / 3 + 0.5) / BUTTERFLY.kinds);
    const butterfly = images.at(-1)!;
    const cells = new Set<number>();
    for (let time = 0; time < 300; time += 5) {
      flight.step({ time, view: scene.cameras.main.worldView, day: true, spot: () => [40, 30], perches: [], her: undefined, wet: 0, wind: 1 });
      if (butterfly.visible) cells.add(butterfly.frame);
    }
    expect([...cells].sort((a, b) => a - b)).toEqual([closed, half, open]);
  });

  test('a butterfly flies by day only, each over a shadow of its own, and no shadow is left by night; a leaf falls at night too', () => {
    const day = fly(meadow, false, 4000);
    expect(insects(day).length).toBeGreaterThan(0);
    expect(shadows(day).length).toBe(insects(day).length);
    expect(shown(fly(meadow, true, 4000)).length).toBe(0);
    expect(shown(fly({ meadow: zone(0), grove: zone(5) }, true, 4000)).length).toBeGreaterThan(0);
  });

  test('every shadow lies at the one depth of the ground\'s marks, so all share one draw', () => {
    const day = fly(meadow, false, 6000);
    expect(shadows(day).length).toBeGreaterThan(1);
    for (const s of shadows(day)) expect(s.depth).toBe(MARK_DEPTH);
  });

  test('no image is made in flight: a body and a shadow for each butterfly there may be, all at the start', () => {
    // the pollen's images have no cell
    const made = (ms: number) => fly(meadow, false, ms).images.filter((i) => i.frame >= 0).length;
    expect(made(1)).toBeGreaterThan(0);
    expect(made(30000)).toBe(made(1));
  });

  test('the butterfly sheet is baked once during air setup and make is skipped in flight', () => {
    const { scene } = air(() => false);
    const drawImage = vi.fn();
    const refresh = vi.fn();
    const add = vi.fn();
    const createCanvas = vi.fn(() => ({
      getContext: () => ({ drawImage, fillRect: vi.fn() }),
      refresh, add, setFilter: vi.fn(),
    }));
    const textures = {
      exists: (key: string) => key !== `${AIR_PREFIX}butterfly` || createCanvas.mock.calls.length > 0,
      createCanvas,
      get: () => ({ getSourceImage: () => ({}) }),
    };
    const a = new PaintedAir({ ...scene, textures } as never, () => false);
    expect(createCanvas).toHaveBeenCalledExactlyOnceWith(`${AIR_PREFIX}butterfly`, 117, 9);
    expect(drawImage).toHaveBeenCalledTimes(2);
    expect(refresh).toHaveBeenCalledOnce();
    expect(add).toHaveBeenCalledTimes(13);

    const renderer = (a as unknown as { butterflies: { make(): boolean; flight: { step(now: unknown): void } } }).butterflies;
    const make = vi.spyOn(renderer, 'make');
    const step = vi.spyOn(renderer.flight, 'step');
    for (const time of [0, 17]) {
      a.step({ time, view: scene.cameras.main.worldView, night: false, darkness: 0, sources: [], zones: meadow });
    }
    expect(make).not.toHaveBeenCalled();
    expect(createCanvas).toHaveBeenCalledOnce();
    expect(step).toHaveBeenCalledTimes(2);
    expect(step.mock.calls[1]![0]).toBe(step.mock.calls[0]![0]);
  });

  test('none is born in the rain, a leaf falls on, and what flies fades with it and loses its shadow', () => {
    expect(shown(fly(meadow, false, 4000, 0.6)).length).toBe(0);
    expect(shown(fly({ meadow: zone(0), grove: zone(5) }, false, 4000, 0.6)).length).toBeGreaterThan(0);
    const a = fly(meadow, false, 4000);
    a.air.step({ time: 4000, view: a.scene.cameras.main.worldView, night: false, darkness: 0, sources: [], zones: meadow, wet: 0.4 });
    const top = Math.max(0, ...insects(a).map((i) => i.alpha));
    expect(top).toBeGreaterThan(0);
    expect(top).toBeLessThanOrEqual(0.6 + 1e-9);
    expect(shadows(a).length).toBe(0);
  });

  test('with no zones (motion off) what still flies is hidden at once', () => {
    const a = fly({ meadow: zone(5), grove: zone(5) }, false, 3000);
    expect(shown(a).length).toBeGreaterThan(0);
    a.air.step({ time: 3100, view: a.scene.cameras.main.worldView, night: false, darkness: 0, sources: [] });
    expect(shown(a).length).toBe(0);
  });

  test('nothing is born where the land has no tiles of the kind, or no zones at all', () => {
    expect(shown(fly({ meadow: zone(0), grove: zone(0) }, false, 4000)).length).toBe(0);
    const a = air(vi.fn(() => false));
    for (let t = 0; t < 3000; t += 100) a.air.step({ time: t, view: a.scene.cameras.main.worldView, night: false, darkness: 0, sources: [] });
    expect(shown(a as never).length).toBe(0);
  });
});

test('the shoulder uses cached foot rows and reuses its record, including after a cold sheet', () => {
  const p = {
    ...body(40, 30),
    scaleX: 1,
    frame: { name: '0', cutHeight: 64 },
    texture: { key: 'body', getFrameNames: () => ['0'], getSourceImage: () => ({ width: 64, height: 64 }) },
  };
  const her = { x: 0, y: 0, ground: 0, facing: '', stillSince: 0 };
  const feetOff = new Map<string, { x: number; sole: Map<string, number> }>();
  const mount = Object.assign(Object.create(PaintedMount.prototype), {
    world: { player: p, stillSince: 100 },
    session: { facing: 'down' },
    feetOff,
    her,
  }) as { herPerch(): typeof her | undefined };
  const getImageData = vi.fn(() => { throw new Error('read pixels in play'); });
  const createElement = vi.fn(() => ({ getContext: () => ({ drawImage: vi.fn(), getImageData }) }));
  vi.stubGlobal('document', { createElement });
  try {
    expect(mount.herPerch()).toBeUndefined();
    feetOff.set('body', { x: 2, sole: new Map([['0', 56]]) });
    expect(mount.herPerch()).toBe(her);
    expect(her).toEqual({ x: 44.25, y: 19.5, ground: 70, facing: 'down', stillSince: 100 });
    p.x += 1;
    expect(mount.herPerch()).toBe(her);
    expect(her.x).toBe(45.25);
    p.frame.name = '1';
    expect(mount.herPerch()).toBeUndefined();
    expect(createElement).not.toHaveBeenCalled();
    expect(getImageData).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

describe('pollen and fireflies in the rain', () => {
  function drift(night: boolean, wet: number, ms: number) {
    const a = air(() => false);
    for (let t = 0; t < ms; t += 100) a.air.step({ time: t, view: a.scene.cameras.main.worldView, night, darkness: night ? 1 : 0, sources: [], wet });
    // the butterflies' own images, made at the start and hidden, are left out
    return a.images.filter((i) => i.frame < 0);
  }

  test('they are born by day (motes) and at night (fireflies) on a dry day, and none is born once it rains past half', () => {
    for (const night of [false, true]) {
      expect(drift(night, 0, 20_000).length).toBeGreaterThan(0);
      expect(drift(night, 0.6, 20_000).length).toBe(0);
    }
  });

  test('what is in the air fades with the rain: a speck is as faint as the air is dry', () => {
    const dry = drift(false, 0, 20_000).filter((i) => i.visible);
    expect(dry.length).toBeGreaterThan(0);
    const top = (xs: ReturnType<typeof fakeImage>[]) => Math.max(0, ...xs.map((i) => i.alpha));
    const a = air(() => false);
    for (let t = 0; t < 20_000; t += 100) a.air.step({ time: t, view: a.scene.cameras.main.worldView, night: false, darkness: 0, sources: [], wet: 0 });
    for (let t = 20_000; t < 20_200; t += 100) a.air.step({ time: t, view: a.scene.cameras.main.worldView, night: false, darkness: 0, sources: [], wet: 0.5 });
    const half = top(a.images.filter((i) => i.visible));
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(top(dry) * 0.6);
  });
});

describe("a speck of the day's air", () => {
  // the drawing's scale over the canvas, and the whole drawing pixels a speck of one canvas pixel then takes: straight, D at p 3 and D at p 2
  test.each([[1, SPECK_PX], [4 / 3, SPECK_PX], [2, 2 * SPECK_PX]])('keeps its size at every zoom (frame scale %f): pollen, the morning haze and the sun dust', (scale, pixels) => {
    frame.scale = scale;
    for (const zoom of [12, 16, 24]) {
      const wide = new Map<string, number>();
      const drawn = new Map<string, number[]>();
      const g = { fillRect: () => undefined, createRadialGradient: () => ({ addColorStop: () => undefined }) };
      const scene = {
        time: { now: 0 },
        cameras: { main: { zoom, worldView: { x: 0, y: 0, width: 160, height: 90, right: 160, bottom: 90 } } },
        children: { list: [] },
        textures: {
          exists: (key: string) => wide.has(key),
          createCanvas: (key: string, w: number) => (wide.set(key, w), { getContext: () => g, refresh: () => undefined, setFilter: () => undefined }),
        },
        add: {
          image: (_x: number, _y: number, key: string) => {
            const img = fakeImage();
            const set = img.setScale;
            img.setScale = (sx: number, sy = sx) => {
              (drawn.get(key) ?? drawn.set(key, []).get(key)!).push(wide.get(key)! * sx * zoom, wide.get(key)! * sy * zoom);
              return set(sx);
            };
            return img;
          },
        },
      };
      const a = new PaintedAir(scene as never, () => false);
      // the pollen first, then the haze's own specks and the sun dust: the pollen and the haze wear one texture, so the haze is seen in the count
      const run = (from: number, haze: number) => {
        for (let t = from; t < from + 3000; t += 100) a.step({ time: t, view: scene.cameras.main.worldView, night: false, darkness: 0, sources: [], haze, shaft: { x1: 0, y1: 0, x2: 160, y2: 90 } as never });
      };
      run(0, 0);
      const pollen = drawn.get('fx-air-mote')!.length / 30;
      drawn.get('fx-air-mote')!.length = 0;
      run(3000, 1);
      expect(drawn.get('fx-air-mote')!.length / 30).toBeGreaterThan(pollen * 2);
      expect([...drawn.keys()].sort()).toEqual(['fx-air-dust', 'fx-air-mote']);
      for (const sides of drawn.values()) for (const side of sides) expect(side).toBeCloseTo(pixels, 6);
    }
    frame.scale = 1;
  });
});

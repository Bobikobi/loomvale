/**
 * The painted page's rain on a scene (track #1307): a dry day makes nothing and costs nothing, a rain day draws its streaks from one texture and its marks from one, in the depth the
 * look asks, and the pool is reused.
 */
import { describe, expect, test, vi } from 'vitest';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const { PaintedRain, STREAK_KEY, MARKS_KEY, STREAK_DEPTH, MARK_DEPTH } = await import('../src/painted-rain');
const { NIGHT_LAYERS } = await import('../src/light');
const { DROPS_MAX, BANDS } = await import('../src/rain-core');
const { tintOf, FIRST_FRAME } = await import('../src/painted-rain');
const { FIRST_RING, FIRST_SHARE, WET_MARKS } = await import('../src/rain');
type RainLight = import('../src/painted-rain').RainLight;

interface Fake {
  key: string;
  visible: boolean;
  depth: number;
  alpha: number;
  frame: number;
  x: number;
  y: number;
  rotation: number;
  sy: number;
  tintTopLeft: number;
  vertexRoundMode?: string;
}

function image(key: string, frame = 0): Fake & Record<string, unknown> {
  const img: Fake & Record<string, unknown> = {
    key,
    visible: true,
    depth: 0,
    alpha: 1,
    frame,
    x: 0,
    y: 0,
    rotation: 0,
    sy: 0,
    tintTopLeft: 0xffffff,
    setTint: (t: number) => ((img.tintTopLeft = t), img),
    setOrigin: () => img,
    setDepth: (d: number) => ((img.depth = d), img),
    setScale: (_x: number, y?: number) => ((img.sy = y ?? 0), img),
    setPosition: (x: number, y: number) => ((img.x = x), (img.y = y), img),
    setRotation: (r: number) => ((img.rotation = r), img),
    setAlpha: (a: number) => ((img.alpha = a), img),
    setVisible: (v: boolean) => ((img.visible = v), img),
    setFrame: (f: number) => ((img.frame = f), img),
  };
  return img;
}

function scene() {
  const made: string[] = [];
  const images: ReturnType<typeof image>[] = [];
  const baked = new Set<string>();
  const canvas = { getContext: () => ({ set fillStyle(_: string) {}, fillRect: () => undefined }), refresh: () => undefined, setFilter: () => undefined, add: () => undefined };
  const s = {
    cameras: { main: { zoom: 12 } },
    textures: {
      exists: (k: string) => baked.has(k),
      createCanvas: (k: string) => {
        made.push(k);
        baked.add(k);
        return canvas;
      },
    },
    add: {
      image: (_x: number, _y: number, key: string, frame?: number) => {
        const img = image(key, frame);
        images.push(img);
        return img;
      },
    },
  };
  return { s, made, images };
}

const VIEW = { x: 0, y: 0, width: 160, height: 90 };
const kindAt = (x: number) => (x < 80 ? ('ring' as const) : ('drop' as const));

function play(rain: InstanceType<typeof PaintedRain>, from: number, ms: number, level: number, darkness = 0, lights: readonly RainLight[] = []) {
  let t = from;
  for (; t < from + ms; t += 16) rain.step({ time: t, view: VIEW, rain: level, windX: 0.97, darkness, lights });
  return t;
}

describe('a dry day', () => {
  test('bakes nothing, makes no image and is not busy', () => {
    const { s, made, images } = scene();
    const rain = new PaintedRain(s as never, kindAt, () => false);
    play(rain, 0, 3000, 0);
    expect(made).toEqual([]);
    expect(images).toHaveLength(0);
    expect(rain.busy).toBe(false);
  });
});

describe('a rain day', () => {
  test('draws from two textures only, so a rain frame is two draws: the streaks over the night, the marks under what stands', () => {
    const { s, made, images } = scene();
    const rain = new PaintedRain(s as never, kindAt, () => false);
    play(rain, 0, 6000, 1);
    expect(new Set(made)).toEqual(new Set([STREAK_KEY, MARKS_KEY]));
    expect(made).toHaveLength(2);
    const keys = new Set(images.map((i) => i.key));
    expect(keys).toEqual(new Set([STREAK_KEY, MARKS_KEY]));
    for (const i of images) expect(i.depth).toBe(i.key === STREAK_KEY ? STREAK_DEPTH : MARK_DEPTH);
    // over the night's own layers, under the first thing that stands on the ground
    expect(STREAK_DEPTH).toBeGreaterThan(NIGHT_LAYERS.fog);
    expect(MARK_DEPTH).toBeGreaterThan(2.6);
    expect(MARK_DEPTH).toBeLessThan(3.6);
    // the streaks are drawn on a bare fraction of the pool, not a fixed crowd
    expect(images.filter((i) => i.key === STREAK_KEY && i.visible).length).toBeGreaterThan(50);
  });

  test('the pool is reused: a minute on, it has made no more images than the most the rain holds', () => {
    const { s, images } = scene();
    const rain = new PaintedRain(s as never, kindAt, () => false);
    const t = play(rain, 0, 6000, 1);
    const made = images.length;
    play(rain, t, 54000, 1);
    expect(images.length).toBeLessThanOrEqual(made + 60);
    // a screen holds about 480 drops, landings spread past its sides: the pool is that many and never the whole of DROPS_MAX
    expect(images.filter((i) => i.key === STREAK_KEY).length).toBeLessThan(DROPS_MAX * 0.75);
    expect(images.filter((i) => i.key === MARKS_KEY).length).toBeLessThan(200);
  });

  test('the drops are fainter at night and none of them hides at an hour the day does not', () => {
    const day = scene();
    const night = scene();
    const a = new PaintedRain(day.s as never, kindAt, () => false);
    const b = new PaintedRain(night.s as never, kindAt, () => false);
    play(a, 0, 4000, 1, 0);
    play(b, 0, 4000, 1, 1);
    const top = (imgs: Fake[]) => Math.max(...imgs.filter((i) => i.key === STREAK_KEY && i.visible).map((i) => i.alpha));
    expect(top(night.images)).toBeLessThan(top(day.images));
    expect(top(night.images)).toBeGreaterThan(0.5);
    // about a third down away from a light (the manager, 19.12)
    expect(top(night.images) / top(day.images)).toBeGreaterThan(0.62);
    expect(top(night.images) / top(day.images)).toBeLessThan(0.72);
  });

  test('a streak that falls near a light is lit by it: back to the day\'s strength at its core, the night\'s a long way off', () => {
    const { s, images } = scene();
    const rain = new PaintedRain(s as never, kindAt, () => false);
    const lamp: RainLight = { x: 80, y: 45, radius: 125, strength: 1 };
    play(rain, 0, 4000, 1, 1, [lamp]);
    const live = images.filter((i) => i.key === STREAK_KEY && i.visible);
    const near = live.filter((i) => Math.hypot(i.x - lamp.x, i.y - lamp.y) < 3);
    const far = live.filter((i) => Math.hypot(i.x - lamp.x, i.y - lamp.y) > 40);
    expect(near.length).toBeGreaterThan(0);
    expect(far.length).toBeGreaterThan(0);
    // the same band (its length is its scale) lit and dark: the lit one is the band's own alpha, the dark one a third under
    const band = (i: Fake) => BANDS.findIndex((b) => Math.abs(b.length / 12 - i.sy) < 1e-6);
    const alphaOf = (xs: Fake[], b: number) => Math.max(0, ...xs.filter((i) => band(i) === b).map((i) => i.alpha));
    let compared = 0;
    for (let b = 0; b < BANDS.length; b++) {
      const lit = alphaOf(near, b);
      const dark = alphaOf(far, b);
      if (lit === 0 || dark === 0) continue;
      compared++;
      expect(lit).toBeGreaterThan(dark * 1.2);
    }
    expect(compared).toBeGreaterThan(0);
  });

  test('the wet share follows the rain and is 0 on a dry day', () => {
    const { s } = scene();
    const rain = new PaintedRain(s as never, kindAt, () => false);
    expect(rain.wet).toBe(0);
    let t = play(rain, 0, 8000, 1);
    expect(rain.wet).toBeGreaterThan(0.99);
    t = play(rain, t, 1500, 0);
    expect(rain.wet).toBeLessThan(0.95);
    expect(rain.wet).toBeGreaterThan(0);
    play(rain, t, 8000, 0);
    expect(rain.wet).toBe(0);
  });

  test('the strokes lean with the wind and its turn is seen as a turn of the angle', () => {
    const { s, images } = scene();
    const rain = new PaintedRain(s as never, kindAt, () => false);
    let t = play(rain, 0, 2000, 1);
    const right = images.find((i) => i.key === STREAK_KEY && i.visible)!.rotation;
    expect(right).toBeLessThan(0);
    for (; t < 8000; t += 16) rain.step({ time: t, view: VIEW, rain: 1, windX: -0.97, darkness: 0, lights: [] });
    expect(images.find((i) => i.key === STREAK_KEY && i.visible)!.rotation).toBeGreaterThan(0);
  });

  test('hide() takes every image off at once, and the rain stops when asked', () => {
    const { s, images } = scene();
    const rain = new PaintedRain(s as never, kindAt, () => false);
    const t = play(rain, 0, 4000, 1);
    expect(images.some((i) => i.visible)).toBe(true);
    rain.hide();
    expect(images.some((i) => i.visible)).toBe(false);
    play(rain, t, 8000, 0);
    expect(rain.busy).toBe(false);
    expect(images.some((i) => i.visible)).toBe(false);
  });
});

describe('the mends of the 1:1 read (19.12)', () => {
  test('a splash is dimmed at night as the streaks are, and lit by the pool near a light', () => {
    const marksTop = (images: Fake[], near?: RainLight) =>
      Math.max(0, ...images.filter((i) => i.key === MARKS_KEY && i.visible && (!near || Math.hypot(i.x - near.x, i.y - near.y) < 6)).map((i) => i.alpha));
    const day = scene();
    const night = scene();
    play(new PaintedRain(day.s as never, kindAt, () => false), 0, 6000, 1, 0);
    play(new PaintedRain(night.s as never, kindAt, () => false), 0, 6000, 1, 1);
    expect(marksTop(night.images)).toBeLessThan(marksTop(day.images) * 0.75);
    expect(marksTop(night.images)).toBeGreaterThan(0);
    // under a lamp's core the splash is back at its day's strength
    const lamp: RainLight = { x: 40, y: 45, radius: 125, strength: 1 };
    const lit = scene();
    play(new PaintedRain(lit.s as never, kindAt, () => false), 0, 12_000, 1, 1, [lamp, { ...lamp, x: 120 }]);
    expect(marksTop(lit.images)).toBeGreaterThan(marksTop(night.images));
  });

  test('a stone ring is a flat ring that opens: one pale pixel in its first frame, none after', () => {
    const pale = (rows: readonly string[]) => rows.join('').split('').filter((c) => c === 'p').length;
    expect(pale(FIRST_RING)).toBeLessThanOrEqual(2);
    expect(pale(WET_MARKS.ring!)).toBe(0);
    expect(FIRST_SHARE).toBeLessThan(0.5);
    const { s, images } = scene();
    const rain = new PaintedRain(s as never, kindAt, () => false);
    play(rain, 0, 8000, 1);
    const stone = images.filter((i) => i.key === MARKS_KEY && i.visible && i.x < 80);
    expect(stone.length).toBeGreaterThan(0);
    expect(stone.every((i) => i.frame === FIRST_FRAME || i.frame === 0)).toBe(true);
    expect(stone.some((i) => i.frame === FIRST_FRAME)).toBe(true);
    expect(stone.some((i) => i.frame === 0)).toBe(true);
  });

  test('a damp spot on sand has no outline: every pixel is soft', () => {
    const rows = WET_MARKS.dimple!;
    expect(rows.join('')).toMatch(/^[.sm]+$/);
  });

  test('the day\'s streak keeps the night\'s pale tone with a slight cool lean, and the tint is gone at night', () => {
    expect(tintOf(0)).not.toBe(0xffffff);
    expect(tintOf(1)).toBe(0xffffff);
    const lum = (c: number) => 0.299 * (c >> 16) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255);
    expect(lum(tintOf(0))).toBeLessThan(lum(tintOf(0.5)));
    // pale, not a saturated blue: every channel of the day's tint is high, the blue the highest
    const t = tintOf(0);
    expect(Math.min(t >> 16, (t >> 8) & 255)).toBeGreaterThan(0xd0);
    expect(t & 255).toBeGreaterThanOrEqual(t >> 16);
    const day = scene();
    play(new PaintedRain(day.s as never, kindAt, () => false), 0, 4000, 1, 0);
    expect(day.images.filter((i) => i.key === STREAK_KEY && i.visible).every((i) => i.tintTopLeft === tintOf(0))).toBe(true);
  });

  test('the mid and near bands are lifted on bright ground: the near one is at full strength', () => {
    expect(BANDS[2].alpha).toBe(1);
    expect(BANDS[1].alpha).toBeGreaterThan(0.75);
    expect(BANDS[0].alpha).toBeLessThan(0.4);
  });
});


import type { WindAt } from '../src/wind-field';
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
const { DROPS_MAX, MARKS_MAX, RAIN_LOOK } = await import('../src/rain-core');
const { TINT_FINE, liftDark, liftOf, litAt, litBy, litTints, rainDark, streakAlpha } = await import('../src/painted-rain');
const { FULL, LIGHT, RAIN_SCALE, scaleAt } = await import('../src/rain-scale');
const { MARK_FRAMES } = await import('../src/painted-rain-marks');
const { RAIN_FEED_GLIDE } = await import('../src/audio/rain');
type RainLight = import('../src/painted-rain').RainLight;

interface Fake {
  key: string;
  visible: boolean;
  depth: number;
  alpha: number;
  sx: number;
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
    sx: 0,
    sy: 0,
    tintTopLeft: 0xffffff,
    setTint: (t: number) => ((img.tintTopLeft = t), img),
    tintMode: undefined as unknown,
    setTintMode: (m: unknown) => ((img.tintMode = m), img),
    setOrigin: () => img,
    setDepth: (d: number) => ((img.depth = d), img),
    setScale: (x: number, y?: number) => ((img.sx = x), (img.sy = y ?? 0), img),
    setPosition: (x: number, y: number) => ((img.x = x), (img.y = y), img),
    setRotation: (r: number) => ((img.rotation = r), img),
    setAlpha: (a: number) => ((img.alpha = a), img),
    setVisible: (v: boolean) => ((img.visible = v), img),
    setFrame: (f: number) => ((img.frame = f), img),
    setFlipX: () => img,
  };
  return img;
}

function scene() {
  const made: string[] = [];
  const images: ReturnType<typeof image>[] = [];
  const baked = new Set<string>();
  // a drawing context that takes every call and answers a gradient with its stop call
  const ctx: Record<string, unknown> = new Proxy({}, { get: (_t, k) => (k === 'createRadialGradient' ? () => ({ addColorStop: () => undefined }) : () => undefined), set: () => true });
  const canvas = { getContext: () => ctx, refresh: () => undefined, setFilter: () => undefined, add: () => undefined };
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

const side = (x: number): WindAt => (_x, _y, out) => Object.assign(out, { x, y: 0, strength: Math.abs(x) });
const VIEW = { x: 0, y: 0, width: 160, height: 90 };
const kindAt = (x: number) => (x < 80 ? ('ring' as const) : ('drop' as const));

function play(rain: InstanceType<typeof PaintedRain>, from: number, ms: number, level: number, darkness = 0, lights: readonly RainLight[] = []) {
  let t = from;
  for (; t < from + ms; t += 16) rain.step({ time: t, view: VIEW, rain: level, wind: side(.61), windMean: 0, windSpan: 0, darkness, lights });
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

describe('the rain takes the dark of a storm by day, and a little of a fire\'s light (the owner, 29.12)', () => {
  const rgb = (c: number): number[] => [16, 8, 0].map((k) => (c >> k) & 255);
  const strongest = (storm: number, lights: readonly RainLight[] = []): { alpha: number; tint: number; mode: unknown } => {
    const { s, images } = scene();
    const rain = new PaintedRain(s as never, kindAt, () => false);
    for (let t = 0; t < 6000; t += 16) rain.step({ time: t, view: VIEW, rain: 1, wind: side(0.6), windMean: 0, windSpan: 0, darkness: 0, storm, lights });
    const top = images.filter((i) => i.key === STREAK_KEY && i.visible).sort((a, b) => b.alpha - a.alpha)[0]!;
    return { alpha: top.alpha, tint: top.tintTopLeft, mode: (top as Record<string, unknown>).tintMode };
  };

  test('at noon under a full storm a streak is not lifted to white, is fainter than a clear day\'s and darker than its own texture', () => {
    const clear = strongest(0);
    const storm = strongest(1);
    expect(clear.tint).toBe(liftOf(0));
    expect(storm.alpha).toBeLessThan(clear.alpha * 0.95);
    expect(storm.tint).toBe(litTints(0, 1)[0]);
    for (const c of rgb(storm.tint)) expect(c).toBeLessThan(200);
    // the same rain by the storm's share: between the two, never past them
    expect(rainDark(0, 0)).toBe(0);
    expect(rainDark(0, 0.5)).toBeGreaterThan(rainDark(0, 0.25));
    expect(rainDark(1, 0.5)).toBe(1);
  });

  test('a drop in a fire\'s light is brighter than one away from it, and warm; the night away from a light is as baked', () => {
    for (const storm of [0, 1]) {
      const tints = litTints(1 - storm, storm).map(rgb);
      const [away, core] = [tints[0]!, tints.at(-1)!];
      expect(core[0]!).toBeGreaterThanOrEqual(away[0]!);
      expect(core[0]!).toBeGreaterThan(core[1]! + 25);
      expect(core[1]!).toBeGreaterThan(core[2]! + 50);
      expect(new Set(away).size).toBe(1);
    }
    expect(litTints(1, 0)[0]).toBe(0xffffff);
    // a storm in the night takes nothing more from it
    expect(litTints(1, 1)[0]).toBe(0xffffff);
    const fire: RainLight = { x: 80, y: 45, radius: 4000, strength: 1 };
    const lit = strongest(1, [fire]);
    expect(lit.alpha).toBeGreaterThan(strongest(1).alpha);
    expect(rgb(lit.tint)[0]!).toBeGreaterThan(rgb(lit.tint)[2]! + 60);
  });
});

describe('a storm that gathers or a dusk that falls never jumps in the rain\'s colour', () => {
  /** what the streak's own mid blue shows as, away from a light and at a light's core */
  const snapped = (v: number): number => Math.round(v * TINT_FINE) / TINT_FINE;
  const shown = (night: number, storm: number, i: number): number[] => {
    const lift = liftOf(liftDark(night, storm));
    const tint = lift > 0 ? lift : litTints(snapped(night), snapped(storm)).at(i)!; // as `step` asks for them
    return [16, 8, 0].map((k, c) => {
      const [own, t] = [[120, 160, 210][c]!, (tint >> k) & 255];
      return lift > 0 ? 255 - ((255 - own) * (255 - t)) / 255 : (own * t) / 255;
    });
  };
  test.each([['a storm by day', (k: number) => [0, k]], ['a dusk', (k: number) => [k, 0]], ['a storm at dusk', (k: number) => [k, k]]] as const)('%s', (_, at) => {
    for (const i of [0, -1]) {
      let was = shown(0, 0, i);
      for (let n = 1; n <= 256; n++) {
        const [night, storm] = at(n / 256) as [number, number];
        const now = shown(night, storm, i);
        // the day's lift goes in eight steps of up to 14 of 255 on the red
        for (let c = 0; c < 3; c++) expect(Math.abs(now[c]! - was[c]!)).toBeLessThan(15);
        was = now;
      }
    }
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
    // a Poisson stream peaks now and then, so the pool grows a little in the first minutes and then holds: the most streaks seen at once, not the drops alive
    expect(images.length).toBeLessThanOrEqual(made * 1.25);
    // a screen holds about 600 drops, landings spread past its sides: an image is made only for a streak that shows, so the pool is under the drops alive and never the whole of DROPS_MAX
    expect(images.filter((i) => i.key === STREAK_KEY).length).toBeLessThan(DROPS_MAX * 0.75);
    expect(images.filter((i) => i.key === MARKS_KEY).length).toBeLessThan(MARKS_MAX);
  });

  test('the drops are fainter at night and none of them hides at an hour the day does not', () => {
    const day = scene();
    const night = scene();
    const a = new PaintedRain(day.s as never, kindAt, () => false);
    const b = new PaintedRain(night.s as never, kindAt, () => false);
    play(a, 0, 4000, FULL, 0);
    play(b, 0, 4000, FULL, 1);
    const top = (imgs: Fake[]) => Math.max(...imgs.filter((i) => i.key === STREAK_KEY && i.visible).map((i) => i.alpha));
    expect(top(night.images)).toBeLessThan(top(day.images));
    expect(top(night.images)).toBeGreaterThan(0.3);
    // away from a light the night keeps the band's own strength (24.12); the day's is the band's times the scale's 2.6, held at the texture's own (the owner, 22.12)
    expect(top(night.images)).toBeLessThanOrEqual(RAIN_LOOK.alphaMax + 1e-9);
    expect(top(night.images)).toBeGreaterThan(RAIN_LOOK.alphaMax * 0.9);
    expect(top(day.images)).toBeCloseTo(Math.min(1, RAIN_LOOK.alphaMax * RAIN_SCALE.streak.day[2]), 1);
  });

  test('a streak keeps its own opacity in the dark and has the noon streak\'s in a light, at every hour between', () => {
    const own = RAIN_LOOK.alphaMin;
    const [dark, day] = [scaleAt('streak', FULL, 1), scaleAt('streak', FULL, 0)];
    const noon = Math.min(1, own * day);
    const streak = (o: number, night: number, lit: number) => streakAlpha(o, night, lit, dark, day);
    expect(streak(own, 0, 0)).toBeCloseTo(noon, 9);
    expect(streak(own, 1, 0)).toBeCloseTo(own, 9);
    for (const night of [0.3, 0.7, 1]) {
      expect(streak(own, night, 1)).toBeCloseTo(noon, 9);
      expect(streak(own, night, 0.5)).toBeGreaterThan(streak(own, night, 0));
      expect(streak(own, night, 0.5)).toBeLessThan(noon);
    }
    // a drop fading in or out is never lifted out of nothing, and none is over full
    expect(streak(0, 1, 1)).toBe(0);
    expect(streak(1, 1, 1)).toBe(1);
  });

  test('a streak that falls near a light is lit by it: back to the day\'s strength at its core, the night\'s a long way off', () => {
    const { s, images } = scene();
    const rain = new PaintedRain(s as never, kindAt, () => false);
    const lamp: RainLight = { x: 80, y: 45, radius: 125, strength: 1 };
    play(rain, 0, 9000, FULL, 1, [lamp]);
    const live = images.filter((i) => i.key === STREAK_KEY && i.visible);
    const near = live.filter((i) => Math.hypot(i.x - lamp.x, i.y - lamp.y) < 8);
    const far = live.filter((i) => Math.hypot(i.x - lamp.x, i.y - lamp.y) > 40);
    expect(near.length).toBeGreaterThan(0);
    expect(far.length).toBeGreaterThan(0);
    // a streak near the lamp is lit back toward the day's strength, the far ones keep their own: the lit ones are brighter than the dark ones on the average
    const mean = (xs: Fake[]) => xs.reduce((a, i) => a + i.alpha, 0) / xs.length;
    expect(near.length).toBeGreaterThan(5);
    expect(mean(near)).toBeGreaterThan(mean(far) * 1.15);
  });

  test('the sound, the fires and the fireflies answer the rain of FULL as a full rain, and the downpour no less', () => {
    const at = (rain: number): number => {
      const p = new PaintedRain(scene().s as never, kindAt, () => false);
      play(p, 0, 8000, rain);
      return p.heard;
    };
    expect(at(0)).toBe(0);
    expect(at(LIGHT)).toBeCloseTo(LIGHT / FULL, 2);
    expect(at(FULL)).toBeCloseTo(1, 2);
    expect(at(1)).toBe(1);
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
    for (; t < 8000; t += 16) rain.step({ time: t, view: VIEW, rain: 1, wind: side(-.61), windMean: 0, windSpan: 0, darkness: 0, lights: [] });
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
  test('in the rain of FULL a splash is dimmed at night, and lit by the pool near a light; in the downpour the ground answers more strongly', () => {
    const marksTop = (images: Fake[], near?: RainLight) =>
      Math.max(0, ...images.filter((i) => i.key === MARKS_KEY && i.visible && (!near || Math.hypot(i.x - near.x, i.y - near.y) < 6)).map((i) => i.alpha));
    const day = scene();
    const night = scene();
    play(new PaintedRain(day.s as never, kindAt, () => false), 0, 6000, FULL, 0);
    play(new PaintedRain(night.s as never, kindAt, () => false), 0, 6000, FULL, 1);
    expect(marksTop(night.images)).toBeLessThan(marksTop(day.images) * 0.75);
    expect(marksTop(night.images)).toBeGreaterThan(0);
    // under a lamp's core the splash is back at its day's strength
    const lamp: RainLight = { x: 40, y: 45, radius: 125, strength: 1 };
    const lit = scene();
    play(new PaintedRain(lit.s as never, kindAt, () => false), 0, 12_000, FULL, 1, [lamp, { ...lamp, x: 120 }]);
    expect(marksTop(lit.images)).toBeGreaterThan(marksTop(night.images));
    const pour = scene();
    play(new PaintedRain(pour.s as never, kindAt, () => false), 0, 6000, 1, 1);
    expect(marksTop(pour.images)).toBeGreaterThan(marksTop(night.images) * 1.4);
  });

  test('a stone mark is a pale spray and then a dark damp spot, never a ring: the frames the stone shows are of those two kinds', () => {
    const { s, images } = scene();
    const rain = new PaintedRain(s as never, kindAt, () => false);
    const seen = new Set<number>();
    let t = 0;
    for (; t < 10_000; t += 16) {
      rain.step({ time: t, view: VIEW, rain: 1, wind: side(.61), windMean: 0, windSpan: 0, darkness: 0, lights: [] });
      for (const i of images) if (i.key === MARKS_KEY && i.visible && i.x < 80) seen.add(i.frame);
    }
    const crown = [...seen].filter((f) => MARK_FRAMES[f]!.shape.t === 'spray');
    const spot = [...seen].filter((f) => MARK_FRAMES[f]!.shape.t === 'damp');
    expect(crown.length).toBeGreaterThan(0);
    expect(spot.length).toBeGreaterThan(0);
    expect(crown.length + spot.length).toBe(seen.size);
  });

  test('the day lifts the streak toward white and the night draws it as baked; the lift falls evenly through the dusk and is grey, so the texture\'s cool lean stays', () => {
    expect(liftOf(0)).toBe(Math.round(255 * RAIN_LOOK.dayLight) * 0x010101);
    expect(liftOf(1)).toBe(0);
    for (let n = 0.125; n <= 1; n += 0.125) {
      expect(liftOf(n)).toBeLessThan(liftOf(n - 0.125));
      expect(liftOf(n) % 0x010101).toBe(0);
    }
    const lifts = (darkness: number): Set<number> => {
      const { s, images } = scene();
      play(new PaintedRain(s as never, kindAt, () => false), 0, 4000, 1, darkness);
      return new Set(images.filter((i) => i.key === STREAK_KEY && i.visible).map((i) => i.tintTopLeft));
    };
    expect(lifts(0)).toEqual(new Set([liftOf(0)]));
    // with no lift the texture is multiplied by white: as baked
    expect(lifts(1)).toEqual(new Set([0xffffff]));
  });

  test('of the marks only the spray on stone is lifted by day: a damp spot stays dark, a ring keeps its blue', () => {
    const { s, images } = scene();
    const rain = new PaintedRain(s as never, (x) => (x < 80 ? 'ring' : 'ripple'), () => false);
    const seen = new Map<string, Set<number>>();
    for (let t = 0; t < 8000; t += 16) {
      rain.step({ time: t, view: VIEW, rain: 1, wind: side(.61), windMean: 0, windSpan: 0, darkness: 0, lights: [] });
      for (const i of images) {
        if (i.key !== MARKS_KEY || !i.visible) continue;
        const kind = MARK_FRAMES[i.frame]!.shape.t;
        seen.set(kind, (seen.get(kind) ?? new Set()).add(i.tintTopLeft));
      }
    }
    expect(seen.get('spray')).toEqual(new Set([liftOf(0)]));
    expect(seen.get('damp')).toEqual(new Set([0xffffff]));
    expect(seen.get('ring')).toEqual(new Set([0xffffff]));
  });

  test('by day more drops fall than at night in the same rain, and the wet share the sound follows is the same at both hours', () => {
    const count = (darkness: number): [number, number] => {
      const { s, images } = scene();
      const rain = new PaintedRain(s as never, kindAt, () => false);
      let t = play(rain, 0, 6000, FULL, darkness);
      let sum = 0;
      for (let k = 0; k < 60; k++) {
        t = play(rain, t, 160, FULL, darkness);
        sum += images.filter((i) => i.key === STREAK_KEY && i.visible).length;
      }
      return [sum / 60, rain.wet];
    };
    const [day, night] = [count(0), count(1)];
    const more = RAIN_SCALE.drops.day[2] / RAIN_SCALE.drops.night[2];
    expect(day[0] / night[0]).toBeGreaterThan(more * 0.92);
    expect(day[0] / night[0]).toBeLessThan(more * 1.08);
    expect(day[1]).toBeCloseTo(FULL, 9);
    expect(night[1]).toBeCloseTo(FULL, 9);
  });

  test('by day the streak is wider by half than at night, the marks stronger, and a dusk is between', () => {
    const widest = (darkness: number): number => {
      const { s, images } = scene();
      play(new PaintedRain(s as never, kindAt, () => false), 0, 6000, FULL, darkness);
      return Math.max(...images.filter((i) => i.key === STREAK_KEY && i.visible).map((i) => i.sx));
    };
    const [d, dusk, n] = [widest(0), widest(0.32), widest(1)];
    expect(d / n).toBeCloseTo(RAIN_SCALE.width.day[2], 1);
    expect(dusk).toBeLessThan(d);
    expect(dusk).toBeGreaterThan(n);
  });

  test('the strongest streak at the day is as strong as its texture and no more, its width inside 3 px, and at night under the band\'s 0.45 at its head and below the day\'s', () => {
    const { s, images } = scene();
    play(new PaintedRain(s as never, kindAt, () => false), 0, 6000, 1, 0);
    const live = images.filter((i) => i.key === STREAK_KEY && i.visible);
    const top = Math.max(...live.map((i) => i.alpha));
    expect(top).toBeLessThanOrEqual(1);
    expect(top).toBeGreaterThan(0.95);
    // four texels wide, scaled in world px at a zoom of 12 screen px: the whole streak with its soft edge
    expect(Math.max(...live.map((i) => i.sx * 12 * 4))).toBeLessThanOrEqual(3 + 1e-9);
    const dark = scene();
    play(new PaintedRain(dark.s as never, kindAt, () => false), 0, 6000, FULL, 1);
    const topNight = Math.max(...dark.images.filter((i) => i.key === STREAK_KEY && i.visible).map((i) => i.alpha));
    expect(topNight * 0.72).toBeLessThan(0.45);
    expect(topNight).toBeLessThan(top);
  });
});


describe('the rain\'s sound follows the drops\' live intensity', () => {
  test('the level heard rises with the rain\'s start, falls with its stop, and is 0 on a dry day, frame by frame', () => {
    const { s } = scene();
    const rain = new PaintedRain(s as never, kindAt, () => false);
    expect(rain.wet).toBe(0);
    const up: number[] = [];
    let t = 0;
    for (; t < 6000; t += 16) {
      rain.step({ time: t, view: VIEW, rain: 1, wind: side(.61), windMean: 0, windSpan: 0, darkness: 0, lights: [] });
      up.push(rain.wet);
    }
    for (let i = 1; i < up.length; i++) expect(up[i]!).toBeGreaterThanOrEqual(up[i - 1]!);
    expect(up[0]!).toBeLessThan(0.02);
    expect(up.at(-1)).toBeCloseTo(1, 2);
    const down: number[] = [];
    for (const end = t + 6000; t < end; t += 16) {
      rain.step({ time: t, view: VIEW, rain: 0, wind: side(.61), windMean: 0, windSpan: 0, darkness: 0, lights: [] });
      down.push(rain.wet);
    }
    for (let i = 1; i < down.length; i++) expect(down[i]!).toBeLessThanOrEqual(down[i - 1]!);
    expect(down.at(-1)).toBe(0);
  });

  test('half the rain is half the level heard: it is the strength asked for, not a fixed loop', () => {
    const { s } = scene();
    const rain = new PaintedRain(s as never, kindAt, () => false);
    play(rain, 0, 8000, 0.5);
    expect(rain.wet).toBeCloseTo(0.5, 2);
  });

  test('the sound starts and stops with the drops: the glide of a level fed every frame is about one frame', () => {
    expect(RAIN_FEED_GLIDE).toBeLessThanOrEqual(0.05);
  });
});

describe('the scale of the rain', () => {
  const looks = ['drops', 'streak', 'width', 'splash', 'spread', 'damp'] as const;

  test('nothing falls at 0, the owner\'s rain stands at FULL, and nothing on the way to the downpour ever goes down or jumps', () => {
    for (const night of [0, 0.5, 1]) {
      expect(scaleAt('drops', 0, night)).toBe(0);
      for (const look of looks) {
        let last = scaleAt(look, 0, night);
        for (let s = 0.01; s <= 1.0001; s += 0.01) {
          const now = scaleAt(look, s, night);
          expect(now, `${look} at ${s}`).toBeGreaterThanOrEqual(last - 1e-9);
          expect(now - last, `${look} at ${s}`).toBeLessThan(0.06);
          last = now;
        }
      }
    }
    // what he took on 24.12: the band's count and strength at night, 1.4 and 2.6 times them by day
    const full = (night: number) => looks.map((l) => Number(scaleAt(l, FULL, night).toFixed(9)));
    expect(full(1)).toEqual([1, 1, 1, 0.67, 1, 0.67]);
    expect(full(0)).toEqual([1.4, 2.6, 1.5, 2.3, 1, 2.3]);
    expect(scaleAt('streak', LIGHT, 1)).toBeCloseTo(0.67, 9);
    expect(scaleAt('drops', 1, 1)).toBeGreaterThan(1.7);
  });

  test('a downpour is denser and stronger than the rain he took, at night and by day, inside 3 px and inside the pool', () => {
    for (const darkness of [0, 1]) {
      const look = (rain: number) => {
        const { s, images } = scene();
        play(new PaintedRain(s as never, kindAt, () => false), 0, 7000, rain, darkness);
        const live = images.filter((i) => i.key === STREAK_KEY && i.visible);
        return { n: live.length, made: images.filter((i) => i.key === STREAK_KEY).length, wide: Math.max(...live.map((i) => i.sx * 12 * 4)), top: Math.max(...live.map((i) => i.alpha)) };
      };
      const [light, full, pour] = [look(LIGHT), look(FULL), look(1)];
      expect(full.top).toBeGreaterThan(light.top);
      expect(pour.top).toBeGreaterThanOrEqual(full.top);
      expect(pour.n).toBeGreaterThan(full.n * 1.12);
      expect(pour.wide).toBeLessThanOrEqual(3 + 1e-9);
      expect(pour.made).toBeLessThan(DROPS_MAX);
    }
  });

  test('in the downpour a splash is larger and at night far stronger than in the rain he took, a damp spot stays as quiet, and on steps no splash grows', () => {
    const look = (rain: number, steps: boolean) => {
      const { s, images } = scene();
      const seen = { spray: [0, 0], damp: [0, 0], ring: [0, 0], leaf: [0, 0] };
      const field = new PaintedRain(s as never, () => 'ring', () => false, undefined, () => steps);
      for (let t = 0; t < 9000; t += 16) {
        field.step({ time: t, view: VIEW, rain, wind: side(.61), windMean: 0, windSpan: 0, darkness: 1, lights: [] });
        if (t > 6000) for (const i of images) {
          if (i.key !== MARKS_KEY || !i.visible) continue;
          const of = seen[MARK_FRAMES[i.frame]!.shape.t];
          of[0] = Math.max(of[0]!, i.alpha);
          of[1] = Math.max(of[1]!, i.sx);
        }
      }
      return seen;
    };
    const [full, pour, step] = [look(FULL, false), look(1, false), look(1, true)];
    expect(pour.spray[0]! / full.spray[0]!).toBeGreaterThan(1.4);
    expect(pour.spray[1]! / full.spray[1]!).toBeCloseTo(1.2, 1);
    expect(pour.damp[0]).toBeCloseTo(full.damp[0]!, 1);
    expect(step.spray[1]).toBeCloseTo(full.spray[1]!, 6);
  });

  test('a light passed over by its square would have given nothing', () => {
    const lights: RainLight[] = [{ x: 40, y: 30, radius: 125, strength: 1 }, { x: 90, y: 60, radius: 60, strength: 0.6 }];
    for (let x = -40; x <= 200; x += 7) for (let y = -40; y <= 140; y += 7) expect(litAt(lights, x, y)).toBe(Math.max(...lights.map((l) => litBy(l, x, y))));
  });
});

/**
 * A lit speck asks the painted page whether something nearer covers it, and that ask walks every standing piece: asked for every speck in every
 * frame it was the night's whole cost of the air (track #1307, 2.7 of 2.9 ms at the camp). The land is asked at the corners of a small lattice and
 * the answers kept, art px by art px only where they disagree; a body over the point is asked about again whenever it moves.
 */
import { describe, expect, test, vi } from 'vitest';
import type { Landing } from '../src/rain';
import type { AirNow } from '../src/painted-air';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const { PaintedAir, COVER_LATTICE_ART_PX, COVER_KEPT_FRAMES, BODY_KEPT_MS } = await import('../src/painted-air');
const { AirFlight, BUTTERFLY, FLY, LEAF, pieceAt, SMOKE } = await import('../src/air-core');
const { seeded } = await import('../src/flicker');

function fakeImage(key: string) {
  const img = {
    key,
    visible: true,
    setTint: () => img,
    setFrame: (f: number) => ((img.frame = f), img),
    setFlipX: () => img,
    frame: -1,
    width: 24,
    scaleX: 1,
    x: 0,
    y: 0,
    setPosition: (x: number, y: number) => ((img.x = x), (img.y = y), img),
    setScale: (sx: number, _sy?: number) => ((img.scaleX = sx), img),
    alpha: 1,
    setAlpha: (a: number) => ((img.alpha = a), img),
    setDepth: () => img,
    setBlendMode: () => img,
    destroy: () => undefined,
    setVisible: (v: boolean) => ((img.visible = v), img),
  };
  return img;
}

/** a body's sprite as the lookup reads it: 16 x 16 world px, its foot's middle at (x, y) */
const body = (x: number, y: number) => ({ x, y, originX: 0.5, originY: 1, displayWidth: 16, displayHeight: 16, depth: 70, alpha: 1, active: true, visible: true, flipX: false, texture: { key: 'body' }, frame: { name: 0, data: {} } });

/** the air over a scene with `list` standing in it; every cover ask by day comes from a source */
function air(covered: (x: number, y: number, ground: number, known?: boolean) => boolean, list: unknown[] = [], ground?: (x: number, y: number) => Landing | undefined) {
  const images: ReturnType<typeof fakeImage>[] = [];
  const scene = {
    time: { now: 0 },
    cameras: { main: { zoom: 12, worldView: { x: 0, y: 0, width: 160, height: 90, right: 160, bottom: 90 } } },
    children: { list },
    textures: { exists: () => true },
    add: {
      image: (_x: number, _y: number, key: string) => {
        const img = fakeImage(key);
        images.push(img);
        return img;
      },
    },
  };
  return { air: new PaintedAir(scene as never, covered, ground), images, scene };
}

/** a firefly's own look (lit, so it asks), with the flight set by the test */
const speck = (vx: number) => ({ ...FLY, lift: [0, 0] as const, life: [1_000_000, 1_000_000] as const, vx: [vx, vx] as const, vy: [0, 0] as const, spread: [0, 0] as const, alpha: [1, 1] });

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

/** the source's most recently created image */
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

  test('a butterfly flies by day only, a leaf by night only when the wind blows hard', () => {
    const day = fly({ meadow: zone(5), grove: zone(0) }, false, 4000);
    const night = fly({ meadow: zone(5), grove: zone(0) }, true, 4000);
    expect(shown(day).length).toBeGreaterThan(0);
    expect(shown(night).length).toBe(0);
    const leaves = (night: boolean, strength: number) => {
      const a = air(() => false);
      const wind: AirNow['wind'] = (_x, _y, out) => ((out.strength = strength), out);
      const zones = { meadow: zone(0), grove: zone(5) };
      for (let t = 0; t < 8000; t += 50) a.air.step({ time: t, view: a.scene.cameras.main.worldView, night, darkness: night ? 1 : 0, sources: [], zones, wind });
      return a.images.filter((i) => i.key === LEAF.key).length;
    };
    expect(leaves(false, 0.4)).toBeGreaterThan(0);
    expect(leaves(true, 0.4)).toBe(0);
    expect(leaves(true, 1.8)).toBeGreaterThan(0);
  });

  test('a butterfly rests in the rain (none is born past half the rain, as fireflies), a leaf falls on', () => {
    expect(shown(fly({ meadow: zone(5), grove: zone(0) }, false, 4000, 0.6)).length).toBe(0);
    expect(shown(fly({ meadow: zone(0), grove: zone(5) }, false, 4000, 0.6)).length).toBeGreaterThan(0);
    expect(shown(fly({ meadow: zone(5), grove: zone(0) }, false, 4000, 0)).length).toBeGreaterThan(0);
  });

  test('a butterfly already flying fades with the rain', () => {
    const a = fly({ meadow: zone(5), grove: zone(0) }, false, 4000, 0);
    const t = 4000;
    a.air.step({ time: t, view: a.scene.cameras.main.worldView, night: false, darkness: 0, sources: [], zones: { meadow: zone(5), grove: zone(0) }, wet: 0.4 });
    const top = Math.max(0, ...shown(a).map((i) => i.alpha));
    expect(top).toBeGreaterThan(0);
    expect(top).toBeLessThanOrEqual(0.6 + 1e-9);
  });

  test('a wing-beat narrows a butterfly to whole art px only', () => {
    const a = fly({ meadow: zone(5), grove: zone(0) }, false, 6000);
    const widths = new Set<number>();
    for (const i of a.images) widths.add(Math.round(i.scaleX * 4 * 24 * 1e6) / 1e6);
    expect(widths.size).toBeGreaterThan(1);
    for (const w of widths) expect(w).toBeCloseTo(Math.round(w), 5);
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

describe('fireflies at night', () => {
  const empty = { count: 0, pick: () => [80, 45] as const };
  const meadow = {
    count: 50,
    pick: (rng: () => number) => [25 + 110 * rng(), 20 + 52 * rng()] as const,
  };
  const zones = { meadow, grove: empty };

  function frame(a: ReturnType<typeof air>, time: number, patch?: Partial<AirNow>) {
    a.air.step({ time, view: a.scene.cameras.main.worldView, night: true, darkness: 1, sources: [], zones, ...patch });
    return a.images.filter((i) => i.key === FLY.key && i.visible);
  }

  test.each(['paving', 'roof', 'bare rock', 'open water', 'strong wind', 'indoors'] as const)('no births over %s', (kind) => {
    const landing = kind === 'paving' || kind === 'bare rock' ? 'ring' : kind === 'open water' ? 'ripple' : 'drop';
    const a = air((_x, _y, _g, known) => kind === 'roof' && !!known, [], () => landing);
    const wind: AirNow['wind'] = (_x, _y, out) => {
      out.strength = kind === 'strong wind' ? 1.2 : 0;
      return out;
    };
    for (let t = 0; t < 20_000; t += 50) frame(a, t, { wind, indoors: kind === 'indoors' });
    expect(a.images).toHaveLength(0);
  });

  test('a bank can give birth without meadow, and an empty habitat cannot', () => {
    const bank = air(() => false, [], () => 'dimple'), barren = air(() => false);
    for (let t = 0; t < 12_000; t += 50) {
      frame(bank, t, { zones: { meadow: empty, grove: empty, bank: meadow } });
      frame(barren, t, { zones: { meadow: empty, grove: empty } });
    }
    expect(bank.images.length).toBeGreaterThan(0);
    expect(barren.images).toHaveLength(0);
  });

  test('rain stops births past half and fades lights already in the air', () => {
    const dry = air(() => false), wet = air(() => false), soaked = air(() => false);
    let compared = 0;
    for (let t = 0; t < 15_000; t += 50) {
      const clear = frame(dry, t);
      if (t < 10_000) frame(wet, t);
      else if (!compared && clear.length > 0) {
        expect(frame(wet, t, { wet: 0.5 }).map((i) => i.alpha)).toEqual(clear.map((i) => i.alpha * 0.5));
        compared++;
      }
      frame(soaked, t, { wet: 0.6 });
    }
    expect(compared).toBe(1);
    expect(soaked.images).toHaveLength(0);
  });

  test('a full meadow usually has three to nine lights after the population fills', () => {
    const a = air(() => false);
    const previous = { ...FLY, life: [3000, 5000] as const, vx: [-5, 5] as const, vy: [-5, 5] as const, lift: [6, 22] as const, alpha: [0, 1, 0.2, 1, 0] };
    const rng = seeded(1307);
    const baseline = new AirFlight(previous, { every: 600, cap: 8 }, rng);
    const pick = () => [rng() * 160, rng() * 90] as const;
    const before: number[] = [], after: number[] = [];
    for (let i = 0; i < 7200; i++) {
      const time = i * 1000 / 60;
      baseline.step(time, true, pick);
      const n = frame(a, time).filter((img) => img.alpha >= 0.05).length;
      if (time < 30_000) continue;
      before.push(baseline.slots.filter((p) => {
        const at = p && pieceAt(p, previous, time);
        return at && at.alpha >= 0.05 && at.x >= 0 && at.x < 160 && at.y >= 0 && at.y < 90;
      }).length);
      after.push(n);
    }
    const mean = (counts: number[]) => counts.reduce((sum, n) => sum + n, 0) / counts.length;
    const inRange = after.filter((n) => n >= 3 && n <= 9).length / after.length;
    expect(mean(before)).toBeGreaterThan(5);
    expect(mean(after)).toBeGreaterThan(4);
    expect(mean(after)).toBeLessThan(8);
    expect(inRange).toBeGreaterThan(0.65);
  });
});

describe('daylight air', () => {
  test('daylight draws only leaves, butterflies and air rising from a source', () => {
    const a = air(() => false);
    const zone = { count: 1, pick: () => [50, 50] as const };
    const sources = [{ key: 'fire', spec: SMOKE, rate: { every: 500, cap: 4 }, x: 50, y: 50, ground: 60, emitting: true }];
    const drawn = new Set<string>();
    for (let t = 0; t < 10_000; t += 100) {
      a.air.step({ time: t, view: a.scene.cameras.main.worldView, night: false, darkness: 0, sources, zones: { grove: zone, meadow: zone } });
      for (const img of a.images) if (img.visible && img.alpha > 0) drawn.add(img.key);
    }
    expect(drawn).toEqual(new Set([LEAF.key, BUTTERFLY.key, SMOKE.key]));
  });
});

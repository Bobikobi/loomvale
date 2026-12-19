/**
 * The painted page's rain, pure half (track #1307): how many drops, how they lean and ease, where they land, and the mark each leaves on the ground kind under it.
 */
import { describe, expect, test } from 'vitest';
import { LANDINGS, MARK_LIFE, RAIN_LIFE, landingsPerSecond, dropsAlive, type Landing } from '../src/rain';
import { seeded } from '../src/flicker';
import { WIND_NONE } from '../src/wind';
import {
  BANDS,
  BASE_LEAN,
  DROPS_MAX,
  EASE_MS,
  LEAN_RATE,
  MARK_CHANCE,
  RainField,
  WET_BOOST,
  SCREEN_DROPS,
  bandOf,
  dropInto,
  dropsFor,
  leanOf,
  markLife,
  newDropNow,
  toward,
  type Drop,
  type RainFrame,
} from '../src/rain-core';

const VIEW = { x: 0, y: 0, width: 160, height: 90 };
const ZOOM = 12;
const frame = (now: number, over: Partial<RainFrame> = {}): RainFrame => ({ now, view: VIEW, zoom: ZOOM, target: 1, windX: WIND_NONE[0], ...over });

/** the world's ground by 16 px tiles: stone town to the left, water in the middle, meadow, and a strip of bare ground nobody marks */
const kindAt = (x: number): Landing | undefined => (x < 0 ? undefined : x < 48 ? 'ring' : x < 80 ? 'ripple' : x < 128 ? 'drop' : undefined);

function run(field: RainField, from: number, ms: number, over: Partial<RainFrame> = {}): number {
  let t = from;
  for (; t < from + ms; t += 16) field.step(frame(t, over));
  return t;
}

const liveDrops = (f: RainField): Drop[] => f.drops.filter((d) => d.live);

describe('the lean follows the wind and eases through the vertical', () => {
  test('the valley\'s wind leans at the classic slant, none in still air, the other way against it', () => {
    expect(leanOf(WIND_NONE[0])).toBeCloseTo(BASE_LEAN);
    expect(leanOf(0)).toBe(0);
    expect(leanOf(-WIND_NONE[0])).toBeCloseTo(-BASE_LEAN);
    expect(leanOf(5)).toBeCloseTo(BASE_LEAN);
    expect(leanOf(-5)).toBeCloseTo(-BASE_LEAN);
  });

  test('toward moves by at most its step and stops on the goal', () => {
    expect(toward(0, 1, 0.25)).toBe(0.25);
    expect(toward(0.9, 1, 0.25)).toBe(1);
    expect(toward(0, -1, 0.25)).toBe(-0.25);
  });

  test('a wind that turns round swings every streak through the vertical, never a flip in one frame', () => {
    const f = new RainField(seeded(1), kindAt, () => false);
    let t = run(f, 0, 1000);
    expect(f.lean).toBeCloseTo(BASE_LEAN);
    const seen: number[] = [];
    const end = t + 4000;
    for (; t < end; t += 16) {
      f.step(frame(t, { windX: -WIND_NONE[0] }));
      seen.push(f.lean);
    }
    let biggest = 0;
    for (let i = 1; i < seen.length; i++) biggest = Math.max(biggest, Math.abs(seen[i]! - seen[i - 1]!));
    expect(biggest).toBeLessThanOrEqual(LEAN_RATE * 16 + 1e-9);
    // it did pass the vertical, and it came out the other side
    expect(seen.some((l) => Math.abs(l) < 0.02)).toBe(true);
    expect(seen.at(-1)).toBeCloseTo(-BASE_LEAN);
    // the swing takes seconds, not a frame
    const first = seen.findIndex((l) => l < 0);
    expect(first * 16).toBeGreaterThan(500);
  });

  test('the first frame takes the wind as it is: only a turn eases', () => {
    const f = new RainField(seeded(1), kindAt, () => false);
    f.step(frame(0, { windX: -WIND_NONE[0] }));
    expect(f.lean).toBeCloseTo(-BASE_LEAN);
  });
});

describe('the strength eases in and out', () => {
  test('a rain that starts or stops moves its level by its ease, never a jump', () => {
    const f = new RainField(seeded(2), kindAt, () => false);
    let t = run(f, 0, 1000, { target: 0 });
    expect(f.level).toBe(0);
    t = run(f, t, EASE_MS / 2, { target: 1 });
    expect(f.level).toBeGreaterThan(0.35);
    expect(f.level).toBeLessThan(0.65);
    t = run(f, t, EASE_MS, { target: 1 });
    expect(f.level).toBe(1);
    const peak = liveDrops(f).length;
    t = run(f, t, EASE_MS / 2, { target: 0 });
    expect(liveDrops(f).length).toBeLessThan(peak * 0.7);
    expect(liveDrops(f).length).toBeGreaterThan(peak * 0.3);
    run(f, t, EASE_MS, { target: 0 });
    expect(f.level).toBe(0);
    expect(liveDrops(f)).toHaveLength(0);
    expect(f.busy).toBe(false);
  });

  test('a dry day holds nothing at all', () => {
    const f = new RainField(seeded(3), kindAt, () => false);
    run(f, 0, 5000, { target: 0 });
    expect(f.busy).toBe(false);
    expect(liveDrops(f)).toHaveLength(0);
    expect(f.marks.some((m) => m.live)).toBe(false);
  });
});

describe('how many drops, and how they are told apart by depth', () => {
  test('the count follows the screen\'s area and the strength, and a wide screen pays for no more than the eye reads', () => {
    const full = 1920 * 1080;
    expect(dropsFor(full, 1)).toBe(SCREEN_DROPS);
    expect(dropsFor(full, 0)).toBe(0);
    expect(dropsFor(full, 0.5)).toBe(SCREEN_DROPS / 2);
    expect(dropsFor(full * 1.5, 1)).toBe(Math.min(DROPS_MAX, SCREEN_DROPS * 1.5));
    expect(dropsFor(full * 100, 1)).toBe(DROPS_MAX);
  });

  test('farther is denser, shorter, slower and fainter; the shares make one', () => {
    expect(BANDS.reduce((a, b) => a + b.share, 0)).toBeCloseTo(1);
    for (let i = 1; i < BANDS.length; i++) {
      expect(BANDS[i]!.share).toBeLessThan(BANDS[i - 1]!.share);
      expect(BANDS[i]!.alpha).toBeGreaterThan(BANDS[i - 1]!.alpha);
      expect(BANDS[i]!.length).toBeGreaterThan(BANDS[i - 1]!.length);
      expect(BANDS[i]!.speed).toBeGreaterThan(BANDS[i - 1]!.speed);
    }
    expect(bandOf(0)).toBe(0);
    expect(bandOf(0.999)).toBe(2);
  });

  test('a full-strength screen holds about the decided count, with more far drops than near ones, each in its own third of the view', () => {
    const f = new RainField(seeded(4), kindAt, () => false);
    run(f, 0, 6000);
    const drops = liveDrops(f);
    // the landings spread past the sides and the foot: the count asked for is the one that lands inside the view
    const inside = drops.filter((d) => d.x >= 0 && d.x < VIEW.width && d.y < VIEW.height);
    expect(inside.length).toBeGreaterThan(SCREEN_DROPS * 0.8);
    expect(inside.length).toBeLessThan(SCREEN_DROPS * 1.25);
    const by = [0, 1, 2].map((b) => drops.filter((d) => d.band === b).length);
    expect(by[0]).toBeGreaterThan(by[1]!);
    expect(by[1]).toBeGreaterThan(by[2]!);
    for (const d of drops) {
      expect(d.y).toBeGreaterThanOrEqual((VIEW.height * d.band) / 3);
      expect(d.y).toBeLessThan((VIEW.height * (d.band + 1)) / 3 + (d.band === 2 ? VIEW.height * 0.15 : 0));
    }
  });

  test('a drop falls along the lean to its landing point, faint at birth and whole at the end', () => {
    const d: Drop = { live: true, born: 0, life: 300, x: 80, y: 60, band: 2, mark: false, gain: 1 };
    const out = newDropNow();
    expect(dropInto(out, d, 300, ZOOM, 1 / 3)).toBe(false);
    expect(dropInto(out, d, -1, ZOOM, 1 / 3)).toBe(false);
    expect(dropInto(out, d, 299.9, ZOOM, 1 / 3)).toBe(true);
    expect(out.x).toBeCloseTo(80, 1);
    expect(out.y).toBeCloseTo(60, 1);
    expect(out.alpha).toBeCloseTo(BANDS[2].alpha, 2);
    dropInto(out, d, 150, ZOOM, 1 / 3);
    // earlier on the line: up and to the left, the lean's ratio
    expect((80 - out.x) / (60 - out.y)).toBeCloseTo(1 / 3, 3);
    expect(out.y).toBeLessThan(60);
    dropInto(out, d, 15, ZOOM, 1 / 3);
    expect(out.alpha).toBeLessThan(BANDS[2].alpha);
    // against the wind it leans the other way
    dropInto(out, d, 150, ZOOM, -1 / 3);
    expect(out.x).toBeGreaterThan(80);
    // at any zoom a drop falls the same screen distance a second
    const near = newDropNow();
    const far = newDropNow();
    dropInto(near, d, 150, 12, 0);
    dropInto(far, d, 150, 6, 0);
    expect((60 - near.y) * 12).toBeCloseTo((60 - far.y) * 6, 3);
  });
});

describe('the marks', () => {
  test('a mark lies on the ground kind of its point: 20 sampled marks, none on bare ground, none off the view', () => {
    const f = new RainField(seeded(5), kindAt, () => false);
    run(f, 0, 8000);
    const live = f.marks.filter((m) => m.live);
    expect(live.length).toBeGreaterThan(20);
    for (const m of live.slice(0, 20)) expect(LANDINGS[m.kind]).toBe(kindAt(m.x));
    for (const m of live) {
      expect(kindAt(m.x)).toBeDefined();
      expect(m.x).toBeGreaterThanOrEqual(0);
      expect(m.x).toBeLessThan(VIEW.width);
      expect(m.y).toBeGreaterThanOrEqual(0);
      expect(m.y).toBeLessThan(VIEW.height);
    }
    // every kind of the ground in view got its own
    expect(new Set(live.map((m) => LANDINGS[m.kind]))).toEqual(new Set(['ring', 'ripple', 'drop']));
  });

  test('no mark under a roof or on a wall face: where something stands over the point, nothing is left', () => {
    const roof = (x: number, y: number): boolean => x >= 20 && x < 70 && y >= 10 && y < 60;
    const f = new RainField(seeded(6), kindAt, roof);
    run(f, 0, 8000);
    const live = f.marks.filter((m) => m.live);
    expect(live.length).toBeGreaterThan(10);
    expect(live.some((m) => roof(m.x, m.y))).toBe(false);
  });

  test('the marks a second keep the classic\'s count on grass and water, and stone and earth take twice as many, each gone in under a third of a second', () => {
    const perSecond = (kind: 'drop' | 'ring' | 'dimple' | 'ripple'): number => {
      const f = new RainField(seeded(7), () => kind, () => false);
      run(f, 0, 3000);
      const before = f.marksMade;
      const secs = 30;
      run(f, 3000, secs * 1000);
      return (f.marksMade - before) / secs;
    };
    const classic = landingsPerSecond(dropsAlive(VIEW.width * VIEW.height, 1), 99, 99);
    const grass = perSecond('drop');
    expect(grass).toBeGreaterThan(classic * 0.8);
    expect(grass).toBeLessThan(classic * 1.2);
    expect(perSecond('ripple') / grass).toBeGreaterThan(0.8);
    expect(perSecond('ripple') / grass).toBeLessThan(1.2);
    for (const hard of ['ring', 'dimple'] as const) {
      const r = perSecond(hard) / grass;
      expect(r).toBeGreaterThan(1.7);
      expect(r).toBeLessThan(2.3);
    }
    expect(markLife(LANDINGS.indexOf('ring'))).toBeLessThan(333);
    expect(markLife(LANDINGS.indexOf('dimple'))).toBeLessThan(333);
    expect(markLife(LANDINGS.indexOf('drop'))).toBe(MARK_LIFE);
    expect(markLife(LANDINGS.indexOf('ripple'))).toBe(MARK_LIFE);
    expect(MARK_CHANCE).toBeGreaterThan(0);
    expect(MARK_CHANCE * WET_BOOST).toBeLessThan(0.6);
  });

  test('a mark lives its span and then goes', () => {
    const f = new RainField(seeded(8), kindAt, () => false);
    const t = run(f, 0, 3000);
    run(f, t, 6000, { target: 0 });
    // eased out and landed: the last marks have gone too
    expect(f.marks.some((m) => m.live)).toBe(false);
  });
});

describe('no allocation while it rains', () => {
  test('the slots are the same objects a minute on, and no more of them', () => {
    const f = new RainField(seeded(9), kindAt, () => false);
    const drops = [...f.drops];
    const marks = [...f.marks];
    run(f, 0, 20000);
    expect(f.drops.length).toBe(DROPS_MAX);
    expect(f.drops.every((d, i) => d === drops[i])).toBe(true);
    expect(f.marks.every((m, i) => m === marks[i])).toBe(true);
    expect(RAIN_LIFE).toBeGreaterThan(0);
  });
});

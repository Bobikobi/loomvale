/**
 * The painted page's rain, pure half (track #1307): how many drops, how they lean and ease, where they land, and the mark each leaves on the ground kind under it.
 */
import { describe, expect, test } from 'vitest';
import { LANDINGS, type Landing } from '../src/rain';
import { seeded } from '../src/flicker';
import { WIND_NONE, gustStrengthAt, leanSignal, leanSignalAt } from '../src/wind';
import {
  BASE_LEAN,
  ALIVE_MAX,
  DROPS_MAX,
  EASE_MS,
  LANDINGS_PER_S,
  LEAN_RATE,
  MARK_RATE,
  MEAN_LIFE,
  PHASE_MS,
  RAIN_LOOK,
  RainField,
  SCREEN_DROPS,
  SPAN_SPREAD,
  TAIL_MS,
  dropInto,
  dropsFor,
  fallMps,
  leanOf,
  GUST_MAX,
  GUST_REF,
  markBase,
  markChance,
  newDropNow,
  sizeOf,
  speedOf,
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

  test('a wind that turns round swings the lean through the vertical in a few frames, never a flip in one', () => {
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
    // the swing takes a few frames (the gust's own motion is the smoothing now), not one
    const first = seen.findIndex((l) => l < 0);
    expect(first * 16).toBeGreaterThan(50);
    expect(first * 16).toBeLessThan(400);
  });

  test('a drop keeps the lean it was born with: a gust reaches the drops born after it, the ones in the air do not slide', () => {
    const f = new RainField(seeded(1), kindAt, () => false);
    let t = run(f, 0, 3000, { gust: GUST_REF });
    const born = new Map<Drop, { born: number; lean: number }>();
    for (const d of liveDrops(f)) born.set(d, { born: d.born, lean: d.lean });
    expect(born.size).toBeGreaterThan(100);
    // the wind swings from one side to the other while they fall
    const end = t + 600;
    for (; t < end; t += 16) f.step(frame(t, { windX: -WIND_NONE[0], gust: GUST_MAX * GUST_REF }));
    let kept = 0;
    for (const [d, was] of born) {
      if (!d.live || d.born !== was.born) continue;
      kept++;
      expect(d.lean).toBe(was.lean);
    }
    expect(kept).toBeGreaterThan(20);
    // and a drop born once the lean has moved takes the new one
    const fresh = liveDrops(f).filter((d) => d.born > t - 100);
    expect(fresh.length).toBeGreaterThan(5);
    expect(fresh.every((d) => d.lean < 0)).toBe(true);
    // a drop's place on its way is the same whatever the field's lean is now
    const a = newDropNow();
    const b = newDropNow();
    const d = fresh[0]!;
    dropInto(a, d, d.born + d.life / 2, ZOOM);
    f.lean = 0.9;
    dropInto(b, d, d.born + d.life / 2, ZOOM);
    expect(b.x).toBe(a.x);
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

const stats = (xs: number[]): { mean: number; sd: number; min: number; max: number } => {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
  return { mean, sd, min: Math.min(...xs), max: Math.max(...xs) };
};

/** every drop born in `ms` of a steady rain (a copy of each as it was born) */
function born(seed: number, ms: number, over: Partial<RainFrame> = {}): Drop[] {
  const f = new RainField(seeded(seed), kindAt, () => false);
  const out: Drop[] = [];
  let t = run(f, 0, 6000, over);
  const end = t + ms;
  for (let prev = t - 16; t < end; prev = t, t += 16) {
    f.step(frame(t, over));
    for (const d of f.drops) if (d.live && d.born > prev && d.born <= t) out.push({ ...d });
  }
  return out;
}

describe('every drop has its own size, and size sets speed, streak and strength', () => {
  test('sizes are many small and few large inside the range; the physical fall speed is the Atlas fit', () => {
    const rng = seeded(11);
    const sizes = Array.from({ length: 4000 }, () => sizeOf(rng()));
    const s = stats(sizes);
    expect(s.min).toBeGreaterThanOrEqual(RAIN_LOOK.sizeMin);
    expect(s.max).toBeLessThanOrEqual(RAIN_LOOK.sizeMax);
    expect(s.max).toBeGreaterThan(RAIN_LOOK.sizeMax - 0.1);
    const sorted = [...sizes].sort((a, b) => a - b);
    // more small than large: the median is under the middle of the range
    expect(sorted[2000]!).toBeLessThan((RAIN_LOOK.sizeMin + RAIN_LOOK.sizeMax) / 2);
    // 0.5 / 1 / 2 mm fall at 2.0 / 4.0 / 6.5 m/s
    expect(fallMps(0.5)).toBeCloseTo(2.0, 1);
    expect(fallMps(1)).toBeCloseTo(4.0, 1);
    expect(fallMps(2)).toBeCloseTo(6.55, 1);
    // bigger falls faster
    expect(speedOf(1.8)).toBeGreaterThan(speedOf(0.6));
  });

  test('the speed on the reference screen is 264 to 661 px a second and varies continuously: a spread of at least a quarter', () => {
    expect(speedOf(RAIN_LOOK.sizeMin)).toBeGreaterThan(255);
    expect(speedOf(RAIN_LOOK.sizeMax)).toBeLessThan(670);
    const drops = born(12, 20_000);
    expect(drops.length).toBeGreaterThan(5000);
    const sp = stats(drops.map((d) => d.speed));
    expect(sp.min).toBeGreaterThanOrEqual(255);
    expect(sp.max).toBeLessThanOrEqual(670);
    expect(sp.sd / sp.mean).toBeGreaterThan(0.25);
    // continuous, not three values
    expect(new Set(drops.map((d) => Math.round(d.speed))).size).toBeGreaterThan(100);
    // the median is about 430
    const sorted = drops.map((d) => d.speed).sort((a, b) => a - b);
    expect(sorted[Math.floor(sorted.length / 2)]!).toBeGreaterThan(330);
    expect(sorted[Math.floor(sorted.length / 2)]!).toBeLessThan(480);
  });

  test('the streak is long and thin: 20 to 50 px long (its speed times 75 ms), at most 2 px wide with a 1 px core, and at the head 0.18 to 0.45 strong', () => {
    const drops = born(13, 10_000);
    const len = stats(drops.map((d) => d.length));
    expect(len.min).toBeGreaterThan(18);
    expect(len.max).toBeLessThan(52);
    expect(len.mean).toBeGreaterThan(26);
    expect(len.mean).toBeLessThan(38);
    for (const d of drops) {
      // the texture is 4 px with a core of 2: its width scale is the core in px / 2
      expect(d.width * 4).toBeLessThanOrEqual(2.0001);
      expect(d.width * 2).toBeGreaterThanOrEqual(0.69);
      // the texture's own head is 0.72
      expect(d.alpha * 0.72).toBeGreaterThan(0.17);
      expect(d.alpha * 0.72).toBeLessThan(0.45);
      // the bigger the drop the longer, the wider and the stronger it is drawn
      expect(d.length).toBeCloseTo((d.speed * RAIN_LOOK.streakMs) / 1000, 6);
    }
    const big = drops.filter((d) => d.size > 1.5);
    const small = drops.filter((d) => d.size < 0.8);
    expect(big.length).toBeGreaterThan(20);
    expect(small.length).toBeGreaterThan(20);
    expect(stats(big.map((d) => d.width)).mean).toBeGreaterThan(stats(small.map((d) => d.width)).mean);
    expect(stats(big.map((d) => d.length)).mean).toBeGreaterThan(stats(small.map((d) => d.length)).mean);
  });

  test('each drop is seen falling from 2.5 to 4.5 m, so its life is its own: 0.32 to 1.45 s', () => {
    const drops = born(14, 10_000);
    const run = stats(drops.map((d) => d.run));
    expect(run.min).toBeGreaterThanOrEqual(2.5 * 86 - 1e-6);
    expect(run.max).toBeLessThanOrEqual(4.5 * 86 + 1e-6);
    const life = stats(drops.map((d) => d.life));
    expect(life.min).toBeGreaterThan(320);
    expect(life.max).toBeLessThan(1500);
    expect(life.sd / life.mean).toBeGreaterThan(0.2);
    for (const d of drops) expect(d.life).toBeCloseTo((d.run / d.speed) * 1000, 6);
    expect(life.mean).toBeGreaterThan(MEAN_LIFE * 0.9);
    expect(life.mean).toBeLessThan(MEAN_LIFE * 1.1);
  });

  test('no two streaks lean alike: each takes the wind\'s lean times 1 plus or minus 12%', () => {
    const drops = born(15, 5000);
    const k = stats(drops.map((d) => d.leanK));
    expect(k.min).toBeGreaterThanOrEqual(1 - RAIN_LOOK.leanSpread - 1e-9);
    expect(k.max).toBeLessThanOrEqual(1 + RAIN_LOOK.leanSpread + 1e-9);
    expect(k.sd).toBeGreaterThan(0.05);
    expect(new Set(drops.map((d) => d.leanK)).size).toBeGreaterThan(drops.length * 0.9);
  });

  test('higher up the view is farther and fainter, by a continuous share', () => {
    const drops = born(16, 8000);
    const near = drops.filter((d) => d.y > VIEW.height * 0.9 && d.size < 0.9);
    const far = drops.filter((d) => d.y < VIEW.height * 0.1 && d.size < 0.9);
    expect(near.length).toBeGreaterThan(20);
    expect(far.length).toBeGreaterThan(20);
    expect(stats(near.map((d) => d.alpha)).mean).toBeGreaterThan(stats(far.map((d) => d.alpha)).mean * 1.1);
  });
});

describe('drops are born as a Poisson stream and the count is the decided one', () => {
  test('births in a quarter second vary as a Poisson count does (Fano 0.8 to 1.2), and in a frame they are not a steady number', () => {
    const f = new RainField(seeded(21), kindAt, () => false);
    let t = run(f, 0, 6000);
    const win: number[] = [];
    const perFrame: number[] = [];
    let before = f.dropsBorn;
    let frameBefore = before;
    let acc = 0;
    const end = t + 200_000;
    for (let i = 0; t < end; t += 16, i++) {
      f.step(frame(t));
      perFrame.push(f.dropsBorn - frameBefore);
      frameBefore = f.dropsBorn;
      if (i % 16 === 15) {
        win.push(f.dropsBorn - before);
        before = f.dropsBorn;
        acc++;
      }
    }
    expect(acc).toBeGreaterThan(700);
    const w = stats(win);
    const fano = (w.sd * w.sd) / w.mean;
    expect(fano).toBeGreaterThan(0.8);
    expect(fano).toBeLessThan(1.2);
    // a steady stream would hold every frame to within one of the mean: this one swings
    const pf = stats(perFrame);
    expect(pf.sd).toBeGreaterThan(Math.sqrt(pf.mean) * 0.7);
  });

  test('a full-strength screen holds the decided count landing inside the view, landings spread past its sides and foot, none past the pads', () => {
    const f = new RainField(seeded(22), kindAt, () => false);
    run(f, 0, 8000);
    const drops = liveDrops(f);
    const inside = drops.filter((d) => d.x >= 0 && d.x < VIEW.width && d.y >= 0 && d.y < VIEW.height);
    expect(inside.length).toBeGreaterThan(SCREEN_DROPS * 0.8);
    expect(inside.length).toBeLessThan(SCREEN_DROPS * 1.25);
    expect(drops.length).toBeLessThan(DROPS_MAX);
    for (const d of drops) {
      expect(d.x).toBeGreaterThanOrEqual(-VIEW.height * 0.15 - 1e-9);
      expect(d.x).toBeLessThanOrEqual(VIEW.width + VIEW.height * 0.15 + 1e-9);
      expect(d.y).toBeGreaterThanOrEqual(0);
    }
    // the landings a second are the count over a drop's time in the air and its tail
    expect(LANDINGS_PER_S).toBeCloseTo((SCREEN_DROPS / (MEAN_LIFE + TAIL_MS)) * 1000, 6);
  });

  test('the count follows the screen\'s area and the strength, and a wide screen pays for no more than the eye reads', () => {
    const full = 1920 * 1080;
    expect(dropsFor(full, 1)).toBe(SCREEN_DROPS);
    expect(SCREEN_DROPS).toBeGreaterThanOrEqual(500);
    expect(SCREEN_DROPS).toBeLessThanOrEqual(700);
    expect(dropsFor(full, 0)).toBe(0);
    expect(dropsFor(full * 100, 1)).toBe(ALIVE_MAX);
    expect(ALIVE_MAX).toBeLessThan(DROPS_MAX);
  });
});

describe('a drop falls to its landing point and the streak runs into it', () => {
  const d: Drop = { lean: 0, live: true, born: 0, life: 800, x: 80, y: 60, size: 1, speed: 400, run: 300, length: 30, width: 0.4, alpha: 0.5, leanK: 1, roll: 1, landed: false };

  test('it is on its line to the landing point, faint at birth, and its head is on the point at the end of its life', () => {
    const out = newDropNow();
    expect(dropInto(out, d, -1, ZOOM)).toBe(false);
    expect(dropInto(out, { ...d, lean: 1 / 3 }, 799.9, ZOOM)).toBe(true);
    expect(out.x).toBeCloseTo(80, 1);
    expect(out.y).toBeCloseTo(60, 1);
    expect(out.alpha).toBeCloseTo(0.5, 2);
    dropInto(out, { ...d, lean: 1 / 3 }, 400, ZOOM);
    // earlier on the line: up and to the left, the lean's ratio
    expect((80 - out.x) / (60 - out.y)).toBeCloseTo(1 / 3, 3);
    expect(out.y).toBeLessThan(60);
    dropInto(out, { ...d, lean: 1 / 3 }, 40, ZOOM);
    expect(out.alpha).toBeLessThan(0.5);
    // against the wind it leans the other way, and its own lean scales it
    dropInto(out, { ...d, lean: -1 / 3 }, 400, ZOOM);
    expect(out.x).toBeGreaterThan(80);
    const steep = newDropNow();
    const slant = newDropNow();
    dropInto(steep, { ...d, leanK: 0.88, lean: 1 / 3 }, 400, ZOOM);
    dropInto(slant, { ...d, leanK: 1.12, lean: 1 / 3 }, 400, ZOOM);
    expect(80 - slant.x).toBeGreaterThan(80 - steep.x);
  });

  test('the tail runs in: the head stays on the point, the streak shortens to nothing over the tail time, and is gone after it', () => {
    const out = newDropNow();
    dropInto(out, { ...d, lean: 0.3 }, 799, ZOOM);
    expect(out.cut).toBe(1);
    const cuts: number[] = [];
    for (let t = 800; t < 800 + TAIL_MS; t += 5) {
      expect(dropInto(out, { ...d, lean: 0.3 }, t, ZOOM)).toBe(true);
      expect(out.x).toBeCloseTo(80, 6);
      expect(out.y).toBeCloseTo(60, 6);
      cuts.push(out.cut);
    }
    for (let i = 1; i < cuts.length; i++) expect(cuts[i]!).toBeLessThan(cuts[i - 1]!);
    expect(cuts[0]!).toBeLessThanOrEqual(1);
    expect(cuts.at(-1)!).toBeGreaterThan(0);
    expect(cuts.at(-1)!).toBeLessThan(0.1);
    expect(dropInto(out, d, 800 + TAIL_MS, ZOOM)).toBe(false);
  });

  test('rain is the same size against the world at any zoom: the fall is the same in world px, the streak and its speed grow with the screen px of an art px', () => {
    const a = newDropNow();
    const b = newDropNow();
    dropInto(a, { ...d, lean: 0 }, 400, 12);
    dropInto(b, { ...d, lean: 0 }, 400, 24);
    expect(a.y).toBeCloseTo(b.y, 9);
    expect(b.length).toBeCloseTo(a.length * 2, 9);
  });
});

describe('the marks', () => {
  test('a mark lies on the ground kind of its point: 20 sampled marks, none on bare ground, none off the view', () => {
    const f = new RainField(seeded(5), kindAt, () => false);
    run(f, 0, 12000);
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

  test('the marks a second by ground: water and earth hold the classic\'s rate, stone 0.7 of its stone-and-earth rate, grass a sixth of water; the chance is derived from the landing rate', () => {
    const perSecond = (kind: Landing): number => {
      const f = new RainField(seeded(7), () => kind, () => false);
      run(f, 0, 3000);
      const before = f.marksMade;
      const secs = 40;
      run(f, 3000, secs * 1000);
      return (f.marksMade - before) / secs;
    };
    const rates = Object.fromEntries((['ripple', 'ring', 'dimple', 'drop'] as const).map((k) => [k, perSecond(k)])) as Record<Landing, number>;
    for (const k of ['ripple', 'ring', 'dimple', 'drop'] as const) {
      expect(rates[k]).toBeGreaterThan(MARK_RATE[k] * 0.8);
      expect(rates[k]).toBeLessThan(MARK_RATE[k] * 1.2);
      expect(markChance(k)).toBeCloseTo(MARK_RATE[k] / LANDINGS_PER_S, 9);
    }
    expect(rates.drop / rates.ripple).toBeLessThan(0.2);
    // the classic's water rate: 0.5 landings a drop, 140 drops over its view, 300 ms a drop, 1600 landings a second over this screen at 0.105
    expect(MARK_RATE.ripple).toBeGreaterThan(150);
    expect(MARK_RATE.ripple).toBeLessThan(190);
  });

  test('each mark has its own size class, life, start, pixel variant and mirror: no two neighbours alike', () => {
    const f = new RainField(seeded(8), () => 'ripple', () => false);
    run(f, 0, 6000);
    const marks: { size: number; variant: number; flip: boolean; life: number; kind: number; born: number }[] = [];
    const seen = new Set<string>();
    for (let t = 6000; t < 26_000; t += 16) {
      f.step(frame(t));
      for (const m of f.marks) {
        const key = `${m.born}|${m.x}`;
        if (m.live && !seen.has(key)) {
          seen.add(key);
          marks.push({ ...m });
        }
      }
    }
    expect(marks.length).toBeGreaterThan(1000);
    expect(new Set(marks.map((m) => m.size))).toEqual(new Set([0, 1, 2]));
    // big marks are rarer than small ones (size follows the drop's)
    const by = [0, 1, 2].map((s) => marks.filter((m) => m.size === s).length);
    expect(by[0]).toBeGreaterThan(by[2]!);
    expect(new Set(marks.map((m) => m.variant))).toEqual(new Set([0, 1]));
    expect(marks.some((m) => m.flip)).toBe(true);
    expect(marks.some((m) => !m.flip)).toBe(true);
    for (const m of marks) {
      const base = markBase(m.kind, m.size);
      expect(m.life).toBeGreaterThanOrEqual(base * (1 - SPAN_SPREAD) - 1e-9);
      expect(m.life).toBeLessThanOrEqual(base * (1 + SPAN_SPREAD) + 1e-9);
    }
    const water = stats(marks.map((m) => m.life));
    expect(water.min).toBeGreaterThan(470);
    expect(water.max).toBeLessThan(950);
    expect(water.sd).toBeGreaterThan(60);
    expect(PHASE_MS).toBeLessThanOrEqual(40);
  });

  test('a mark begins where its streak ends: at the drop\'s landing time plus at most 40 ms, never before', () => {
    const f = new RainField(seeded(9), () => 'ring', () => false);
    run(f, 0, 3000);
    let checked = 0;
    const before = new Map<number, number>();
    for (let t = 3000; t < 12_000; t += 16) {
      const landing = new Map<number, number>();
      for (const d of f.drops) if (d.live && !d.landed && t + 16 - d.born >= d.life) landing.set(Math.round(d.x * 1000), d.born + d.life);
      f.step(frame(t));
      for (const m of f.marks) {
        const l = landing.get(Math.round(m.x * 1000));
        if (m.live && l !== undefined && !before.has(Math.round(m.x * 1000))) {
          expect(m.born).toBeGreaterThanOrEqual(l - 1e-6);
          expect(m.born).toBeLessThanOrEqual(l + PHASE_MS + 1e-6);
          checked++;
          before.set(Math.round(m.x * 1000), 1);
        }
      }
    }
    expect(checked).toBeGreaterThan(30);
  });

  test('a mark lives its span and then goes', () => {
    const f = new RainField(seeded(8), kindAt, () => false);
    const t = run(f, 0, 3000);
    run(f, t, 6000, { target: 0 });
    // eased out and landed: the last marks have gone too
    expect(f.marks.some((m) => m.live)).toBe(false);
  });
});

describe('a slow frame does not stop the rain', () => {
  test.each([100, 250, 500, 1000])('at one frame in %i ms the drops are still born at the decided rate', (gap) => {
    const f = new RainField(seeded(31), kindAt, () => false);
    run(f, 0, 6000);
    const before = f.dropsBorn;
    let t = 6000;
    const end = t + 60_000;
    for (; t < end; t += gap) f.step(frame(t));
    const perSecond = (f.dropsBorn - before) / 60;
    const f2 = new RainField(seeded(31), kindAt, () => false);
    run(f2, 0, 6000);
    const b2 = f2.dropsBorn;
    run(f2, 6000, 60_000);
    const smooth = (f2.dropsBorn - b2) / 60;
    // some births are held back by the 200 ms limit on a debt of births and by the cap of the pool, never to nothing
    expect(perSecond).toBeGreaterThan(smooth * (gap <= 200 ? 0.8 : 0.1));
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
  });
});

describe('the wind\'s push leans the rain', () => {
  const degrees = (push: number): number => {
    let sum = 0;
    for (let t = 0; t < 600; t += 0.1) sum += leanOf(WIND_NONE[0], gustStrengthAt(0, 0, t, { x: 0.97, y: 0.24, speed: 2.8, k: 1 }), push);
    return (Math.atan(sum / 6000) * 180) / Math.PI;
  };

  test('at 1 it is today\'s lean, about 14 degrees in a light rain and 35 in a storm, the same to the left, upright where the wind turns', () => {
    expect(leanOf(WIND_NONE[0], 0.4, 1)).toBe(leanOf(WIND_NONE[0], 0.4));
    expect(degrees(1.2)).toBeGreaterThan(11);
    expect(degrees(1.2)).toBeLessThan(17);
    expect(degrees(2.5)).toBeGreaterThan(32);
    expect(degrees(2.5)).toBeLessThan(38);
    expect(leanOf(WIND_NONE[0], 0.5, -2.5)).toBeCloseTo(-leanOf(WIND_NONE[0], 0.5, 2.5), 12);
    expect(Math.abs(leanOf(WIND_NONE[0], 0.5, 1e-4))).toBeLessThan(1e-3);
  });

  test('as many drops are alive at every slant', () => {
    const alive = (push: number): number => {
      const f = new RainField(seeded(9), kindAt, () => false);
      run(f, 0, 6000, { push });
      return liveDrops(f).length;
    };
    for (const push of [1.6, 2.5, -2.5]) expect(alive(push)).toBe(alive(1));
  });
});

describe('one wind: the lean reads the gust the grass bends by, at the same frame', () => {
  const wind = { x: 0.97, y: 0.24, speed: 2.8, k: 1 };

  test('the gust strength is the grass\'s own signal: the value leanNow bends a piece by, and the wind\'s sound is heard at', () => {
    for (const t of [0, 1.3, 4.7, 9.9]) {
      expect(gustStrengthAt(300, 200, t, wind)).toBeCloseTo(Math.abs(leanSignalAt(300, 200, t, wind)), 12);
      expect(gustStrengthAt(300, 200, t, wind)).toBeCloseTo(Math.abs(leanSignal({ fx: 300, fy: 200 }, t, wind)), 12);
    }
    expect(gustStrengthAt(300, 200, 5, { ...wind, k: 0 })).toBe(0);
    expect(gustStrengthAt(300, 200, 5, { ...wind, speed: 0 })).toBe(0);
  });

  test('the lean at the valley\'s mean gust is the classic slant, a stronger gust leans further, none in no wind', () => {
    expect(leanOf(WIND_NONE[0], GUST_REF)).toBeCloseTo(BASE_LEAN);
    expect(leanOf(WIND_NONE[0], 0)).toBe(0);
    expect(leanOf(WIND_NONE[0], GUST_REF * 1.2)).toBeGreaterThan(leanOf(WIND_NONE[0], GUST_REF));
    expect(leanOf(WIND_NONE[0], 100)).toBeCloseTo(BASE_LEAN * GUST_MAX);
    expect(leanOf(-WIND_NONE[0], GUST_REF)).toBeCloseTo(-BASE_LEAN);
  });

  test('frame by frame the field\'s lean is the lean of that frame\'s gust (within the rate that holds a jump), so streaks sway as the grass does', () => {
    const f = new RainField(seeded(2), kindAt, () => false);
    let worst = 0;
    for (let t = 0; t < 20_000; t += 16) {
      const g = gustStrengthAt(300, 200, t / 1000, wind);
      f.step(frame(t, { windX: wind.x, gust: g }));
      worst = Math.max(worst, Math.abs(f.lean - leanOf(wind.x, g)));
    }
    // a gust moves the lean by far less than a frame's rate, so the lean is the gust's at every frame
    expect(worst).toBeLessThan(1e-9);
    // and it did swing: the gust is not a constant
    const seen = new Set<number>();
    const g2 = new RainField(seeded(2), kindAt, () => false);
    for (let t = 0; t < 20_000; t += 16) {
      g2.step(frame(t, { windX: wind.x, gust: gustStrengthAt(300, 200, t / 1000, wind) }));
      seen.add(Math.round(g2.lean * 1000));
    }
    expect(seen.size).toBeGreaterThan(20);
  });
});

describe('the rain starts and stops as one: births follow the live level, frame by frame', () => {
  test('no drop is born in a frame whose level is 0, and the first one is born only once the level is above 0', () => {
    const f = new RainField(seeded(3), kindAt, () => false);
    let t = run(f, 0, 2000, { target: 0 });
    expect(f.level).toBe(0);
    expect(f.dropsBorn).toBe(0);
    let firstLevel = -1;
    for (; t < 12_000 && f.dropsBorn === 0; t += 16) {
      f.step(frame(t, { target: 1 }));
      if (f.dropsBorn > 0) firstLevel = f.level;
    }
    expect(firstLevel).toBeGreaterThan(0);
  });

  test('when the strength is told to stop, births stop the frame the level reaches 0 (never a drop born after it), and the level falls steadily to it', () => {
    const f = new RainField(seeded(4), kindAt, () => false);
    let t = run(f, 0, EASE_MS * 2, { target: 1 });
    expect(f.level).toBeCloseTo(1, 3);
    const levels: number[] = [];
    let bornAtZero = -1;
    for (const end = t + EASE_MS * 1.5; t < end; t += 16) {
      f.step(frame(t, { target: 0 }));
      levels.push(f.level);
      if (f.level === 0 && bornAtZero < 0) bornAtZero = f.dropsBorn;
    }
    for (let i = 1; i < levels.length; i++) expect(levels[i]!).toBeLessThanOrEqual(levels[i - 1]!);
    expect(levels.at(-1)).toBe(0);
    expect(bornAtZero).toBeGreaterThan(0);
    run(f, t, 2000, { target: 0 });
    expect(f.dropsBorn).toBe(bornAtZero);
  });
});

describe('a downpour and a step', () => {
  test('a pool asked for all it may hold loses no birth: the count holds near what the view asks for, with no pulses', () => {
    const f = new RainField(seeded(7), () => undefined, () => false);
    let t = run(f, 0, 8000, { more: 9 });
    const counts: number[] = [];
    for (let k = 0; k < 60; k++) {
      t = run(f, t, 160, { more: 9 });
      counts.push(liveDrops(f).length);
    }
    expect(Math.max(...counts)).toBeLessThan(DROPS_MAX);
    expect(Math.min(...counts)).toBeGreaterThan(ALIVE_MAX * 0.85);
  });

  test('a drop comes to rest on the row the ground gives it, and its mark lies there', () => {
    const f = new RainField(seeded(7), () => 'ring', () => false, () => 5);
    run(f, 0, 6000);
    expect(liveDrops(f).length).toBeGreaterThan(0);
    for (const d of liveDrops(f)) expect(d.y).toBe(5);
    const marks = f.marks.filter((m) => m.live);
    expect(marks.length).toBeGreaterThan(0);
    for (const m of marks) expect(m.y).toBe(5);
  });
});

/**
 * The ground wets patch by patch in the rain and dries the same way (the owner, 07.12): one after another, by the rain's strength, never all at once, and the same after a reload.
 */
import { describe, expect, test } from 'vitest';
import params from '../../content/core/params.json';
import {
  BEAT_MS,
  DRY_OUT,
  FAINTEST,
  LOW_CELL,
  PATCHES_PER_TILE,
  PUDDLE_FROM,
  PUDDLE_STEP,
  STRONGEST,
  WET_KIND_OF,
  WET_STEP,
  WetField,
  lowAt,
  patchAt,
  puddleOf,
  runDays,
  weatherAt,
  wetnessOf,
  wholeDay,
  type RainDays,
  type WetKind,
  type WetPatch,
} from '../src/wet-core';
import { airCard, fallsOf } from '../src/air';
import { loadBundle } from '../../tools/test/helpers/world';

const DAY = 1_200_000;
const RUN_DAYS = runDays(DAY);
const BUNDLE = loadBundle();
const CARD = airCard(BUNDLE.map.cards!.find((c) => c.id === BUNDLE.map.card)!);
/** a day's draw, well spread */
const DRAWS = (n: number): number => Math.imul(n + 1, 0x9e3779b1) >>> 0;
/** two spells in one day, a gap between them in which some of the ground pales */
const SPELLS = [{ from: 0, to: 200_000, strength: 1 }, { from: 200_000, to: 320_000, strength: 0.6 }, { from: 600_000, to: 800_000, strength: 1.4 }];
const SEC = 1000;
const SEEDS = [1, 7, 42, 1307, 90210];
/** one screen: 30 x 17 tiles */
const W = 30 * PATCHES_PER_TILE;
const H = 17 * PATCHES_PER_TILE;

/** a rain of `strength` on the days listed, dry on the rest */
const rainOn = (strength: number, ...days: number[]): RainDays => ({ dayMs: DAY, falls: (d) => wholeDay(days.includes(d) ? strength : 0, DAY) });
/** day 1 rains, day 2 is dry */
const ONE = rainOn(1, 1);

const screen = (kind: WetKind | ((x: number, y: number) => WetKind), seed: number, cover = 0): WetPatch[] =>
  Array.from({ length: W * H }, (_, i) => {
    const x = i % W;
    const y = Math.floor(i / W);
    return patchAt(seed, typeof kind === 'string' ? kind : kind(x, y), x, y, cover)!;
  });
const wetAll = (ps: WetPatch[], rain: RainDays, tick: number): number[] => {
  const w = weatherAt(rain, tick);
  return ps.map((p) => wetnessOf(p, w));
};
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
const dark = (v: number[]): boolean[] => v.map((n) => n >= 128);
const share = (v: boolean[]): number => v.filter(Boolean).length / v.length;

/** the first second from `from` at which the screen's mean wetness has passed half, on the way up or down */
function halfTick(ps: WetPatch[], rain: RainDays, from: number, up: boolean): number {
  for (let t = from; t < from + DAY; t += SEC) if (mean(wetAll(ps, rain, t)) >= 127.5 === up) return t;
  throw new Error('never half');
}

/**
 * The runs test (Wald and Wolfowitz) along the rows, or along the columns: how many standard deviations the count of runs of equal patches lies from what a random order of the same
 * darks gives. Rows, clumps and stripes read far below zero; a chequerboard far above.
 */
function runsZ(v: boolean[], byColumn: boolean): number {
  const line = byColumn ? Array.from({ length: W * H }, (_, i) => v[(i % H) * W + Math.floor(i / H)]!) : v;
  const a = line.filter(Boolean).length;
  const b = line.length - a;
  let runs = 1;
  for (let i = 1; i < line.length; i++) if (line[i] !== line[i - 1]) runs++;
  const n = a + b;
  const mu = (2 * a * b) / n + 1;
  return (runs - mu) / Math.sqrt(((mu - 1) * (mu - 2)) / (n - 1));
}

const KINDS = ['stone', 'earth', 'grass', 'sand'] as const;
/** the four kinds in squares of 8 patches; and the same with a few columns of water */
const quarters = (x: number, y: number): WetKind => KINDS[(Math.floor(x / 8) + Math.floor(y / 8)) & 3]!;
const mixed = (x: number, y: number): WetKind => (x % 17 === 0 ? 'water' : quarters(x, y));

describe('one after another', () => {
  test.each(KINDS)('%s: no patch moves more than one step in a second, wetting at the strongest rain and drying', (kind) => {
    const ps = [...screen(kind, 7).slice(0, 700), ...screen(kind, 7, 0.5).slice(0, 100)];
    const rain = rainOn(STRONGEST, 1);
    let last: number[] | undefined;
    let lastPud: number[] | undefined;
    for (let t = DAY - SEC; t <= 2 * DAY + DRY_OUT; t += SEC) {
      const w = weatherAt(rain, t);
      const wet = ps.map((p) => wetnessOf(p, w));
      const pud = ps.map((p) => puddleOf(p, w));
      if (last && lastPud) {
        let most = 0;
        let water = 0;
        for (let i = 0; i < ps.length; i++) {
          most = Math.max(most, Math.abs(wet[i]! - last[i]!));
          water = Math.max(water, Math.abs(pud[i]! - lastPud[i]!));
        }
        expect(most, `at ${t}`).toBeLessThanOrEqual(WET_STEP);
        // the water's edge creeps: a hundredth of its depth in a second at the most
        expect(water, `water at ${t}`).toBeLessThanOrEqual(2 * PUDDLE_STEP);
      }
      last = wet;
      lastPud = pud;
    }
    expect(Math.max(...last!)).toBe(0);
  });

  test.each([...KINDS, 'all four'] as const)('%s: at half-wet and at half-dry 35 to 65 percent of the screen is dark, on five seeds', (kind) => {
    for (const seed of SEEDS) {
      const ps = screen(kind === 'all four' ? quarters : kind, seed);
      for (const at of [halfTick(ps, ONE, DAY, true), halfTick(ps, ONE, 2 * DAY, false)]) {
        const s = share(dark(wetAll(ps, ONE, at)));
        expect(s, `seed ${seed} at ${at}`).toBeGreaterThanOrEqual(0.35);
        expect(s, `seed ${seed} at ${at}`).toBeLessThanOrEqual(0.65);
      }
    }
  });

  test('the dark patches are scattered: the runs test along rows and along columns stays within 3 deviations at half-wet, and at half-dry where no water stands', () => {
    for (const kind of KINDS) {
      for (const seed of SEEDS) {
        // earth in a low spot darkens before the rest, on purpose: a trace of cover leaves the ground as it is and no spot in it
        const ps = screen(kind, seed, kind === 'earth' ? 0.06 : 0);
        const ticks = [halfTick(ps, ONE, DAY, true)];
        // a low spot holds its patches dark together after the rain, on purpose
        if (kind === 'grass' || kind === 'sand') ticks.push(halfTick(ps, ONE, 2 * DAY, false));
        for (const at of ticks) {
          const v = dark(wetAll(ps, ONE, at));
          for (const byColumn of [false, true]) expect(Math.abs(runsZ(v, byColumn)), `${kind} seed ${seed} at ${at}`).toBeLessThan(3);
        }
      }
    }
  });

  test('the runs test sees a pattern: stripes and clumps fail it', () => {
    const rows = Array.from({ length: W * H }, (_, i) => Math.floor(i / W) % 2 === 0);
    const clumps = Array.from({ length: W * H }, (_, i) => (Math.floor((i % W) / 4) + Math.floor(i / W / 4)) % 2 === 0);
    expect(Math.abs(runsZ(rows, false))).toBeGreaterThan(10);
    expect(Math.abs(runsZ(clumps, false))).toBeGreaterThan(10);
  });

  test('it dries in the reverse course and in another order: the first to darken are not the last to pale', () => {
    for (const kind of KINDS) {
      const ps = screen(kind, 42, kind === 'earth' ? 0.06 : 0);
      const darkAt = new Array<number>(ps.length).fill(-1);
      const paleAt = new Array<number>(ps.length).fill(-1);
      for (let t = DAY; t < 2 * DAY; t += SEC) wetAll(ps, ONE, t).forEach((v, i) => v >= 128 && darkAt[i]! < 0 && (darkAt[i] = t));
      let before = Infinity;
      for (let t = 2 * DAY; t < 2 * DAY + DRY_OUT; t += SEC) {
        const v = wetAll(ps, ONE, t);
        const m = mean(v);
        expect(m).toBeLessThanOrEqual(before);
        before = m;
        v.forEach((n, i) => n < 128 && paleAt[i]! < 0 && (paleAt[i] = t));
      }
      expect(Math.min(...darkAt, ...paleAt)).toBeGreaterThan(0);
      // the correlation of the two orders: 1 would be the same order, -1 the exact mirror
      const [md, mp] = [mean(darkAt), mean(paleAt)];
      const dot = (a: number[], ma: number, b: number[], mb: number): number => a.reduce((s, v, i) => s + (v - ma) * (b[i]! - mb), 0);
      const r = dot(darkAt, md, paleAt, mp) / Math.sqrt(dot(darkAt, md, darkAt, md) * dot(paleAt, mp, paleAt, mp));
      expect(Math.abs(r), kind).toBeLessThan(0.15);
    }
  });
});

describe('the rain and the ground', () => {
  test('a stronger rain wets faster, and any rain moves the ground', () => {
    const ps = screen('earth', 1);
    const half = [FAINTEST / 10, 0.7, 1, 1.2, STRONGEST].map((s) => halfTick(ps, rainOn(s, 1), DAY, true));
    expect(half).toEqual([...half].sort((a, b) => b - a));
    expect(new Set(half).size).toBe(half.length);
  });

  test('stone is wet first and dry first; grass, earth and sand come after', () => {
    const wetAt = KINDS.map((k) => halfTick(screen(k, 1), ONE, DAY, true) - DAY);
    const dryAt = KINDS.map((k) => halfTick(screen(k, 1), ONE, 2 * DAY, false) - 2 * DAY);
    expect(Math.min(...wetAt)).toBe(wetAt[0]);
    // the first stones darken within seconds
    expect(mean(wetAll(screen('stone', 1), ONE, DAY + 6 * SEC))).toBeGreaterThan(0);
    // off the low spots, where water holds the stone wet
    const bare = (k: WetKind): WetPatch[] => screen(k, 1).filter((p) => p.low === 0);
    const dryBare = KINDS.map((k) => halfTick(bare(k), ONE, 2 * DAY, false) - 2 * DAY);
    expect(Math.min(...dryBare)).toBe(dryBare[0]);
    expect(dryAt.every((t) => t > 0 && t < DRY_OUT)).toBe(true);
  });

  test('covered ground stays behind open ground, at every second of the rain and after it', () => {
    for (const kind of KINDS) {
      const covers = [0, 0.3, 0.6, 1].map((c) => screen(kind, 7, c).slice(0, 400));
      let behind = 0;
      for (let t = DAY; t < 2 * DAY + DRY_OUT; t += 5 * SEC) {
        const v = covers.map((ps) => wetAll(ps, ONE, t));
        for (let c = 1; c < v.length; c++) {
          expect(v[c]!.every((n, i) => n <= v[c - 1]![i]!), `${kind} cover ${c} at ${t}`).toBe(true);
          if (mean(v[c]!) < mean(v[c - 1]!)) behind++;
        }
      }
      expect(behind).toBeGreaterThan(300);
      // later: closed cover takes at least three times as long to get as wet as it will
      const fullAt = (ps: WetPatch[]): number => {
        const top = mean(wetAll(ps, ONE, 2 * DAY - SEC));
        for (let t = DAY; ; t += SEC) if (mean(wetAll(ps, ONE, t)) >= top / 2) return t - DAY;
      };
      expect(fullAt(covers[3]!)).toBeGreaterThan(3 * fullAt(covers[0]!));
      // and less, not never
      expect(Math.max(...wetAll(covers[3]!, ONE, 2 * DAY - SEC))).toBeGreaterThan(0);
      expect(Math.max(...wetAll(covers[3]!, ONE, 2 * DAY - SEC))).toBeLessThan(128);
    }
  });

  test('the painted land\'s letters each name a kind, and water has no patch', () => {
    expect(WET_KIND_OF).toEqual({ s: 'stone', e: 'earth', g: 'grass', w: 'water' });
    expect(patchAt(1, 'water', 3, 3)).toBeUndefined();
  });
});

describe('puddles', () => {
  const day = (f: (t: number) => void, step = 5 * SEC): void => {
    for (let t = DAY; t < 2 * DAY + DRY_OUT; t += step) f(t);
  };

  test('sand and grass never puddle, and neither does covered ground', () => {
    const wet = rainOn(STRONGEST, 1, 2, 3);
    for (const ps of [screen('sand', 7), screen('grass', 7), screen('stone', 7, 0.5)]) {
      for (let t = DAY; t < 4 * DAY + DRY_OUT; t += 60 * SEC) {
        const w = weatherAt(wet, t);
        expect(ps.every((p) => puddleOf(p, w) === 0)).toBe(true);
      }
    }
  });

  test('water stands only where the ground is full, after a minute and a half of the rain, on part of the screen', () => {
    for (const kind of ['stone', 'earth'] as const) {
      const ps = screen(kind, 7);
      let first = Infinity;
      day((t) => {
        const w = weatherAt(ONE, t);
        for (const p of ps) {
          if (puddleOf(p, w) === 0) continue;
          first = Math.min(first, t);
          expect(wetnessOf(p, w)).toBe(255);
        }
      });
      expect(first - DAY).toBeGreaterThanOrEqual(PUDDLE_FROM);
      expect(first - DAY).toBeLessThan(PUDDLE_FROM + 60 * SEC);
      const wet = share(ps.map((p) => puddleOf(p, weatherAt(ONE, 2 * DAY - SEC)) > 0));
      expect(wet).toBeGreaterThan(0.02);
      expect(wet).toBeLessThan(0.3);
    }
  });

  test('it grows from its middle while it rains and shrinks from its edge after', () => {
    const ps = screen('earth', 7).filter((p) => p.low > 0).sort((a, b) => a.low - b.low);
    let last = 0;
    let most = 0;
    day((t) => {
      const w = weatherAt(ONE, t);
      const pud = ps.map((p) => puddleOf(p, w));
      // at every moment a deeper patch holds at least as much as a shallower one, so the edge fills last and goes first
      for (let i = 1; i < pud.length; i++) expect(pud[i]!).toBeGreaterThanOrEqual(pud[i - 1]!);
      const n = pud.filter((v) => v > 0).length;
      if (t < 2 * DAY) expect(n).toBeGreaterThanOrEqual(last);
      else expect(n).toBeLessThanOrEqual(last);
      last = n;
      most = Math.max(most, n);
    });
    expect(most).toBeGreaterThan(20);
    expect(last).toBe(0);
  });

  test('the ground of a low spot is full before its water comes, whatever its draw', () => {
    for (const kind of ['stone', 'earth'] as const) for (const seed of SEEDS) for (const p of screen(kind, seed)) if (p.low > 0) expect(p.start + p.ramp).toBeLessThanOrEqual(PUDDLE_FROM);
  });

  test('a full puddle takes about six hours of the game\'s day to go, its edge first, and the ground under it pales only then', () => {
    const deep = [...SEEDS.flatMap((s) => screen('stone', s))].reduce((a, p) => (p.low > a.low ? p : a));
    let gone = 0;
    for (let t = 2 * DAY; !gone; t += SEC) {
      const w = weatherAt(ONE, t);
      if (puddleOf(deep, w) === 0) gone = t - 2 * DAY;
      else expect(wetnessOf(deep, w)).toBe(255);
    }
    expect(gone).toBeGreaterThan((5.4 / 24) * DAY);
    expect(gone).toBeLessThanOrEqual((6 / 24) * DAY);
  });

  test('a low spot is a round of patches, seen the same from every patch of it', () => {
    // no spot is cut at the edge of its square: depth never falls by more than a patch's share of the smallest radius between two neighbours
    for (let y = 0; y < 6 * LOW_CELL; y++) for (let x = 0; x < 6 * LOW_CELL; x++) expect(Math.abs(lowAt(7, x, y) - lowAt(7, x + 1, y))).toBeLessThanOrEqual(1 / 1.6 + 1e-9);
  });
});

describe('the same after a reload', () => {
  const coverAt = (x: number): number => (x % 9 === 0 ? 0.7 : 0);
  const rect = { x: -5, y: 3, w: 40, h: 20 };
  const rain: RainDays = { dayMs: DAY, falls: (d) => (d === 4 ? SPELLS : wholeDay([0, 0.7, 1.2, 0, 1, 0, 0][d] ?? 0, DAY)) };

  test('a field walked beat by beat, one that jumped and one made now hold equal values', () => {
    const walked = new WetField(7, rect, mixed, coverAt, rain);
    const jumped = new WetField(7, rect, mixed, coverAt, rain);
    for (let t = DAY - 5 * SEC; t < 6 * DAY; t += BEAT_MS) {
      walked.advance(t);
      if ((t / BEAT_MS) % 331 !== 0) continue;
      jumped.advance(t);
      const made = new WetField(7, rect, mixed, coverAt, rain);
      made.advance(t);
      expect(walked.wetness).toEqual(made.wetness);
      expect(walked.puddle).toEqual(made.puddle);
      expect(jumped.wetness).toEqual(made.wetness);
      expect(jumped.puddle).toEqual(made.puddle);
    }
  });

  test('a clock set back and a sky learnt late are taken', () => {
    let known = false;
    const late: RainDays = { dayMs: DAY, falls: (d) => wholeDay(known && d === 1 ? 1 : 0, DAY) };
    const f = new WetField(7, rect, mixed, coverAt, late);
    expect(f.advance(DAY + 300 * SEC)).toBe(0);
    known = true;
    f.refresh();
    const seen = f.revision;
    const n = f.advance(DAY + 300 * SEC);
    expect(n).toBeGreaterThan(0);
    expect(f.changedSince(seen)).toHaveLength(n);
    f.advance(DAY + 10 * SEC);
    const made = new WetField(7, rect, mixed, coverAt, late);
    made.advance(DAY + 10 * SEC);
    expect(f.wetness).toEqual(made.wetness);
  });

  test('the walk back is bounded, and what lies past the bound changes nothing: a run of the game\'s own rain days read from two starts is one ground', () => {
    let reads = 0;
    weatherAt({ dayMs: DAY, falls: () => (reads++, wholeDay(1, DAY)) }, 1000 * DAY);
    expect(reads).toBeLessThanOrEqual(2 * RUN_DAYS);
    for (let run = 0; run < 12; run++) {
      const falls = (d: number) => (d < 0 ? [] : fallsOf({ word: 'rain', draw: DRAWS(run * 100 + d) }, CARD, DAY));
      // the same last days, once with nothing before them and once with a day of the strongest rain there
      const at = (before: number, tick: number) => weatherAt({ dayMs: DAY, falls: (d) => (d === 1 ? wholeDay(before, DAY) : d === 0 || d > RUN_DAYS ? [] : falls(d)) }, tick);
      for (const kind of KINDS) for (const cover of [0, 0.5, 1]) {
        const ps = screen(kind, 7, cover).slice(0, 200);
        for (const into of [0, 0.25, 0.5, 0.99]) {
          const tick = (RUN_DAYS + into) * DAY;
          const [a, b] = [at(FAINTEST, tick), at(STRONGEST, tick)];
          for (const p of ps) expect([wetnessOf(p, a), puddleOf(p, a)]).toEqual([wetnessOf(p, b), puddleOf(p, b)]);
        }
      }
    }
  });

  test('a dry day empties every patch, at the shortest day the parameters allow', () => {
    const shortest = params.params.day_length_ms.min;
    expect(DRY_OUT).toBeLessThanOrEqual(shortest);
    const w = weatherAt({ dayMs: shortest, falls: (d) => wholeDay(d === 1 ? STRONGEST : 0, shortest) }, 3 * shortest - 1);
    for (const kind of KINDS) for (const p of screen(kind, 7)) expect(wetnessOf(p, w) + puddleOf(p, w)).toBe(0);
  });
});

describe('the same on every machine', () => {
  const { min, max, step } = params.params.day_length_ms;
  const lengths = Array.from({ length: (max - min) / step + 1 }, (_, i) => min + i * step);

  test('at every day length the parameters allow, what fell before a dry day is gone after it, whatever it was, and a machine that never knew it stands on the same ground', () => {
    const ps = [...KINDS.flatMap((k) => screen(k, 7).slice(0, 300)), ...screen('stone', 42).filter((p) => p.low > 0.5)];
    for (const dayMs of lengths) {
      const today = fallsOf({ word: 'rain', draw: DRAWS(3) }, CARD, dayMs);
      const past = (strength: number): RainDays => ({ dayMs, falls: (d) => (d === 3 ? today : d < 2 ? wholeDay(strength, dayMs) : []) });
      // the last tick of the dry day: nothing left
      const late = weatherAt(past(STRONGEST), 3 * dayMs - 1);
      expect(ps.every((p) => wetnessOf(p, late) + puddleOf(p, late) === 0), `${dayMs}`).toBe(true);
      for (const into of [0.1, 0.3, 0.6, 0.95]) {
        const [a, b] = [weatherAt(past(STRONGEST), (3 + into) * dayMs), weatherAt(past(0), (3 + into) * dayMs)];
        for (const p of ps) expect([wetnessOf(p, a), puddleOf(p, a)]).toEqual([wetnessOf(p, b), puddleOf(p, b)]);
      }
    }
  });

  test('and in a run of rain days longer than is read back, what lies past it changes nothing at the shortest day and the longest', () => {
    const ps = KINDS.flatMap((k) => screen(k, 7).slice(0, 200));
    for (const dayMs of [min, max]) for (let run = 0; run < 12; run++) {
      const days = runDays(dayMs);
      const at = (before: number, tick: number) =>
        weatherAt({ dayMs, falls: (d) => (d < 1 || d > days ? [] : d === 1 ? wholeDay(before, dayMs) : fallsOf({ word: 'rain', draw: DRAWS(run * 100 + d) }, CARD, dayMs)) }, tick);
      for (const into of [0, 0.5, 0.99]) {
        const [a, b] = [at(FAINTEST, (days + into) * dayMs), at(STRONGEST, (days + into) * dayMs)];
        for (const p of ps) expect([wetnessOf(p, a), puddleOf(p, a)]).toEqual([wetnessOf(p, b), puddleOf(p, b)]);
      }
    }
  });
});

describe('the rain comes and goes inside its day', () => {
  const day: RainDays = { dayMs: DAY, falls: (d) => (d === 1 ? SPELLS : []) };

  test('the ground pales between two spells, darkens again in the second and is dry after a dry day', () => {
    const ps = screen(quarters, 7);
    const at = (t: number): number => mean(wetAll(ps, day, DAY + t));
    expect(at(320_000)).toBeGreaterThan(200);
    expect(at(590_000)).toBeLessThan(at(330_000) - 60);
    expect(at(800_000)).toBeGreaterThan(at(600_000) + 60);
    expect(at(2 * DAY - SEC)).toBe(0);
  });

  test('water is seen only on ground that is full, through the gap and the second spell too', () => {
    const ps = [...screen('stone', 7), ...screen('earth', 42)].filter((p) => p.low > 0);
    let seen = 0;
    for (let t = DAY; t < 2 * DAY + DRY_OUT; t += SEC) {
      const w = weatherAt(day, t);
      for (const p of ps) {
        if (puddleOf(p, w) === 0) continue;
        seen++;
        expect(wetnessOf(p, w)).toBe(255);
      }
    }
    expect(seen).toBeGreaterThan(1000);
  });

  test('a real rain day costs no more looks than its changes and a few', () => {
    const f = new WetField(7, { x: 0, y: 0, w: W, h: H }, quarters, () => 0, { dayMs: DAY, falls: (d) => (d === 1 ? fallsOf({ word: 'rain', draw: DRAWS(3) }, CARD, DAY) : []) });
    f.advance(DAY - SEC);
    const v0 = f.visits;
    let changes = 0;
    for (let t = DAY; t < 2 * DAY + DRY_OUT; t += 50 / 3) changes += f.advance(t);
    expect(changes).toBeGreaterThan(W * H * 10);
    expect(f.visits - v0).toBeLessThan(changes + 3 * W * H);
  });
});

describe('the cost of one screen (30 x 17 tiles, 2040 patches)', () => {
  test('a patch is worked out about once a change, nothing runs once the ground is full or dry, and a frame between two beats does nothing', () => {
    let reads = 0;
    const f = new WetField(7, { x: 0, y: 0, w: W, h: H }, quarters, () => 0, { dayMs: DAY, falls: (d) => (reads++, ONE.falls(d)) });
    const seen = (from: number, to: number): { visits: number; changes: number; updates: number; busiest: number; reads: number } => {
      const v0 = f.visits;
      reads = 0;
      let [changes, updates, busiest] = [0, 0, 0];
      // 60 frames a second
      for (let t = from; t < to; t += 50 / 3) {
        const v = f.visits;
        const n = f.advance(t);
        changes += n;
        if (f.visits > v) updates++;
        busiest = Math.max(busiest, n);
      }
      return { visits: f.visits - v0, changes, updates, busiest, reads };
    };
    const n = W * H;
    f.advance(DAY - SEC);
    expect(f.visits).toBe(n);
    const wetting = seen(DAY, DAY + 450 * SEC);
    const full = seen(DAY + 450 * SEC, 2 * DAY - SEC);
    const drying = seen(2 * DAY, 2 * DAY + DRY_OUT);
    const dry = seen(2 * DAY + DRY_OUT, 3 * DAY - SEC);
    for (const phase of [wetting, drying]) {
      // 15 steps a patch, and the puddles' own, which are finer
      expect(phase.changes).toBeGreaterThan(n * 14);
      expect(phase.changes).toBeLessThan(n * 27);
      // one look at the start of the day, one a change, and the few that came a beat early
      expect(phase.visits).toBeLessThan(phase.changes + n * 1.2);
      expect(phase.updates).toBeLessThanOrEqual(DRY_OUT / BEAT_MS + 1);
      expect(phase.busiest).toBeLessThan(n / 8);
      // the sky is read at a beat that has a change due, two days of it at most, and never at a frame in between
      expect(phase.reads).toBeLessThanOrEqual(2 * (DRY_OUT / BEAT_MS + 1));
    }
    expect(full).toEqual({ visits: 0, changes: 0, updates: 0, busiest: 0, reads: 0 });
    expect(dry).toEqual({ visits: 0, changes: 0, updates: 0, busiest: 0, reads: 0 });
  });

  test('changedSince names exactly the patches whose value moved since the revision drawn', () => {
    const f = new WetField(7, { x: 0, y: 0, w: W, h: H }, () => 'earth', () => 0, ONE);
    f.advance(DAY + 60 * SEC);
    const before = f.wetness.slice();
    const drawn = f.revision;
    expect(f.changedSince(drawn)).toEqual([]);
    f.advance(DAY + 63 * SEC);
    f.advance(DAY + 66 * SEC);
    const moved = [...before.keys()].filter((i) => before[i] !== f.wetness[i]);
    expect(moved.length).toBeGreaterThan(50);
    expect(f.changedSince(drawn)).toEqual(moved);
    // a drawer made now asks from 0 and gets every wet patch
    expect(f.changedSince(0)).toEqual([...f.wetness.keys()].filter((i) => f.wetness[i]! > 0));
  });
});

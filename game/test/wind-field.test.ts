import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { leanOf } from '../src/rain-core';
import { FIGURE_ART, WIND_DEPTH, WIND_STEP_X, WIND_STEP_Y, WIND_FRONTS, WindDrift, WindField, WindGrid, windSample, windTuning, type WindWeatherAt } from '../src/wind-field';

describe('valley wind', () => {
  const weather = { strength: 1, direction: 0.8, gustiness: 0.5 };

  it('finds the same gust after a jump', () => {
    const field = new WindField();
    const grid = new WindGrid(field);
    const x = 3600, y = 7100;
    field.set(73.25, weather, 0, 0);
    const expected = field.at(x, y, windSample());
    field.set(201, weather, 0, 0);
    grid.build(-400, -800, 1200, 800);
    field.set(73.25, weather, 0, 0);
    grid.build(200, 300, 1400, 600);
    expect(field.at(x, y, windSample())).toEqual(expected);
  });

  it('gives a reader past the view the wind at its rim, and searches no gusts of its own for it', () => {
    const field = new WindField();
    const grid = new WindGrid(field);
    field.set(73.25, weather, 0, 0);
    grid.build(200, 300, 1400, 600);
    field.at = () => { throw new Error('a point of its own'); };
    const far = grid.at(90_000, 450, windSample()), rim = grid.at(grid.left + (grid.width - 1.001) * WIND_STEP_X, 450, windSample());
    expect(far).toEqual(rim);
  });

  it('asks the sky once a slot while the view walks, and a jump of the clock for eighty moments at most', () => {
    const field = new WindField();
    const grid = new WindGrid(field);
    let asked = 0;
    const source: WindWeatherAt = (t, out) => { asked++; Object.assign(out, weather, { direction: 0.8 + t / 5000 }); };
    field.set(9000.2, weather, 0, 0, source, 0);
    grid.build(0, 0, 640, 360);
    expect(asked).toBeLessThanOrEqual(12);
    asked = 0;
    for (let i = 0; i < 60; i++) {
      field.set(9000.2 + i / 60, weather, 0, 0, source, 0);
      grid.build(i * 40, 0, i * 40 + 640, 360);
    }
    expect(asked).toBeLessThanOrEqual(1);
    asked = 0;
    new WindDrift().at(107 * 1200 + 1199.5, weather, source);
    expect(asked).toBeLessThanOrEqual(80);
  });

  it('asks the sky eighty times at most on a jump inside the day too, and goes on from where the drift stood', () => {
    let asked = 0;
    const source: WindWeatherAt = (_t, out) => { asked++; Object.assign(out, weather); };
    const drift = new WindDrift(), whole = new WindDrift();
    drift.at(9000.5, weather, source);
    const x = drift.x;
    asked = 0;
    drift.at(9000.5 + 1199, weather, source);
    expect(asked).toBeLessThanOrEqual(80);
    // the same steady wind counted a second at a time covers the same ground
    whole.at(9000.5, weather, source);
    for (let t = 1; t <= 1199; t++) whole.at(9000.5 + t, weather, source);
    expect(drift.x).toBeGreaterThan(x);
    expect(drift.x).toBeCloseTo(whole.x, 6);
    expect(drift.breath).toBeCloseTo(whole.breath, 6);
  });

  it('matches the direct field at lattice nodes and packs both signed components', () => {
    const field = new WindField();
    const grid = new WindGrid(field);
    const a = windSample(), b = windSample();
    field.set(73.25, { ...weather, strength: 2.5 }, 32, -118);
    grid.build(3700, 5100, 4340, 5460);
    for (let row = 0; row < grid.height - 1; row += 3) {
      for (let col = 0; col < grid.width - 1; col += 3) {
        const x = grid.left + col * WIND_STEP_X, y = grid.top + row * WIND_STEP_Y;
        grid.at(x, y, a);
        field.at(x, y, b);
        expect(a.x).toBeCloseTo(b.x, 5);
        expect(a.y).toBeCloseTo(b.y, 5);
        const offset = 4 * (row * grid.width + col);
        const component = (i: number) => ((grid.rgba[i]! * 256 + grid.rgba[i + 1]! - 32768) / 8192);
        expect(component(offset)).toBeCloseTo(b.x, 3);
        expect(component(offset + 2)).toBeCloseTo(b.y, 3);
      }
    }
  });

  it('holds every place at zero strength', () => {
    const field = new WindField();
    const grid = new WindGrid(field);
    field.set(300, { ...weather, strength: 0 }, 50, 80);
    grid.build(0, 0, 1200, 600);
    expect(grid.at(7, 17, windSample())).toEqual(windSample());
    expect(grid.at(-77, 6000, windSample())).toEqual(windSample());
  });
});

it('keeps regional turns continuous through the circle and a rising storm far from the origin', () => {
  const poses = [
    [70_123, 123_223], [70_294, 123_335], [70_536, 123_421],
  ] as const;
  const travel = new WindDrift();
  const field = new WindField();
  const grid = new WindGrid(field);
  const weather = { strength: 0, direction: 0, gustiness: .5 };
  const at = windSample();
  let measured: number[] = [];
  let previous: number[] = [];
  const run = (frames: number, source: WindWeatherAt) => {
    const max = [0, 0, 0, 0, 0, 0];
    previous = [];
    for (let i = 0; i <= frames; i++) {
      const t = 300 + i / 60;
      source(t, weather);
      travel.at(t, weather, source);
      field.set(t, weather, travel.x, travel.y, source, 0, travel.breath);
      grid.build(70_100, 123_100, 70_750, 123_470);
      measured = [travel.x * FIGURE_ART, travel.y * FIGURE_ART * WIND_DEPTH];
      for (const [x, y] of poses) {
        const sample = grid.at(x, y, at);
        const sideways = sample.x;
        const magnitude = sample.strength;
        const rain = leanOf(sideways);
        field.poseSample(x, y, 28, 9, x, sample);
        measured.push(sample.x, sample.y, sample.strength, sideways, magnitude, rain);
      }
      if (previous.length) for (let k = 0; k < measured.length; k++) {
        // The first two values are drift displacement, the remainder are the
        // blade, sideways sprite force, wind magnitude and rain projections.
        const slot = k < 2 ? 0 : [1, 1, 2, 3, 4, 5][(k - 2) % 6]!;
        max[slot] = Math.max(max[slot]!, Math.abs(measured[k]! - previous[k]!));
      }
      previous = measured;
    }
    return max;
  };
  const steady = [0, Math.PI / 2, Math.PI, Math.PI * 1.5].map(direction => run(3000, (_t, out) => {
    out.strength = 2.5;
    out.direction = direction;
  }));
  const circle = run(360 * 8, (t, out) => {
    out.strength = 2.5;
    out.direction = (t - 300) * Math.PI / 24;
  });
  const storm = run(3000, (t, out) => {
    const f = Math.max(0, Math.min(1, (t - 300) / 50));
    out.strength = .5 + 2 * f;
    out.direction = f * 2 * Math.PI / 3;
  });
  // the wind's side thrown over between two frames, as a turn blended through the wrong half of the circle would
  const thrown = run(600, (t, out) => {
    out.strength = 2.5;
    out.direction = t < 305 ? 0 : Math.PI;
  });
  // each run meets gusts of its own, so its one largest step differs a little from the steady wind's: a fifth is room for that, and a thrown side passes it many times over
  const ROOM = 1.2;
  for (const [i, value] of circle.entries()) {
    const envelope = Math.max(...steady.map(s => s[i]!)) * ROOM;
    expect.soft(value, `turn projection ${i}`).toBeLessThanOrEqual(envelope);
    expect.soft(storm[i]!, `storm projection ${i}`).toBeLessThanOrEqual(envelope);
    if (i === 3 || i === 5) expect.soft(thrown[i]!, `a thrown side, projection ${i}`).toBeGreaterThan(3 * envelope);
  }
});

describe('the everyday fronts', () => {
  const at = windSample();
  const speed = windTuning(1, {} as Parameters<typeof windTuning>[1]).speed;
  /** the field at `t` in a steady wind, the ground having drifted since 0 */
  const blow = (field: WindField, t: number, strength: number, direction: number): void => {
    const v = windTuning(strength, {} as Parameters<typeof windTuning>[1]).speed;
    field.set(t, { strength, direction, gustiness: 0.5 }, v * t * Math.cos(direction), v * t * Math.sin(direction));
  };
  const STRONG = 0.5 * (WIND_FRONTS.rest + WIND_FRONTS.full);

  it('pass over every place as often whichever side the wind blows from, with unlike gaps and rest between', () => {
    const field = new WindField();
    const met: number[] = [];
    for (let k = 0; k < 8; k++) {
      let n = 0, rest = 0, all = 0;
      const gaps: number[] = [];
      for (const [x, y] of [[700, 900], [2100, 400], [1500, 1700]] as const) {
        let was = true, last = 0;
        for (let t = 0; t < 300; t += 0.05) {
          blow(field, t, 1, k * Math.PI / 4);
          const v = field.at(x, y, at).strength;
          if (v > STRONG && !was) { n++; if (last) gaps.push(t - last); last = t; }
          was = v > STRONG;
          if (v < WIND_FRONTS.rest + 0.07) rest++;
          all++;
        }
      }
      met.push(n / 15);
      expect(rest / all).toBeGreaterThan(0.3);
      gaps.sort((a, b) => a - b);
      const usual = WIND_FRONTS.apart / speed;
      expect(gaps[Math.floor(0.9 * gaps.length)]! - gaps[Math.floor(0.1 * gaps.length)]!).toBeGreaterThan(0.2 * usual);
    }
    expect(Math.max(...met) / Math.min(...met)).toBeLessThan(1.1);
  });

  it('stand two to four in a row over a view, each long across the wind', () => {
    const field = new WindField();
    blow(field, 500, 1, WIND_FRONTS.slant);
    const bend = (x: number, y: number): number => field.at(900 + x * FIGURE_ART, 700 + y * FIGURE_ART * WIND_DEPTH, at).strength;
    for (let y = 0; y < 14; y += 0.5) {
      const r = Array.from({ length: 168 }, (_, i) => bend(i / 10, y) > STRONG);
      const fronts = r.filter((v, i) => v && !r[i - 1]).length;
      expect(fronts).toBeGreaterThanOrEqual(2);
      expect(fronts).toBeLessThanOrEqual(4);
    }
    // the line of one, followed from the top of the view to its foot, is never broken
    let x = Array.from({ length: 200 }, (_, i) => i / 20).reduce((a, b) => (bend(b, 0) > bend(a, 0) + 1e-9 ? b : a));
    for (let y = 0; y < 14; y += 0.1) {
      x = Array.from({ length: 21 }, (_, i) => x + (i - 10) / 20).reduce((a, b) => (bend(b, y) > bend(a, y) ? b : a));
      expect(bend(x, y)).toBeGreaterThan(0.95 * WIND_FRONTS.full);
    }
  });

  it('are the same in a point and in the grid at every share of the gusts, on a bearing and between two', () => {
    const field = new WindField(), grid = new WindGrid(field), b = windSample();
    for (const strength of [0.3, 1, 1.3, 1.6, 1.8]) for (const direction of [WIND_FRONTS.slant, WIND_FRONTS.slant + Math.PI / 8, -2]) {
      blow(field, 73.25, strength, direction);
      grid.build(3700, 5100, 4340, 5460);
      for (let row = 0; row < grid.height - 1; row += 3) for (let col = 0; col < grid.width - 1; col += 3) {
        const x = grid.left + col * WIND_STEP_X, y = grid.top + row * WIND_STEP_Y;
        grid.at(x, y, b);
        field.at(x, y, at);
        expect(b.x).toBeCloseTo(at.x, 5);
        expect(b.y).toBeCloseTo(at.y, 5);
      }
    }
  });

  it('give way to the gusts without a jump as the wind rises, and are gone in a gale', () => {
    const run = (strengthAt: (t: number) => number): number => {
      const field = new WindField(), travel = new WindDrift(), w = { strength: 0, direction: 0, gustiness: 0 };
      const source: WindWeatherAt = (t, out) => { Object.assign(out, { strength: strengthAt(t), direction: 0.24, gustiness: 0.5 }); };
      const past: number[] = [];
      let most = 0;
      for (let k = 0; k <= 40 * 60; k++) {
        const t = 200 + k / 60;
        source(t, w);
        travel.at(t, w, source);
        field.set(t, w, travel.x, travel.y, source);
        for (let i = 0; i < 24; i++) {
          const v = field.at(1000 + i * 53, 800 + (i % 7) * 31, at).strength;
          if (k) most = Math.max(most, Math.abs(v - past[i]!));
          past[i] = v;
        }
      }
      return most;
    };
    // over forty seconds from an everyday wind to a gale no frame moves a place more than a steady gale's own frames do
    expect(run((t) => 1 + 0.8 * Math.max(0, Math.min(1, (t - 200) / 40)))).toBeLessThanOrEqual(1.1 * run(() => 1.8));
    // and a gale has nothing of the fronts: its gusts alone are what the field gives
    const gale = windTuning(1.8, {} as Parameters<typeof windTuning>[1]).lean;
    expect(gale).toBeGreaterThan(WIND_FRONTS.gale[1]);
  });

  it('turn with the weather without a jump', () => {
    const field = new WindField();
    let was: number | undefined;
    // the wind goes right round in four minutes, over ground far from the land's corner
    for (let i = 0; i <= 240 * 60; i++) {
      const t = i / 60;
      field.set(t, { strength: 1, direction: t * Math.PI / 120, gustiness: 0.5 }, 0, 0);
      const v = field.at(70_123, 123_223, at).strength;
      if (was !== undefined) expect(Math.abs(v - was)).toBeLessThan(0.02);
      was = v;
    }
  });
});

it('opens an old save by counting a day of weather at most', () => {
  let reads = 0;
  const source: WindWeatherAt = (_t, out) => {
    reads++;
    Object.assign(out, { strength: 1, direction: 0, gustiness: .3 });
  };
  const travel = new WindDrift();
  const weather = { strength: 1, direction: 0, gustiness: .3 };
  travel.at(100 * 1200 + 700.5, weather, source);
  expect(reads).toBeLessThanOrEqual(1201);
  const at = travel.x;
  // a frame later it has gone a little further; a week away begins again and counts no more than a day
  travel.at(100 * 1200 + 700.6, weather, source);
  expect(travel.x - at).toBeCloseTo(travel.x / 7006, 3);
  reads = 0;
  travel.at(107 * 1200 + 30, weather, source);
  expect(reads).toBeLessThanOrEqual(1201);
});

it('keeps the old fixed direction out of the valley runtime', () => {
  const src = new URL('../src/', import.meta.url);
  const ownSide = /\b(?:DEFAULT_WIND|WIND_NONE)\b|(?<![\d.])0?\.97\s*,\s*0?\.24(?!\d)/;
  const allowed = new Set(['wind.ts', 'wind-field.ts']);
  const paths = readdirSync(src, { recursive: true }).flatMap(file => {
    const name = file.toString();
    return /\.[cm]?[jt]sx?$/.test(name) && !allowed.has(name) && !name.startsWith('generated/') && ownSide.test(readFileSync(new URL(name, src), 'utf8'))
      ? [name] : [];
  });
  expect(paths).toEqual([]);
});

import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { leanOf } from '../src/rain-core';
import { FIGURE_ART, WIND_DEPTH, WIND_STEP_X, WIND_STEP_Y, WindDrift, WindField, WindGrid, windSample, type WindWeatherAt } from '../src/wind-field';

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

import { describe, expect, it } from 'vitest';
import { newFireSmoke, SMOKE_FULL, stepFireSmoke } from '../src/fire-smoke';
import { seeded } from '../src/flicker';
import { WindDrift, WindField, WindGrid, windAtHeight, windSample } from '../src/wind-field';
import { caseFrames, firePicture, FRAME, mean, overTheTip, plumeOver, sampleSmoke, smokeCases, smokeProfile, weatherPictures, worstPlume } from './fire-smoke-cases';

describe('a plume in flight', () => {
  it.each([-1, 1])('takes a travelling gust on side %i from the foot upward without an elbow or hook', side => {
    const smoke = newFireSmoke(seeded(5), true);
    const baseline = newFireSmoke(seeded(5), true);
    let low = Infinity, high = Infinity;
    for (let i = 0; i < 360; i++) {
      const time = i * 1000 / 60;
      smoke.lean = time < 3000 ? 0 : 1.65 * side;
      stepFireSmoke(smoke, time, SMOKE_FULL);
      stepFireSmoke(baseline, time, SMOKE_FULL);
      for (let j = 1; j < smoke.nodeCount; j++) {
        const last = smoke.nodes[j - 1]!, node = smoke.nodes[j]!;
        const up = last.y - node.y, slope = (node.x - last.x) / up;
        expect(up).toBeGreaterThan(0);
        expect(Math.abs(slope)).toBeLessThanOrEqual(3.10001);
        const length = Math.hypot(node.x - last.x, up);
        expect(node.distance - last.distance).toBeCloseTo(length, 7);
        expect(Math.abs(node.width - last.width)).toBeLessThanOrEqual(0.19 * length + 0.00001);
        expect(Math.abs(node.ink - last.ink)).toBeLessThanOrEqual(0.22 * length + 0.00001);
        const edgeX = node.nx * node.width - last.nx * last.width;
        const edgeY = node.ny * node.width - last.ny * last.width;
        for (const sign of [-1, 1]) {
          const dx = node.x - last.x + sign * edgeX, dy = -up + sign * edgeY;
          expect(last.ny * dx - last.nx * dy).toBeGreaterThan(0);
          expect(node.ny * dx - node.nx * dy).toBeGreaterThan(0);
        }
      }
      const change = (i: number) => side * (smoke.nodes[i]!.x - baseline.nodes[i]!.x);
      if (change(5) > 0.25) low = Math.min(low, time);
      if (change(15) > 2.5) high = Math.min(high, time);
    }
    expect(low).toBeGreaterThan(3000);
    expect(high - low).toBeGreaterThanOrEqual(500);
    expect(high).toBeLessThan(5600);
  });

  it('slows by the crown, spreads, and leans from the foot in sustained wind', () => {
    for (const lean of [0, 1.65]) {
      const smoke = newFireSmoke(seeded(5), true);
      smoke.lean = lean;
      stepFireSmoke(smoke, 1000, SMOKE_FULL);
      const a = smoke.nodes[0]!, b = smoke.nodes[1]!, c = smoke.nodes[15]!, d = smoke.nodes[16]!;
      expect.soft(((c.y - d.y) / (d.age - c.age)) / ((a.y - b.y) / b.age)).toBeLessThanOrEqual(0.60);
      expect(d.width).toBeGreaterThan(1.5 * a.width);
      if (lean) {
        expect(a.ny).toBeGreaterThan(0.3);
        expect(d.x - a.x).toBeGreaterThan(a.y - d.y);
      }
    }
  });

  it('keeps the smoke over an abruptly moving attached tip at 60 and 120 Hz', () => {
    const runs = [60, 120].map(hz => {
      const smoke = newFireSmoke(seeded(19), true), picture = firePicture();
      const roots: { x: number; y: number }[] = [];
      for (let frame = 0; frame < hz * 6; frame++) {
        const time = frame * 1000 / hz;
        const jump = Math.floor(time / 360) % 2 ? 1 : 0;
        const tall = 5.8 + jump * 1.5 + Math.sin(time / 110) * 0.24;
        const tip = -tall, x = 0.7 * jump + Math.sin(time / 210) * 0.2;
        Object.assign(smoke, { x, y: tip + 0.24 * tall, tipRise: 0.24 * tall, seenTall: tall });
        stepFireSmoke(smoke, time, SMOKE_FULL);
        expect(smoke.rootY - tip).toBeGreaterThanOrEqual(0.12 * tall - 0.000001);
        expect(smoke.rootY - tip).toBeLessThanOrEqual(tall / 3 + 0.000001);
        if (frame % (hz / 60) !== 0) continue;
        const seen = sampleSmoke(smoke, picture);
        expect(seen.gap).toBeLessThanOrEqual(2);
        roots.push({ x: smoke.rootX, y: smoke.rootY });
      }
      return roots;
    });
    const errors = runs[0]!.map((r, i) => (r.x - runs[1]![i]!.x) ** 2 + (r.y - runs[1]![i]!.y) ** 2);
    expect(Math.sqrt(mean(errors))).toBeLessThan(0.1);
  });
});

it('changes the picture with daylight, gusts, mist, storm and a fed log', () => {
  const [night, noon, gust, mist, storm, feed] = weatherPictures();
  expect.soft(night!.spread).toBeLessThanOrEqual(gust!.spread / 2);
  expect.soft(night!.grey).toBeLessThan(noon!.grey);
  expect.soft(gust!.lean).toBeGreaterThan(noon!.lean);
  expect.soft(mist!.ink).toBeGreaterThan(noon!.ink);
  expect.soft(storm!.reach).toBeLessThan(gust!.reach);
  expect.soft(storm!.ink).toBeLessThan(gust!.ink);
  expect.soft(feed!.ink).toBeGreaterThan(noon!.ink);
  expect(feed!.grey).toBeLessThan(noon!.grey);
});

it('keeps the summed picture ink continuous through a dry-to-storm jump', () => {
  const picture = firePicture();
  for (let seed = 1; seed <= 60; seed++) {
    const smoke = newFireSmoke(seeded(seed));
    let peak = 0, jump = 0, last = 0, at = 0;
    for (let i = 0; i <= 90; i++) {
      smoke.air = smokeCases[i < 45 ? 1 : 4]!.air;
      smoke.lean = i < 45 ? 0.3 : 2.25;
      smoke.rain = smoke.air.rain;
      stepFireSmoke(smoke, i * FRAME, SMOKE_FULL);
      const { ink } = sampleSmoke(smoke, picture);
      peak = Math.max(peak, ink);
      if (i > 0 && Math.abs(ink - last) > jump) {
        jump = Math.abs(ink - last);
        at = i;
      }
      last = ink;
    }
    expect(jump / peak, `seed ${seed} at frame ${at}`).toBeLessThanOrEqual(0.08);
  }
}, 30_000);

it('shows less smoke just above a hot flame and more when it sinks', () => {
  const picture = firePicture(), hot: number[] = [], sinking: number[] = [];
  caseFrames(1, 19, (smoke, frame) => {
    if (frame < 90) return;
    const ink = sampleSmoke(smoke, picture).bands[0]!;
    if (smoke.sink > 0.4) sinking.push(ink);
    if (smoke.flame > 0.65) hot.push(ink);
  }, 1800, 1, true);
  expect(mean(sinking) / mean(hot)).toBeGreaterThanOrEqual(1.5);
});

describe('the column fits the flame that is seen', () => {
  it.each([['calm', {}], ['storm wind', { wind: 1.3 }], ['rain', { rain: 0.92 }]] as const)('grows and shrinks with its wood, %s', (name, weather) => {
    const small = plumeOver(0.5, weather), one = plumeOver(1, weather), big = plumeOver(3, weather);
    console.info(name, { small, one, big });
    for (const key of ['tall', 'girth', 'ink'] as const) {
      expect.soft(one[key] / small[key], `${key}, half a log to one`).toBeGreaterThanOrEqual(1.25);
      expect.soft(big[key] / one[key], `${key}, one log to three`).toBeGreaterThanOrEqual(1.25);
    }
  });

  it('is small over a flame the rain beats down, and see-through', () => {
    for (const fuel of [0.5, 1, 3]) {
      const dry = plumeOver(fuel), wet = plumeOver(fuel, { rain: 0.92 });
      expect.soft(wet.tall / dry.tall).toBeLessThanOrEqual(0.7);
      expect.soft(wet.ink / dry.ink).toBeLessThanOrEqual(0.8);
      expect.soft(wet.alpha).toBeLessThanOrEqual(0.4);
    }
  });

  it('shrinks and grows on one fire as its flame does, with no jump', () => {
    const smoke = newFireSmoke(seeded(5)), picture = firePicture();
    smoke.air = smokeCases[1]!.air;
    const inks: number[] = [];
    for (let frame = 0; frame < 900; frame++) {
      const small = frame >= 300 && frame < 600;
      [smoke.seenTall, smoke.seenWide] = small ? [2.5, 3.5] : [8, 8];
      stepFireSmoke(smoke, frame * FRAME, SMOKE_FULL);
      inks.push(sampleSmoke(smoke, picture).ink);
    }
    const before = mean(inks.slice(150, 300)), least = mean(inks.slice(480, 600)), after = mean(inks.slice(780, 900));
    expect(least).toBeLessThan(before / 3);
    expect(after).toBeGreaterThan(least * 3);
    expect(Math.max(...inks.slice(1).map((n, i) => Math.abs(n - inks[i]!))) / Math.max(...inks)).toBeLessThanOrEqual(0.08);
  });

  it.each([
    ['calm', { wind: 0.3, gustiness: 0.35, rain: 0, storm: 0 }],
    ['dry storm wind', { wind: 1.5, gustiness: 0.62, rain: 0.05, storm: 0.9 }],
    ['rain', { wind: 2.25, gustiness: 0.78, rain: 0.92, storm: 0.9 }],
  ] as const)('is never a solid cloud at its worst moment of a minute, %s', (name, weather) => {
    for (const fuel of [0.5, 1, 3]) {
      const seen = worstPlume(fuel, weather);
      console.info(name, fuel, seen);
      expect.soft(seen.densest, `${name}, ${fuel} logs, densest`).toBeLessThanOrEqual(weather.rain > 0.5 ? 0.5 : 0.62);
      expect.soft(seen.beside, `${name}, ${fuel} logs, thickness on the flame's width`).toBeLessThanOrEqual(1.9);
      if (fuel <= 1) expect.soft(seen.thick, `${name}, ${fuel} logs, thickness`).toBeLessThanOrEqual(45);
    }
  }, 60_000);

  it.each([
    ['calm', { wind: 0.3, gustiness: 0.35, rain: 0, storm: 0, direction: 0 }],
    ['the filmed wind', { wind: 1.53, gustiness: 0.88, rain: 0.05, storm: 0.9, direction: 0.965 }],
    ['the filmed rain', { wind: 2.25, gustiness: 0.88, rain: 0.92, storm: 0.9, direction: 0.965 }],
  ] as const)('stands over the attached tip of the flame, %s', (name, weather) => {
    for (const fuel of [0.5, 1, 3]) {
      const { aside, share, gap, reach } = overTheTip(fuel, weather);
      expect.soft(aside, `${name}, ${fuel} logs, its foot from the tip, on the flame's width`).toBeLessThanOrEqual(0.5);
      expect.soft(share, `${name}, ${fuel} logs, its share in the first flame height`).toBeGreaterThanOrEqual(0.3);
      expect.soft(gap, `${name}, ${fuel} logs, empty rows over the tip`).toBeLessThanOrEqual(weather.wind < 1 ? 4 : 12);
      expect.soft(reach, `${name}, ${fuel} logs, visible rise`).toBeGreaterThanOrEqual(6);
    }
  }, 60_000);
});

it('lets the lower smoke follow a turn while the high smoke holds its own course', () => {
  const make = () => Object.assign(newFireSmoke(seeded(5), true), { tipRise: 2, windAtHeight: () => 0 });
  const still = make(), turning = make();
  for (let time = 0; time <= 3000; time += FRAME) {
    stepFireSmoke(still, time, SMOKE_FULL);
    stepFireSmoke(turning, time, SMOKE_FULL);
  }
  turning.lean = 2;
  turning.x = 2;
  stepFireSmoke(still, 3000 + FRAME, SMOKE_FULL);
  stepFireSmoke(turning, 3000 + FRAME, SMOKE_FULL);
  expect(Math.abs(turning.nodes[0]!.x - still.nodes[0]!.x)).toBeGreaterThan(0.1);
  for (let i = 1; i < still.nodeCount; i++) {
    const node = still.nodes[i]!;
    if (still.rootY - node.y <= 7) continue;
    expect(Math.abs(turning.nodes[i]!.x - node.x)).toBeLessThan(0.025);
  }
});

it('makes a fed root thicker than a dying fire in still air, and a steady fire thinnest', () => {
  const fed = smokeProfile('fed'), dying = smokeProfile('dying'), steady = smokeProfile('steady');
  console.info({ fed: fed.root, dying: dying.root, steady: steady.root, peaks: [fed.densest, dying.densest, steady.densest] });
  for (const measure of [(p: typeof fed) => p.root, (p: typeof fed) => p.bands[p.peak]!, (p: typeof fed) => p.densest]) {
    expect.soft(measure(fed)).toBeGreaterThan(measure(dying));
    expect.soft(measure(dying)).toBeGreaterThan(measure(steady));
  }
  expect.soft(fed.densest).toBeLessThanOrEqual(0.78);
  expect.soft(dying.densest).toBeLessThanOrEqual(0.78);
  expect.soft(steady.densest).toBeLessThanOrEqual(0.62);
  expect(smokeProfile('rain').densest).toBeLessThanOrEqual(0.5);
});

it.each(['fed', 'dying', 'steady', 'wind', 'storm', 'rain', 'mist'] as const)('thins up the column and dissolves before the end, %s', condition => {
  const { bands, peak, bandHeight, height } = smokeProfile(condition, condition === 'rain' ? 4 : 8);
  const midpoint = Math.ceil(height / (2 * bandHeight));
  const total = bands.reduce((sum, band) => sum + band, 0);
  expect.soft(bands.slice(0, midpoint).reduce((sum, band) => sum + band, 0)).toBeGreaterThan(0.57 * total);
  // The broad and fine folds can trade mass between adjacent rows. The upper
  // profile has to fall on average and dissolve all the way into empty air.
  expect.soft(mean(bands.slice(peak + 1))).toBeLessThan(bands[peak]!);
  expect.soft(mean(bands.slice(-4))).toBeLessThan(0.25 * bands[peak]!);
  expect(bands.at(-1)).toBe(0);
});

it('feels a travelling gust at 10, 30 and 50 art px in order', () => {
  const field = new WindField(), grid = new WindGrid(field), drift = new WindDrift(), out = windSample();
  const weather = { strength: 1.35, gustiness: 0.8, direction: 0 };
  const heights = [0, 10, 30, 50];
  const traces = heights.map(() => [] as number[]);
  for (let i = 0; i < 200; i++) {
    const time = 5 + i / 40;
    drift.at(time, weather);
    field.set(time, weather, drift.x, drift.y, undefined, 0, drift.breath);
    grid.build(1390, 860, 1770, 930);
    for (const [j, height] of heights.entries()) traces[j]!.push(windAtHeight(grid, 1536, 896, height, 0, out));
  }
  const peaks = traces.map(trace => trace.indexOf(Math.max(...trace)));
  console.info({ gustPeaks: peaks.map(i => 5 + i / 40) });
  for (let i = 1; i < peaks.length; i++) expect(peaks[i]!).toBeGreaterThan(peaks[i - 1]!);
});

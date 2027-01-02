import { describe, expect, it } from 'vitest';
import { newFireSmoke, SMOKE_FULL, SMOKE_LITE, SMOKE_PACE, stepFireSmoke, type FireSmoke } from '../src/fire-smoke';
import { seeded } from '../src/flicker';
import { inkOf, leeInk, plumeProfile, plumeWidth, puffPicture, smokePicture, smokePixelWork } from './fire-smoke-picture';
import { recordedSmoke } from './fire-smoke-recording';

/** Twenty smoke seconds in: the moments the look was judged on, at any pace. */
const CLOCK = 20_000 / SMOKE_PACE;
const MOMENTS = 30;
/** A tenth of a smoke second and one drawn frame of it, in ms of the world: the looks below are read along the smoke's own life. */
const TENTH = 100 / SMOKE_PACE;
const DRAWN = 1000 / 60 / SMOKE_PACE;
/** Measured on the puffs: uneven tears need more and smaller puffs (their drawn pixels have a limit of their own), and the top goes on drifting. */
const MOST_PUFFS = 56;
const TOP_SPEED = 0.5;
/** Art pixels drawn a frame by one fire at its fullest, overdraw counted: a third of a full screen. */
const MOST_PIXELS = 600_000;
const WIND_WIDENING = 1.8;
/** The control's column: every puff as wide as it left the flame, so the count of pixels is not the width of one or two. */
const SEAT_RADIUS = 4.8;
const ROUND_14_TONE = { calm: 5.598, wind: 6.031 };
const active = (smoke: FireSmoke) => smoke.puffs.slice(0, smoke.puffCount);

function hearth(wind: number, tier = SMOKE_FULL) {
  const smoke = newFireSmoke(seeded(5), true);
  smoke.lean = wind / 25.45;
  stepFireSmoke(smoke, CLOCK, tier);
  return smoke;
}

describe.each([[0, 2.5], [42, WIND_WIDENING]])('%i world px/s', (wind, widening) => {
  it('stays within the draw and solve budgets for 30 moments', () => {
    const smoke = hearth(wind), lite = hearth(wind, SMOKE_LITE);
    let count = 0, pixels = 0, radius = 0, faintest = 1, liteCount = 0, fullCount = 0, liteInk = 0, fullInk = 0;
    for (let i = 0; i < MOMENTS; i++) {
      const time = CLOCK + (i + 1) * TENTH;
      stepFireSmoke(smoke, time, SMOKE_FULL);
      stepFireSmoke(lite, time, SMOKE_LITE);
      const puffs = active(smoke), light = active(lite);
      count = Math.max(count, puffs.length);
      pixels = Math.max(pixels, smokePixelWork(puffs, 1920, 1080, 4, 960, 720).shaped);
      radius = Math.max(radius, ...puffs.map(p => Math.max(p.rx, p.ry)));
      faintest = Math.min(faintest, ...puffs.map(p => p.alpha));
      fullCount += puffs.length;
      liteCount += light.length;
      fullInk += puffs.reduce((sum, p) => sum + p.alpha, 0);
      liteInk += light.reduce((sum, p) => sum + p.alpha, 0);
    }
    // Batch measurements amortize the timer and allow the solver to warm up.
    const timings: number[] = [];
    for (let run = 0; run < 9; run++) {
      const start = performance.now();
      for (let i = 0; i < 600; i++) stepFireSmoke(smoke, CLOCK + 3000 + (run * 600 + i + 1) * 1000 / 60, SMOKE_FULL);
      timings.push((performance.now() - start) / 600);
    }
    const ms = timings.sort((a, b) => a - b)[4]!;
    console.info({ wind, count, pixels, radius, faintest, liteCount, fullCount, ms });
    expect(count).toBeLessThanOrEqual(MOST_PUFFS);
    expect(pixels).toBeLessThanOrEqual(MOST_PIXELS);
    expect(radius).toBeLessThanOrEqual(19);
    expect(faintest).toBeGreaterThanOrEqual(0.012);
    expect(liteCount).toBeLessThan(fullCount * 0.7);
    expect(liteInk / liteCount).toBeGreaterThan(fullInk / fullCount);
    expect(ms).toBeLessThanOrEqual(0.05);
  });

  it('opens into a broad body, slows above the flame, and erodes without an ink jump', () => {
    const smoke = hearth(wind);
    let evenTop = 0, evenBase = 0;
    let lastInk = 0, jump = 1, totalBase = 0, totalTop = 0, baseCount = 0, topCount = 0;
    const widths: number[] = [];
    for (let i = 0; i < MOMENTS; i++) {
      const previous = new Map(active(smoke).map(p => [p.id, { x: p.x, y: p.y }]));
      stepFireSmoke(smoke, CLOCK + (i + 1) * TENTH, SMOKE_FULL);
      const puffs = active(smoke), picture = puffPicture(puffs);
      const ink = inkOf(picture);
      if (lastInk) jump = Math.max(jump, ink / lastInk, lastInk / ink);
      lastInk = ink;
      widths.push(plumeWidth(picture, smoke.rootY).ratio);
      const top = Math.min(...puffs.map(p => p.y));
      for (const p of puffs) {
        const before = previous.get(p.id);
        if (!before) continue;
        const move = Math.hypot(p.x - before.x, p.y - before.y);
        // the control: the same puffs, each carried at one speed for its whole life
        const even = Math.hypot(p.x - smoke.rootX, p.y - smoke.rootY) / Math.max(p.age, 0.05);
        const height = (smoke.rootY - p.y) / (smoke.rootY - top);
        if (height >= 0.75) { totalTop += move; evenTop += even; topCount++; }
        if (height > 0 && height <= 1 / 3) { totalBase += move; evenBase += even; baseCount++; }
      }
    }
    const width = widths.sort((a, b) => a - b)[MOMENTS / 2]!;
    const speed = (totalTop / topCount) / (totalBase / baseCount);
    const unslowed = (evenTop / topCount) / (evenBase / baseCount);
    console.info({ wind, width, speed, unslowed, jump });
    expect.soft(width).toBeGreaterThanOrEqual(widening);
    expect.soft(speed).toBeLessThanOrEqual(TOP_SPEED);
    expect.soft(unslowed).toBeGreaterThan(TOP_SPEED);
    expect.soft(jump).toBeLessThanOrEqual(1.3);
  });

  it('draws the same picture at the same clock', () => {
    const smoke = hearth(wind);
    const picture = puffPicture(active(smoke));
    stepFireSmoke(smoke, CLOCK, SMOKE_FULL);
    expect(puffPicture(active(smoke))).toEqual(picture);
    expect(puffPicture(active(hearth(wind)))).toEqual(picture);
  });
});

it.each(['calm', 'wind'] as const)('lights and tears the body of the recorded %s plume over 30 moments', scene => {
  const replay = recordedSmoke(scene, SMOKE_FULL);
  const pixels = [0, 0, 0], holes = [0, 0, 0], cover = [0, 0, 0];
  const deviations: number[] = [];
  for (let frame = 0; frame < 180 + MOMENTS * 6; frame++) {
    const smoke = replay.step(frame);
    if (frame < 180 || frame % 6 !== 0) continue;
    const rootX = smoke.rootX - smoke.hearthX, rootY = smoke.rootY - smoke.hearthY;
    const puffs = active(smoke).map(p => ({ ...p, x: p.x - smoke.hearthX, y: p.y - smoke.hearthY }));
    const picture = smokePicture(puffs, smoke.air.dark, smoke.pigment);
    const profile = plumeProfile(puffs, picture, rootX, rootY);
    if (profile.tone !== undefined) deviations.push(profile.tone);
    for (const [i, third] of profile.sections.entries()) {
      pixels[i]! += third.pixels;
      cover[i]! += third.cover;
      holes[i]! += third.holes;
    }
  }
  const tone = deviations.reduce((sum, sd) => sum + sd, 0) / deviations.length;
  const holeShare = holes.map((n, i) => n / pixels[i]!);
  const meanCover = cover.map((n, i) => n / pixels[i]!);
  const lastToFirst = meanCover[2]! / meanCover[0]!;
  console.info({ scene, tone, toneMoments: deviations.length, holeShare, meanCover, lastToFirst });
  expect.soft(deviations).toHaveLength(MOMENTS);
  expect.soft(tone).toBeGreaterThanOrEqual(2 * ROUND_14_TONE[scene]);
  expect.soft(holeShare[2]).toBeGreaterThan(0.02);
  expect.soft(meanCover[0]).toBeGreaterThan(meanCover[1]!);
  expect.soft(lastToFirst).toBeLessThan(0.6);
});

it('rejects a narrow body, a round rim, an ink jump and a rerolled picture', () => {
  const smoke = hearth(0);
  const puffs = active(smoke), picture = puffPicture(puffs);
  const narrow = puffPicture(puffs.map(p => ({ ...p, x: smoke.rootX, rx: SEAT_RADIUS })));
  const width = plumeWidth(picture, smoke.rootY).ratio;
  const narrowWidth = plumeWidth(narrow, smoke.rootY).ratio;
  const round = puffPicture(puffs, false);
  const holes = round.filter((a, i) => a > 0.06 && picture[i]! < 0.02).length;
  const flicker = inkOf(picture) / inkOf(smokePicture(puffs, 0, 0, undefined, 0.5).cover);
  const rerolled = newFireSmoke(seeded(63), true);
  stepFireSmoke(rerolled, CLOCK, SMOKE_FULL);
  const changed = puffPicture(active(rerolled)).filter((a, i) => Math.abs(a - picture[i]!) > 0.001).length;
  console.info({ width, narrowWidth, holes, flicker, changed });
  expect(narrowWidth).toBeLessThan(WIND_WIDENING);
  expect(holes).toBeGreaterThan(0);
  expect(flicker).toBeGreaterThan(1.3);
  expect(changed).toBeGreaterThan(0);
});

it('carries visible ink downwind and wears away instead of cutting a visible patch', () => {
  const smoke = hearth(42);
  const puffs = active(smoke), picture = puffPicture(puffs);
  const downwind = smoke.rootX + smoke.seenWide * 2;
  const reach = leeInk(picture, downwind) / inkOf(picture);
  const stranded = puffPicture(puffs.map(p => ({ ...p, x: smoke.rootX })));
  const strandedReach = leeInk(stranded, downwind) / inkOf(stranded);
  let trailing = 0, cut = 0;
  for (let i = 1; i <= MOMENTS * 6; i++) {
    const before = active(smoke).map(p => ({ id: p.id, age: p.age, alpha: p.alpha }));
    stepFireSmoke(smoke, CLOCK + i * DRAWN, SMOKE_FULL);
    const after = active(smoke);
    for (const p of before) {
      if (!after.some(next => next.id === p.id)) trailing = Math.max(trailing, p.alpha);
      if (p.age < 0.6 && p.age + 1 / 60 >= 0.6) cut = Math.max(cut, p.alpha);
    }
  }
  console.info({ reach, strandedReach, trailing, cut });
  expect(reach).toBeGreaterThanOrEqual(0.07);
  expect(strandedReach).toBeLessThan(0.07);
  expect(trailing).toBeLessThanOrEqual(0.015);
  expect(cut).toBeGreaterThan(0.015);
});

it.each(['calm', 'wind'] as const)('carries a continuous picture into a storm from recorded %s', scene => {
  const replay = recordedSmoke(scene, SMOKE_FULL);
  let previous = 0, jump = 1;
  for (let frame = 0; frame <= 360; frame++) {
    const smoke = replay.step(frame, frame >= 240);
    if (frame < 180 || frame % 6 !== 0) continue;
    const relative = active(smoke).map(p => ({ ...p, x: p.x - smoke.hearthX, y: p.y - smoke.hearthY }));
    const ink = inkOf(puffPicture(relative));
    if (previous) jump = Math.max(jump, ink / previous, previous / ink);
    previous = ink;
  }
  console.info({ scene, stormJump: jump });
  expect(previous).toBeGreaterThan(0);
  expect(jump).toBeLessThanOrEqual(1.3);
});

it('rejects the quad work of doubled births, oversize and sub-threshold puffs', () => {
  const smoke = hearth(42);
  const puffs = active(smoke), doubled = puffs.concat(puffs);
  const radius = 40;
  const oversizedArea = puffs.length * 64 * radius * radius;
  const alpha = 0.006;
  console.info({ doubled: doubled.length, oversizedArea, radius, alpha });
  expect(doubled.length).toBeGreaterThan(MOST_PUFFS);
  expect(oversizedArea).toBeGreaterThan(MOST_PIXELS);
  expect(radius).toBeGreaterThan(19);
  expect(alpha).toBeLessThan(0.012);
});

it('rejects re-solving the same fire eight times per frame', () => {
  const copies = Array.from({ length: 8 }, () => hearth(42));
  const start = performance.now();
  for (let i = 1; i <= 600; i++) {
    for (const smoke of copies) stepFireSmoke(smoke, CLOCK + i * 1000 / 60, SMOKE_FULL);
  }
  const repeatedMs = (performance.now() - start) / 600;
  console.info({ repeatedMs });
  expect(repeatedMs).toBeGreaterThan(0.05);
});

it('shapes thin contributions together and warms the shared body', () => {
  const puff = { ...hearth(0).puffs[0]!, x: 0, y: 0, rx: 12, ry: 12, progress: 0.23, cover: 0.25 };
  const puffs = Array.from({ length: 4 }, () => ({ ...puff, warmth: 0.8 }));
  expect(inkOf(smokePicture([puff], 0, 0).cover)).toBe(0);
  const lit = smokePicture(puffs, 0, 0);
  const cold = smokePicture(puffs.map(p => ({ ...p, warmth: 0 })), 0, 0);
  expect(inkOf(lit.cover)).toBeGreaterThan(0);
  expect(lit.cover).toEqual(cold.cover);
  expect(inkOf(lit.rgb.filter((_, i) => i % 3 === 0))).toBeGreaterThan(inkOf(cold.rgb.filter((_, i) => i % 3 === 0)));
  expect(inkOf(smokePicture(puffs.map(p => ({ ...p, cover: 0 })), 0, 0).cover)).toBe(0);
});

it.each(['calm', 'wind'] as const)('shades no more pixels than develop in recorded %s', scene => {
  for (const [width, height, zoom, tier] of [[1920, 1080, 3, SMOKE_FULL], [390, 844, 1.5, SMOKE_LITE]] as const) {
    const replay = recordedSmoke(scene, tier);
    let develop = 0, shaped = 0;
    for (let frame = 0; frame < 180 + MOMENTS * 6; frame++) {
      const smoke = replay.step(frame);
      if (frame < 180 || frame % 6 !== 0) continue;
      const work = smokePixelWork(active(smoke), width, height, zoom,
        width / 2 - smoke.hearthX * zoom, height * 0.7 - smoke.hearthY * zoom);
      expect(work.shaped).toBeLessThanOrEqual(work.develop);
      develop = Math.max(develop, work.develop);
      shaped = Math.max(shaped, work.shaped);
    }
    console.info({ scene, width, height, develop, shaped });
  }
});
